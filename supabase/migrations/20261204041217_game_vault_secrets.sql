-- 2080 · Los últimos días: secretos de la Edge Function guardados en Supabase Vault (solo Supabase).
--
-- La función 'game' usa los secretos de Edge Function GAME_CRON_SECRET y GAME_ADMIN_SECRET si existen y,
-- si no, los lee de Vault con esta función (solo service_role puede llamarla). Así el secreto del programador
-- vive en un único sitio (Vault) y lo comparten pg_cron y la función.
-- Los valores se crean una vez (SQL Editor) y nunca se guardan en el repositorio:
--   select vault.create_secret('<GAME_CRON_SECRET>', 'game_cron_secret');
--   select vault.create_secret('<GAME_ADMIN_SECRET>', 'game_admin_secret');

create or replace function public.game_vault_secrets()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return coalesce((
    select jsonb_object_agg(s.name, s.decrypted_secret)
    from vault.decrypted_secrets s
    where s.name in ('game_cron_secret', 'game_admin_secret')
  ), '{}'::jsonb);
end;
$$;

revoke all on function public.game_vault_secrets() from public;
revoke all on function public.game_vault_secrets() from anon;
revoke all on function public.game_vault_secrets() from authenticated;
grant execute on function public.game_vault_secrets() to service_role;
