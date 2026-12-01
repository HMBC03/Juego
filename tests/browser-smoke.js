/*
 * Smoke visual opcional. Requiere Chrome/Edge y una sala local de prueba.
 * Uso: node tests/browser-smoke.js [url] [codigo] [nombre] [rol] [pin]
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const BASE = process.argv[2] || 'http://127.0.0.1:3001';
const CODE = process.argv[3] || '433503';
const NAME = process.argv[4] || 'E2E Host';
const ROLE = process.argv[5] || 'medico';
const PIN = process.argv[6] || '1111';
const DEBUG_PORT = 9223;
const artifacts = path.join(__dirname, 'artifacts');
fs.mkdirSync(artifacts, { recursive: true });

async function api(fn, args) {
  const response = await fetch(BASE + '/api', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fn, args })
  });
  const payload = await response.json();
  if (!payload.ok) throw new Error(payload.error);
  return payload.result;
}
function browserPath() {
  const candidates = [
    process.env.CHROME_BIN,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
  ].filter(Boolean);
  const found = candidates.find(candidate => fs.existsSync(candidate));
  if (!found) throw new Error('No se encontró Chrome ni Edge. Define CHROME_BIN.');
  return found;
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

class CDP {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
    this.socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (!message.id || !this.pending.has(message.id)) return;
      const { resolve, reject } = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    });
  }
  async call(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const result = await this.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Error evaluating browser script');
    return result.result.value;
  }
  close() { this.socket.close(); }
}

(async () => {
  const session = await api('joinRoom', [CODE, NAME, ROLE, PIN]);
  const profile = path.join(os.tmpdir(), 'opencode-2080-chrome-' + process.pid);
  const chrome = spawn(browserPath(), [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + DEBUG_PORT, '--user-data-dir=' + profile,
    '--window-size=1440,1000', BASE
  ], { stdio: 'ignore' });
  let cdp;
  try {
    let pages;
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        pages = await (await fetch('http://127.0.0.1:' + DEBUG_PORT + '/json/list')).json();
        if (pages && pages.length) break;
      } catch (_) {}
      await sleep(100);
    }
    if (!pages || !pages.length) throw new Error('Chrome no expuso el puerto de depuración.');
    const page = pages.find(item => item.type === 'page');
    cdp = new CDP(page.webSocketDebuggerUrl);
    await cdp.call('Page.enable');
    await cdp.call('Runtime.enable');
    await sleep(180);
    const homeDesktop = await cdp.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(artifacts, 'home-desktop.png'), Buffer.from(homeDesktop.data, 'base64'));
    await cdp.eval('localStorage.setItem("d2080.session.v2", ' + JSON.stringify(JSON.stringify({ room: session.code, playerId: session.playerId, pin: PIN })) + '); location.reload();');
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      ready = await cdp.eval('Boolean(window.Game2080 && Game2080.state && !document.getElementById("game").hidden)');
      if (ready) break;
      await sleep(100);
    }
    if (!ready) throw new Error('La sesión no llegó a la pantalla de juego.');
    await sleep(250);

    const desktop = await cdp.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(artifacts, 'country-desktop.png'), Buffer.from(desktop.data, 'base64'));
    const desktopOverflow = await cdp.eval('document.documentElement.scrollWidth > window.innerWidth + 1');

    await cdp.eval('Game2080.setView("resources", false)');
    await sleep(120);
    const resourcesDesktop = await cdp.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(artifacts, 'resources-desktop.png'), Buffer.from(resourcesDesktop.data, 'base64'));
    await cdp.eval('Game2080.setView("map", false)');
    await cdp.eval('document.querySelectorAll("[data-map-player]")[1].click()');
    await sleep(120);
    const mapDesktop = await cdp.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(artifacts, 'map-desktop.png'), Buffer.from(mapDesktop.data, 'base64'));

    await cdp.eval('Game2080.setView("country", false)');
    await cdp.call('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
    await sleep(250);
    const mobile = await cdp.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(artifacts, 'country-mobile.png'), Buffer.from(mobile.data, 'base64'));
    await cdp.eval('Game2080.setView("map", false)');
    await sleep(120);
    const mapMobile = await cdp.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(artifacts, 'map-mobile.png'), Buffer.from(mapMobile.data, 'base64'));
    const audit = await cdp.eval(`(() => {
      const visible = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
      const smallButtons = [...document.querySelectorAll('button')].filter(visible).filter(el => {
        const r = el.getBoundingClientRect(); return r.width < 43 || r.height < 43;
      }).map(el => el.id || el.textContent.trim().slice(0, 40));
      return {
        view: Game2080.state.phase,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        smallButtons,
        bottomNav: getComputedStyle(document.getElementById('bottomNav')).display !== 'none',
        resources: ['water','food','shelter'].map(id => document.getElementById(id + 'Value').textContent),
        mapMarkers: document.getElementById('mapMarkers').children.length,
        globalWater: document.getElementById('globalWater').textContent,
        primaryStyle: (() => { const button = [...document.querySelectorAll('button.primary')].find(visible); if (!button) return null; const style = getComputedStyle(button); return { color: style.color, background: style.backgroundColor }; })()
      };
    })()`);
    console.log(JSON.stringify({ desktopOverflow, mobile: audit, screenshots: ['tests/artifacts/home-desktop.png', 'tests/artifacts/country-desktop.png', 'tests/artifacts/resources-desktop.png', 'tests/artifacts/map-desktop.png', 'tests/artifacts/country-mobile.png', 'tests/artifacts/map-mobile.png'] }, null, 2));
    if (desktopOverflow || audit.overflow || audit.smallButtons.length || !audit.bottomNav) process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    chrome.kill();
  }
})().catch(error => { console.error(error); process.exit(1); });
