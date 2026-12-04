/*
 * 2080 · Los últimos días
 * Huella del código desplegado: SHA-256 del texto fuente de las funciones principales (Function.prototype.toString),
 * igual en Node y en Deno. La Edge Function la envía en la cabecera X-Game-Build y las pruebas la calculan en local,
 * así se puede comprobar que lo desplegado coincide con el repositorio.
 */
import { createEngine } from './engine.js';
import { createApi, safeEqual } from './api.js';
import { createSupabaseStore, createSecretsLoader } from './supabase-store.js';
import { createHttpHandler, readConfig, readServiceKey, corsHeaders } from './http.js';

export const FINGERPRINTED = [createEngine, createApi, safeEqual, createSupabaseStore, createSecretsLoader, createHttpHandler, readConfig, readServiceKey, corsHeaders];

export async function codeFingerprint() {
  const text = FINGERPRINTED.map(fn => fn.name + '\n' + fn.toString().replace(/\r\n/g, '\n')).join('\n\n');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}
