-- 2080 · Los últimos días: refuerzos para tres semanas de juego (aditivo e idempotente).
--
-- 1. Sello de escritura (public.games.rev): cambia en cada INSERT o UPDATE de la fila, también cuando una
--    restauración o importación reutiliza un número de versión antiguo. Lo pone un disparador, así que lo
--    actualizan tanto las funciones nuevas como las de game_schema.sql (game_save, game_create, game_close).
-- 2. game_load_since(código, sello): como game_load, pero sin el estado completo cuando la Edge Function ya
--    tiene en memoria esa misma sala con ese mismo sello. Reduce el tráfico de la base de datos a la función.
-- 3. game_replace(...): cierra la sala activa (con copia 'cerrada') y activa otra en UNA transacción, para que
--    restaurar o importar nunca deje el proyecto sin sala activa.
-- 4. Quita el permiso de ejecución de public.rls_auto_enable() a anon/authenticated (aviso del asesor de seguridad).
--
-- No borra ni reescribe nada: no cambia las firmas ni el comportamiento de las funciones existentes, de modo
-- que la versión anterior de la Edge Function sigue funcionando con la base de datos migrada.

-- ---------------------------------------------------------------------------
-- Sello de escritura
-- ---------------------------------------------------------------------------
create sequence if not exists public.game_rev_seq as bigint;

alter table public.games add column if not exists rev bigint;
comment on column public.games.rev is 'Sello de escritura: nuevo valor de public.game_rev_seq en cada insert/update de la fila.';

create or replace function public.game_rev_()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.rev := nextval('public.game_rev_seq');
  return new;
end;
$$;

create or replace trigger games_rev
  before insert or update on public.games
  for each row execute function public.game_rev_();

-- ---------------------------------------------------------------------------
-- RPC para la Edge Function (solo service_role)
-- ---------------------------------------------------------------------------

-- Sala activa: {code, version, presence, stamp, state}. state es null cuando la sala activa es p_code y su
-- sello es p_stamp (la función ya tiene ese estado en memoria). Devuelve null si no hay sala activa.
create or replace function public.game_load_since(p_code text default null, p_stamp text default null)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_game public.games;
  v_presence jsonb;
  v_stamp text;
begin
  select * into v_game from public.games g where g.active limit 1;
  if not found then
    return null;
  end if;
  v_stamp := coalesce(v_game.rev, 0)::text;
  select coalesce(jsonb_object_agg(p.player_id, public.game_ms_(p.seen_at)), '{}'::jsonb) into v_presence
  from public.player_presence p
  where p.code = v_game.code;
  return jsonb_build_object(
    'code', v_game.code,
    'version', v_game.version,
    'presence', v_presence,
    'stamp', v_stamp,
    'state', case when p_code is not null and p_stamp is not null and v_game.code = p_code and v_stamp = p_stamp
                  then null else v_game.state end
  );
end;
$$;

-- Restaurar o importar otra sala en una sola transacción: hace lo mismo que game_close(p_old_code) y luego
-- lo mismo que game_create(p_code, ...). Devuelve false sin cambiar nada si p_old_code ya no es la sala activa
-- o si otra petición activó una sala a la vez (la API recarga y repite).
create or replace function public.game_replace(
  p_old_code text,
  p_code text,
  p_state jsonb,
  p_next_deadline timestamptz default null,
  p_snapshot_reason text default null
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if p_code is null or length(p_code) = 0 or length(p_code) > 40 then
    raise exception 'código de sala no válido' using errcode = '22023';
  end if;
  if jsonb_typeof(p_state) is distinct from 'object' then
    raise exception 'estado no válido' using errcode = '22023';
  end if;

  perform 1 from public.games g where g.code = p_old_code and g.active for update;
  if not found then
    return false;
  end if;

  -- Si algo falla dentro del bloque, se deshace todo el bloque (también el cierre) y se devuelve false.
  begin
    perform public.game_snapshot_(p_old_code, 'cerrada');
    update public.games g set active = false, next_deadline_at = null where g.code = p_old_code;

    insert into public.games as g (code, active, state, version, next_deadline_at)
    values (p_code, true, p_state, coalesce(public.game_int_(p_state -> 'version'), 1), p_next_deadline)
    on conflict (code) do update
      set active = true,
          state = excluded.state,
          version = excluded.version,
          next_deadline_at = excluded.next_deadline_at
      where not g.active;
    if not found then
      raise exception 'ya hay otra sala activa' using errcode = 'unique_violation';
    end if;
  exception when unique_violation then
    return false;
  end;

  perform public.game_snapshot_(p_code, p_snapshot_reason);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
do $$
declare
  v_fn text;
  v_has_anon boolean := exists (select 1 from pg_roles where rolname = 'anon');
  v_has_auth boolean := exists (select 1 from pg_roles where rolname = 'authenticated');
  v_has_service boolean := exists (select 1 from pg_roles where rolname = 'service_role');
begin
  -- Funciones nuevas: nadie salvo service_role (y el propietario).
  foreach v_fn in array array[
    'public.game_rev_()',
    'public.game_load_since(text, text)',
    'public.game_replace(text, text, jsonb, timestamptz, text)'
  ] loop
    execute format('revoke all on function %s from public', v_fn);
    if v_has_anon then execute format('revoke all on function %s from anon', v_fn); end if;
    if v_has_auth then execute format('revoke all on function %s from authenticated', v_fn); end if;
    if v_has_service then execute format('grant execute on function %s to service_role', v_fn); end if;
  end loop;

  -- Secuencia del sello: la usa el disparador con los permisos de quien escribe (service_role).
  execute 'revoke all on sequence public.game_rev_seq from public';
  if v_has_anon then execute 'revoke all on sequence public.game_rev_seq from anon'; end if;
  if v_has_auth then execute 'revoke all on sequence public.game_rev_seq from authenticated'; end if;
  if v_has_service then execute 'grant usage, select on sequence public.game_rev_seq to service_role'; end if;

  -- Aviso del asesor de seguridad de Supabase (0028/0029): rls_auto_enable() no debe ser ejecutable por la API.
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public';
    if v_has_anon then execute 'revoke execute on function public.rls_auto_enable() from anon'; end if;
    if v_has_auth then execute 'revoke execute on function public.rls_auto_enable() from authenticated'; end if;
  end if;
end;
$$;
