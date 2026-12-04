-- 2080 · Los últimos días: esquema de la partida.
--
-- Una sola sala activa. El estado completo de la partida (con los PIN de los jugadores) vive en public.games
-- y solo lo lee y escribe la Edge Function 'game' con la clave secreta (rol service_role), siempre a través
-- de las funciones game_* de abajo. Los navegadores (anon/authenticated) solo pueden leer public.room_status,
-- que no contiene datos sensibles y sirve para avisar por Realtime de que hay una versión nueva.
--
-- Las filas de public.games nunca se borran: cerrar una sala la marca como inactiva y guarda una copia.
-- Este archivo también se puede ejecutar en un Postgres sin Supabase: lo específico de Supabase
-- (roles anon/authenticated/service_role, publicación supabase_realtime) está protegido con comprobaciones.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
create table if not exists public.games (
  code text primary key,
  active boolean not null default true,
  state jsonb not null,
  version integer not null,
  phase text,
  round integer,
  next_deadline_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint games_state_is_object check (jsonb_typeof(state) = 'object')
);
comment on table public.games is 'Partidas de 2080. Como mucho una activa. Contiene PIN: solo service_role.';

-- Garantiza que solo haya una sala activa a la vez.
create unique index if not exists games_single_active on public.games ((true)) where active;

create table if not exists public.game_snapshots (
  id bigint generated always as identity primary key,
  code text not null references public.games (code),
  version integer,
  round integer,
  phase text,
  reason text,
  state jsonb not null,
  created_at timestamptz not null default now()
);
comment on table public.game_snapshots is 'Copias de seguridad de cada sala (las 500 más recientes por sala).';
create index if not exists game_snapshots_code_created_idx on public.game_snapshots (code, created_at desc);

create table if not exists public.player_presence (
  code text not null references public.games (code),
  player_id text not null,
  seen_at timestamptz not null default now(),
  primary key (code, player_id)
);
comment on table public.player_presence is 'Última vez que se vio a cada jugador (indicador en línea).';

create table if not exists public.room_status (
  code text primary key,
  active boolean not null default false,
  version integer,
  phase text,
  round integer,
  total_rounds integer,
  players integer,
  updated_at timestamptz not null default now()
);
comment on table public.room_status is 'Resumen público de cada sala (sin PIN ni estado). Lectura para anon por Realtime.';

alter table public.games enable row level security;
alter table public.game_snapshots enable row level security;
alter table public.player_presence enable row level security;
alter table public.room_status enable row level security;

-- ---------------------------------------------------------------------------
-- Funciones auxiliares internas
-- ---------------------------------------------------------------------------

