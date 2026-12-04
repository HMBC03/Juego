// Configuración del juego publicado (copia este archivo como config.js y rellena los valores).
//
// - Sin config.js, o con window.GAME_CONFIG = {}, el juego usa el servidor local (/api) de `npm run dev`.
// - supabaseKey es la clave PUBLICABLE (sb_publishable_...). Es pública por diseño: cualquiera la ve en
//   el navegador y solo permite lo que dejan las reglas RLS (leer room_status y llamar a la función).
// - NUNCA pongas aquí la clave secreta (sb_secret_...), la service_role, el secreto de administración
//   ni el del programador. Esos viven solo en Supabase (Vault / secretos de la función) y en tu .env local.
window.GAME_CONFIG = {
  // URL de la Edge Function: https://<ref>.supabase.co/functions/v1/game
  apiUrl: 'https://TU-PROYECTO.supabase.co/functions/v1/game',
  // URL del proyecto Supabase: https://<ref>.supabase.co
  supabaseUrl: 'https://TU-PROYECTO.supabase.co',
  // Clave publicable (Dashboard > Project Settings > API Keys > Publishable key)
  supabaseKey: 'sb_publishable_...'
};
