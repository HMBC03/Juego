// 2080 · Los últimos días: Edge Function 'game' (POST {fn, args}).
// Toda la lógica vive en ../_shared (probada con Node): aquí solo se conectan Supabase, la API y Deno.serve.
// Secretos opcionales de Edge Function: GAME_CRON_SECRET, GAME_ADMIN_SECRET (si faltan se leen de Supabase Vault:
// game_cron_secret / game_admin_secret), GAME_TIMEZONE (America/Bogota) y GAME_ALLOWED_ORIGIN ('*').
// SUPABASE_URL y SUPABASE_SECRET_KEYS / SUPABASE_SERVICE_ROLE_KEY los pone Supabase automáticamente.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { createApi } from '../_shared/api.js';
import { createSecretsLoader, createSupabaseStore } from '../_shared/supabase-store.js';
import { createHttpHandler, readConfig } from '../_shared/http.js';
import { codeFingerprint } from '../_shared/fingerprint.js';

const config = readConfig((name: string) => Deno.env.get(name));

const client = createClient(config.url, config.serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});

const secrets = { cronSecret: config.cronSecret, adminSecret: config.adminSecret };

const api = createApi({
  store: createSupabaseStore(client),
  engineDeps: { defaultTimeZone: config.timeZone },
  secrets
});

Deno.serve(createHttpHandler({
  api,
  secrets,
  refreshSecrets: createSecretsLoader(client, secrets),
  allowedOrigins: config.allowedOrigins,
  build: codeFingerprint()
}));
