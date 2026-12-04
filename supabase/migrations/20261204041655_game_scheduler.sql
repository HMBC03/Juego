-- 2080 · Los últimos días: programador de cierres (solo Supabase).
--
-- Cada minuto pg_cron comprueba public.game_due() y, solo si la sala activa tiene un plazo vencido
-- (por ejemplo la medianoche que cierra la ronda diaria), llama a la Edge Function 'game' con {fn:'tick'}.
-- Así las rondas se cierran aunque nadie tenga el juego abierto, y sin gastar invocaciones el resto del tiempo.
--
-- La URL del proyecto y el secreto del programador se leen de Supabase Vault; no hay valores secretos aquí.
-- Hay que crearlos una vez (SQL Editor), con el mismo valor que el secreto GAME_CRON_SECRET de la función:
--   select vault.create_secret('https://<ref>.supabase.co', 'game_project_url');
--   select vault.create_secret('<GAME_CRON_SECRET>', 'game_cron_secret');
-- Referencia: https://supabase.com/docs/guides/functions/schedule-functions

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Idempotente: si los trabajos ya existen se vuelven a crear con la definición actual.
select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'game-tick';
select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'game-cron-cleanup';

select cron.schedule(
  'game-tick',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'game_project_url') || '/functions/v1/game',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'game_cron_secret')
    ),
    body := '{"fn":"tick","args":[]}'::jsonb,
    timeout_milliseconds := 20000
  ) as request_id
  where public.game_due();
  $job$
);

-- Limpieza semanal del historial de pg_cron (domingo 04:17 UTC): borra ejecuciones de más de 7 días.
select cron.schedule(
  'game-cron-cleanup',
  '17 4 * * 0',
  $job$ delete from cron.job_run_details where end_time < now() - interval '7 days' $job$
);
