/*
 * Servidor local para probar el juego sin desplegar en Apps Script.
 *
 * - Sirve Index.html en http://127.0.0.1:3000
 * - Ejecuta el Code.gs real dentro de un contexto Node con servicios simulados.
 * - Expone /api para que el frontend use google.script.run mediante un shim.
 *
 * Uso:
 *   npm run dev
 *   npm run dev:reset   (borra el estado local y empieza de cero)
 *   node dev-server.js --port 3001
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { makeDriveApp } = require('./scripts/drive-mock');

const args = process.argv.slice(2);
const portIndex = args.indexOf('--port');
const PORT = Number(portIndex >= 0 ? args[portIndex + 1] : (process.env.PORT || 3000));
const HOST = process.env.HOST || '127.0.0.1';
const STATE_FILE = process.env.STATE_FILE || path.join(__dirname, '.dev-state.json');

if (args.includes('--reset')) {
  try { fs.rmSync(STATE_FILE, { force: true }); } catch (e) {}
}

function loadStore() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
  catch (e) { return {}; }
}
const store = loadStore();
function persist() {
  try { fs.writeFileSync(STATE_FILE, JSON.stringify(store), 'utf8'); }
  catch (e) { console.error('No se pudo guardar el estado local:', e.message); }
}

const cacheStore = {};
function cacheGet(key) {
  const item = cacheStore[key];
  if (!item) return null;
  if (item.expires && Date.now() > item.expires) {
    delete cacheStore[key];
    return null;
  }
  return item.value;
}
function cachePut(key, value, seconds) {
  cacheStore[key] = {
    value: String(value),
    expires: seconds ? Date.now() + (Number(seconds) * 1000) : 0
  };
}
function cacheGetAll(keys) {
  const out = {};
  keys.forEach(key => { const v = cacheGet(key); if (v !== null) out[key] = v; });
  return out;
}

const properties = {
  getProperty: key => (key in store ? store[key] : null),
  setProperty: (key, value) => { store[key] = String(value); persist(); },
  deleteProperty: key => { delete store[key]; persist(); }
};

const ctx = {
  console,
  PropertiesService: { getScriptProperties: () => properties },
  CacheService: {
    getScriptCache: () => ({
      get: cacheGet,
      put: cachePut,
      getAll: cacheGetAll,
      putAll: (map, seconds) => Object.keys(map).forEach(key => cachePut(key, map[key], seconds)),
      remove: key => { delete cacheStore[key]; },
      removeAll: keys => keys.forEach(key => { delete cacheStore[key]; })
    })
  },
  DriveApp: makeDriveApp(store.DRIVE = store.DRIVE || {}, persist),
  LockService: {
    getScriptLock: () => ({ waitLock() {}, tryLock() { return true; }, releaseLock() {} })
  },
  Utilities: {
    formatDate: () => {
      const d = new Date();
      return [d.getHours(), d.getMinutes(), d.getSeconds()]
        .map(n => String(n).padStart(2, '0'))
        .join(':');
    },
    getUuid: () => crypto.randomUUID()
  },
  Session: {
    getScriptTimeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  }
};

vm.createContext(ctx);
vm.runInContext(
  fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'),
  ctx,
  { filename: 'Code.gs' }
);

const ALLOWED_FUNCTIONS = new Set([
  'createRoom',
  'joinRoom',
  'getAvailableRoles',
  'getRoomInfo',
  'getGameState',
  'gameAction'
]);

function callBackend(fn, fnArgs) {
  if (!ALLOWED_FUNCTIONS.has(fn)) {
    throw new Error('Función no permitida en local: ' + fn);
  }
  if (typeof ctx[fn] !== 'function') {
    throw new Error('La función ' + fn + ' no existe en Code.gs.');
  }
  return ctx[fn].apply(null, Array.isArray(fnArgs) ? fnArgs : []);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error('El cuerpo de la petición es demasiado grande.'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

const shim = `<script>
(function(){
  function makeRunner(success, failure){
    return new Proxy({}, {
      get: function(_, name){
        return function(){
          var args = Array.prototype.slice.call(arguments);
          fetch('/api', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fn: name, args: args })
          }).then(function(r){ return r.json(); }).then(function(data){
            if (data.ok) {
              if (success) success(data.result);
            } else if (failure) {
              failure(new Error(data.error || 'Error del servidor local'));
            }
          }).catch(function(e){
            if (failure) failure(e);
          });
        };
      }
    });
  }
  window.google = { script: { run: {
    withSuccessHandler: function(success){
      return {
        withFailureHandler: function(failure){
          return makeRunner(success, failure);
        }
      };
    }
  } } };
})();
</script>`;

function renderHtml() {
  const raw = fs.readFileSync(path.join(__dirname, 'Index.html'), 'utf8');
  return raw.replace('</head>', shim + '\n</head>');
}

const server = http.createServer(async (req, res) => {
  const url = req.url || '/';

  if (req.method === 'GET' && (url === '/' || url.startsWith('/?'))) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderHtml());
    return;
  }

  if (req.method === 'GET' && url === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'POST' && url === '/api') {
    try {
      const body = await readBody(req);
      const payload = JSON.parse(body || '{}');
      const result = callBackend(payload.fn, payload.args);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, result: result }));
    } catch (e) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: e && e.message ? e.message : String(e) }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('No encontrado');
});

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
  console.log('  Estado: ' + STATE_FILE);
  console.log('');
  console.log('  Abre la URL en el navegador y crea una sala.');
  console.log('  Abre dos ventanas adicionales de incógnito para reunir 3 países.');
  console.log('  Para empezar de cero: npm run dev:reset');
  console.log('');
});