-- Entero desde un valor JSON (número o texto numérico); null si no lo es.
create or replace function public.game_int_(p_value jsonb)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_value) = 'number'
      then least(greatest(floor((p_value #>> '{}')::numeric), -2147483648), 2147483647)::integer
    when jsonb_typeof(p_value) = 'string' and (p_value #>> '{}') ~ '^-?[0-9]{1,9}$'
      then (p_value #>> '{}')::integer
  end
$$;

-- Milisegundos epoch (como Date.now() en JavaScript).
create or replace function public.game_ms_(p_at timestamptz)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select case when p_at is null then null else floor(extract(epoch from p_at) * 1000)::bigint end
$$;

-- Mantiene phase/round/updated_at de public.games a partir del estado.
create or replace function public.game_sync_columns_()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.phase := new.state ->> 'phase';
  new.round := public.game_int_(new.state -> 'round');
  new.updated_at := now();
  return new;
end;
$$;

-- Copia el resumen público de la sala a public.room_status (sin PIN ni estado).
create or replace function public.game_room_status_()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_players integer;
begin
  select count(*)::integer into v_players
  from jsonb_array_elements(
    case when jsonb_typeof(new.state -> 'players') = 'array' then new.state -> 'players' else '[]'::jsonb end
  ) as p(value)
  where coalesce(p.value ->> 'expelled', 'false') <> 'true';

  insert into public.room_status as r (code, active, version, phase, round, total_rounds, players, updated_at)
  values (new.code, new.active, new.version, new.phase, new.round, public.game_int_(new.state -> 'totalRounds'), v_players, now())
  on conflict (code) do update
    set active = excluded.active,
        version = excluded.version,
        phase = excluded.phase,
        round = excluded.round,
        total_rounds = excluded.total_rounds,
        players = excluded.players,
        updated_at = excluded.updated_at;
  return new;
end;
$$;

drop trigger if exists games_sync_columns on public.games;
create trigger games_sync_columns
  before insert or update on public.games
  for each row execute function public.game_sync_columns_();

drop trigger if exists games_room_status on public.games;
create trigger games_room_status
  after insert or update on public.games
  for each row execute function public.game_room_status_();

-- Copia de seguridad: siempre que haya motivo y, si no, solo si la última copia de la sala tiene 1 hora o más.
-- Conserva las 500 copias más recientes de cada sala.
create or replace function public.game_snapshot_(p_code text, p_reason text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_last timestamptz;
begin
  if p_reason is null then
    select max(s.created_at) into v_last from public.game_snapshots s where s.code = p_code;
    if v_last is not null and v_last > now() - interval '1 hour' then
      return;
    end if;
  end if;

  insert into public.game_snapshots (code, version, round, phase, reason, state)
  select g.code, g.version, g.round, g.phase, p_reason, g.state
  from public.games g
  where g.code = p_code;

  delete from public.game_snapshots s
  where s.id in (
    select x.id from public.game_snapshots x
    where x.code = p_code
    order by x.created_at desc, x.id desc
    offset 500
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC para la Edge Function (solo service_role)
-- ---------------------------------------------------------------------------

-- Sala activa con su presencia: {code, state, version, presence: {playerId: ms}} o null.
create or replace function public.game_load()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_game public.games;
  v_presence jsonb;
begin
  select * into v_game from public.games g where g.active limit 1;
  if not found then
    return null;
  end if;
  select coalesce(jsonb_object_agg(p.player_id, public.game_ms_(p.seen_at)), '{}'::jsonb) into v_presence
  from public.player_presence p
  where p.code = v_game.code;
  return jsonb_build_object('code', v_game.code, 'state', v_game.state, 'version', v_game.version, 'presence', v_presence);
end;
$$;

-- Crea la sala activa (o reactiva una cerrada con el mismo código). false si ya hay una sala activa.
create or replace function public.game_create(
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
  if exists (select 1 from public.games g where g.active) then
    return false;
  end if;

  begin
    insert into public.games as g (code, active, state, version, next_deadline_at)
    values (p_code, true, p_state, coalesce(public.game_int_(p_state -> 'version'), 1), p_next_deadline)
    on conflict (code) do update
      set active = true,
          state = excluded.state,
          version = excluded.version,
          next_deadline_at = excluded.next_deadline_at
      where not g.active;
    if not found then
      return false;
    end if;
  exception when unique_violation then
    -- Otra petición creó una sala activa a la vez.
    return false;
  end;

  perform public.game_snapshot_(p_code, p_snapshot_reason);
  return true;
end;
$$;

-- Guarda con control optimista: solo si la sala sigue activa y su versión es p_expected_version.
create or replace function public.game_save(
  p_code text,
  p_expected_version integer,
  p_state jsonb,
  p_next_deadline timestamptz default null,
  p_snapshot_reason text default null,
  p_version integer default null
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(p_state) is distinct from 'object' then
    raise exception 'estado no válido' using errcode = '22023';
  end if;

  update public.games g
     set state = p_state,
         version = coalesce(p_version, p_expected_version + 1),
         next_deadline_at = p_next_deadline
   where g.code = p_code
     and g.active
     and g.version = p_expected_version;
  if not found then
    return false;
  end if;

  perform public.game_snapshot_(p_code, p_snapshot_reason);
  return true;
end;
$$;

-- Presencia: marca a esos jugadores como vistos ahora (no cambia la versión del estado).
create or replace function public.game_touch(p_code text, p_player_ids text[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_player_ids is null or cardinality(p_player_ids) = 0 then
    return;
  end if;
  insert into public.player_presence as p (code, player_id, seen_at)
  select distinct p_code, x.id, now()
  from unnest(p_player_ids[1:100]) as x(id)
  where x.id is not null
    and exists (select 1 from public.games g where g.code = p_code)
  on conflict (code, player_id) do update set seen_at = excluded.seen_at;
end;
$$;

-- Cierra la sala: guarda una copia 'cerrada' y la marca inactiva. Nunca borra filas.
create or replace function public.game_close(p_code text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.games g where g.code = p_code and g.active for update;
  if not found then
    return false;
  end if;
  perform public.game_snapshot_(p_code, 'cerrada');
  update public.games g set active = false, next_deadline_at = null where g.code = p_code;
  return true;
end;
$$;

-- Lista de copias (sin estado), de la más nueva a la más antigua. p_code null = todas las salas.
create or replace function public.game_snapshots_list(p_code text default null, p_limit integer default 50)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  return coalesce((
    select jsonb_agg(
      jsonb_build_object('id', s.id, 'code', s.code, 'version', s.version, 'round', s.round, 'phase', s.phase,
                         'reason', s.reason, 'created_at', public.game_ms_(s.created_at))
      order by s.created_at desc, s.id desc)
    from (
      select x.id, x.code, x.version, x.round, x.phase, x.reason, x.created_at
      from public.game_snapshots x
      where p_code is null or x.code = p_code
      order by x.created_at desc, x.id desc
      limit greatest(1, least(coalesce(p_limit, 50), 500))
    ) s
  ), '[]'::jsonb);
end;
$$;

-- Una copia con su estado, o null.
create or replace function public.game_snapshot_get(p_id bigint)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_snap public.game_snapshots;
begin
  select * into v_snap from public.game_snapshots s where s.id = p_id;
  if not found then
    return null;
  end if;
  return jsonb_build_object('id', v_snap.id, 'code', v_snap.code, 'version', v_snap.version, 'round', v_snap.round,
                            'phase', v_snap.phase, 'reason', v_snap.reason,
                            'created_at', public.game_ms_(v_snap.created_at), 'state', v_snap.state);
end;
$$;

-- Exportación completa por páginas: la primera página (p_after_id = 0) incluye todas las partidas;
-- cada página trae hasta p_limit copias con id > p_after_id. next_id es null cuando no quedan más.
create or replace function public.game_export(p_after_id bigint default 0, p_limit integer default 50)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_games jsonb;
  v_snaps jsonb;
  v_count integer;
  v_last bigint;
begin
  if coalesce(p_after_id, 0) = 0 then
    select coalesce(jsonb_agg(jsonb_build_object(
             'code', g.code, 'active', g.active, 'state', g.state, 'version', g.version,
             'phase', g.phase, 'round', g.round,
             'next_deadline_at', public.game_ms_(g.next_deadline_at),
             'created_at', public.game_ms_(g.created_at), 'updated_at', public.game_ms_(g.updated_at))
           order by g.created_at), '[]'::jsonb)
      into v_games
      from public.games g;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'code', s.code, 'version', s.version, 'round', s.round, 'phase', s.phase,
           'reason', s.reason, 'created_at', public.game_ms_(s.created_at), 'state', s.state)
         order by s.id), '[]'::jsonb),
         count(*)::integer,
         max(s.id)
    into v_snaps, v_count, v_last
    from (
      select x.* from public.game_snapshots x
      where x.id > coalesce(p_after_id, 0)
      order by x.id
      limit v_limit
    ) s;

  return jsonb_build_object(
    'exported_at', public.game_ms_(now()),
    'games', v_games,
    'snapshots', v_snaps,
    'next_id', case when v_count = v_limit then v_last else null end
  );
end;
$$;

-- ¿Hay que llamar a tick? (sala activa con un plazo ya vencido). Lo usa el programador pg_cron.
create or replace function public.game_due()
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  return exists (
    select 1 from public.games g
    where g.active and g.next_deadline_at is not null and g.next_deadline_at <= now()
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
do $$
declare
  v_fn text;
  v_table text;
  v_has_anon boolean := exists (select 1 from pg_roles where rolname = 'anon');
  v_has_auth boolean := exists (select 1 from pg_roles where rolname = 'authenticated');
  v_has_service boolean := exists (select 1 from pg_roles where rolname = 'service_role');
begin
  -- Funciones: nadie salvo service_role (y el propietario).
  foreach v_fn in array array[
    'public.game_int_(jsonb)',
    'public.game_ms_(timestamptz)',
    'public.game_sync_columns_()',
    'public.game_room_status_()',
    'public.game_snapshot_(text, text)',
    'public.game_load()',
    'public.game_create(text, jsonb, timestamptz, text)',
    'public.game_save(text, integer, jsonb, timestamptz, text, integer)',
    'public.game_touch(text, text[])',
    'public.game_close(text)',
    'public.game_snapshots_list(text, integer)',
    'public.game_snapshot_get(bigint)',
    'public.game_export(bigint, integer)',
    'public.game_due()'
  ] loop
    execute format('revoke all on function %s from public', v_fn);
    if v_has_anon then execute format('revoke all on function %s from anon', v_fn); end if;
    if v_has_auth then execute format('revoke all on function %s from authenticated', v_fn); end if;
    if v_has_service then execute format('grant execute on function %s to service_role', v_fn); end if;
  end loop;

  -- Tablas privadas: sin acceso para anon/authenticated y sin políticas (RLS lo niega todo).
  foreach v_table in array array['public.games', 'public.game_snapshots', 'public.player_presence', 'public.room_status'] loop
    if v_has_anon then execute format('revoke all on table %s from anon', v_table); end if;
    if v_has_auth then execute format('revoke all on table %s from authenticated', v_table); end if;
    if v_has_service then execute format('grant select, insert, update, delete on table %s to service_role', v_table); end if;
  end loop;
  if v_has_anon then execute 'revoke all on sequence public.game_snapshots_id_seq from anon'; end if;
  if v_has_auth then execute 'revoke all on sequence public.game_snapshots_id_seq from authenticated'; end if;
  if v_has_service then execute 'grant usage, select on sequence public.game_snapshots_id_seq to service_role'; end if;

  -- room_status: lectura pública (para Realtime), sin escritura.
  if v_has_anon and v_has_auth then
    execute 'grant select on table public.room_status to anon, authenticated';
    execute 'drop policy if exists "room_status lectura publica" on public.room_status';
    execute 'create policy "room_status lectura publica" on public.room_status for select to anon, authenticated using (true)';
  end if;

  -- Avisos en tiempo real de room_status (Supabase Realtime).
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_status') then
    execute 'alter publication supabase_realtime add table public.room_status';
  end if;
end;
$$;
