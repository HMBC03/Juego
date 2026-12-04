/*
 * Servidor local para probar el juego sin desplegar.
 *
 * - Sirve Index.html en http://127.0.0.1:3000 y un config.js vacío (modo local). El config.js del
 *   repositorio (valores públicos de Supabase) no se sirve aquí, así que en local nunca se usa Supabase.
 * - Ejecuta el mismo motor y la misma API que la Edge Function de Supabase
 *   (supabase/functions/_shared/engine.js y api.js) sobre un almacén en archivo (.dev-state.json).
 * - POST /api con {fn, args}. Los cierres por tiempo se aplican con un tick local cada 30 s.
 *
 * Uso:
 *   npm run dev
 *   npm run dev:reset   (borra el estado local y empieza de cero)
 *   node dev-server.js --port 3001
 * Administración local opcional: GAME_ADMIN_SECRET=... y cabecera x-admin-secret.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { createFileStore, removeFileStore } = require('./scripts/file-store');

const args = process.argv.slice(2);
const portIndex = args.indexOf('--port');
const PORT = Number(portIndex >= 0 ? args[portIndex + 1] : (process.env.PORT || 3000));
const HOST = process.env.HOST || '127.0.0.1';
const STATE_FILE = process.env.STATE_FILE || path.join(__dirname, '.dev-state.json');
const TICK_MS = Number(process.env.TICK_MS || 30000);
const MAX_BODY = 256 * 1024;

if (args.includes('--reset')) removeFileStore(STATE_FILE);

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > MAX_BODY) {
        reject(new Error('El cuerpo de la petición es demasiado grande.'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function sendJson(res, value) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function main() {
  const { createApi } = await import(pathToFileURL(path.join(__dirname, 'supabase', 'functions', '_shared', 'api.js')).href);
  const store = createFileStore({ file: STATE_FILE });
  const api = createApi({
    store,
    engineDeps: { defaultTimeZone: process.env.GAME_TIMEZONE || 'America/Bogota' },
    secrets: { adminSecret: process.env.GAME_ADMIN_SECRET || '', cronSecret: process.env.GAME_CRON_SECRET || '' }
  });

  const server = http.createServer(async (req, res) => {
    const url = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && (url === '/' || url === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(fs.readFileSync(path.join(__dirname, 'Index.html'), 'utf8'));
      return;
    }
    if (req.method === 'GET' && url === '/config.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('// Modo local: sin Supabase, el juego habla con /api de este servidor.\nwindow.GAME_CONFIG = {};\n');
      return;
    }
    if (req.method === 'GET' && url === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === 'POST' && url === '/api') {
      let payload;
      try { payload = JSON.parse((await readBody(req)) || '{}'); }
      catch (e) { sendJson(res, { ok: false, error: 'Petición no válida.' }); return; }
      const out = await api.handle({
        fn: payload && payload.fn,
        args: payload && payload.args,
        auth: { cronSecret: req.headers['x-cron-secret'], adminSecret: req.headers['x-admin-secret'] }
      });
      sendJson(res, out);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('No encontrado');
  });

  // Programador local: cierra las rondas por tiempo aunque no haya pestañas abiertas.
  const timer = setInterval(() => {
    api.call('tick', []).catch(e => console.error('Tick local:', e && e.message ? e.message : e));
  }, TICK_MS);
  timer.unref();

  server.on('error', function (e) {
    if (e && e.code === 'EADDRINUSE') {
      console.error('El puerto ' + PORT + ' ya está en uso. Prueba: node dev-server.js --port 3001');
    } else {
      console.error('No se pudo iniciar el servidor local:', e && e.message ? e.message : e);
    }
    process.exit(1);
  });

  server.listen(PORT, HOST, () => {
    console.log('');
    console.log('  2080 · Los últimos días');
    console.log('  Servidor local: http://' + HOST + ':' + PORT);
    console.log('  Estado: ' + store.file + (store.migrated ? ' (convertido del formato anterior; copia en .v1.bak)' : ''));
    console.log('');
    console.log('  Abre la URL en el navegador y crea una sala. Puedes empezar con un solo país.');
    console.log('  Para más países abre ventanas de incógnito y únete con el código.');
    console.log('  Para empezar de cero: npm run dev:reset');
    console.log('');
  });
}

main().catch(e => {
  console.error('No se pudo iniciar el servidor local:', e && e.message ? e.message : e);
  process.exit(1);
});
