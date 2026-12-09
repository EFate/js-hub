/**
 * Captures the generated panel preview at desktop and narrow widths.
 * Run: node test/ui-preview.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PREVIEW = path.join(ROOT, 'preview.html');
const PROFILE = path.join(__dirname, '.ui-profile');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function cdpTarget(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error(`CDP list failed: ${response.status}`);
  const targets = await response.json();
  const target = targets.find((item) => item.type === 'page');
  if (!target?.webSocketDebuggerUrl) throw new Error('No CDP page target');
  return target.webSocketDebuggerUrl;
}

function openSocket(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  let sequence = 0;
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (!message.id) return;
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  };
  const opened = new Promise((resolve, reject) => {
    socket.onopen = resolve;
    setTimeout(() => reject(new Error('CDP open timeout')), 8000);
  });
  return {
    opened,
    send(method, params = {}) {
      const id = ++sequence;
      socket.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    close() { socket.close(); }
  };
}

async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}

async function capture(cdp, name, width, theme = 'dark', tabName = 'overview') {
  const mobile = width <= 520;
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: theme }]
  });
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: 900,
    deviceScaleFactor: 1,
    mobile,
    screenWidth: width,
    screenHeight: 900,
    dontSetVisibleSize: false
  });
  await cdp.send('Page.navigate', { url: `file:///${PREVIEW.replace(/\\/g, '/')}` });
  await wait(400);
  await evaluate(cdp, `(() => {
    const panel = document.getElementById('cse-panel');
    if (!panel) return;
    panel.style.setProperty('position','relative','important');
    panel.style.setProperty('left','0','important');
    panel.style.setProperty('top','0','important');
    panel.style.setProperty('inset','auto','important');
    panel.style.setProperty('margin','24px auto','important');
    panel.style.setProperty('width', Math.min(560, innerWidth - 20) + 'px','important');
    panel.style.setProperty('max-height','none','important');
    panel.style.setProperty('opacity','1','important');
    panel.style.setProperty('visibility','visible','important');
    panel.style.setProperty('pointer-events','auto','important');
    panel.classList.add('cse-open');
    document.querySelector('#cse-overlay')?.style.setProperty('display','none','important');
    if ('${tabName}' !== 'overview') {
      document.querySelectorAll('[data-tab]').forEach((node) => {
        const on = node.dataset.tab === '${tabName}';
        node.classList.toggle('cse-on', on);
        node.setAttribute('aria-selected', String(on));
      });
      document.querySelectorAll('[data-page]').forEach((node) => {
        const on = node.dataset.page === '${tabName}';
        node.classList.toggle('cse-on', on);
        node.hidden = !on;
      });
    }
  })()`);
  await evaluate(cdp, `document.querySelector('[data-tab="${tabName}"]')?.click()`);
  await wait(100);
  const layout = JSON.parse(await evaluate(cdp, `(() => JSON.stringify({
    width: document.getElementById('cse-panel')?.getBoundingClientRect().width || 0,
    viewport: innerWidth,
      right: document.getElementById('cse-panel')?.getBoundingClientRect().right || 0,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    panelScrollWidth: document.getElementById('cse-panel')?.scrollWidth || 0,
    overflow: document.documentElement.scrollWidth > innerWidth
  }))()`));
  if (layout.width <= 0) throw new Error(`${name}: panel did not render`);
  if (layout.overflow) throw new Error(`${name}: horizontal overflow ${layout.scrollWidth}/${layout.viewport}`);
  if (layout.panelScrollWidth > layout.width + 1) throw new Error(`${name}: panel content overflow`);
  if (layout.right > layout.viewport + 1) throw new Error(`${name}: panel extends past viewport (${layout.right}/${layout.viewport})`);
  const screenshot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(__dirname, `${name}.png`), Buffer.from(screenshot.data, 'base64'));
  console.log(`${name}: ${layout.width}px in ${layout.viewport}px viewport`);
  return { layout, screenshot };
}

async function applyStandaloneLayout(cdp) {
  await evaluate(cdp, `(() => {
    const panel = document.getElementById('cse-panel');
    if (!panel) return;
    panel.style.setProperty('position','relative','important');
    panel.style.setProperty('left','0','important');
    panel.style.setProperty('top','0','important');
    panel.style.setProperty('inset','auto','important');
    panel.style.setProperty('transform','none','important');
    panel.style.setProperty('margin','24px auto','important');
    panel.style.setProperty('width', Math.min(560, innerWidth - 20) + 'px','important');
    panel.style.setProperty('max-height','none','important');
    panel.style.setProperty('opacity','1','important');
    panel.style.setProperty('visibility','visible','important');
    panel.style.setProperty('pointer-events','auto','important');
    panel.classList.add('cse-open');
    document.querySelector('#cse-overlay')?.style.setProperty('display','none','important');
  })()`);
}

function previewSize(width) {
  return width <= 520 ? 360 : width;
}

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${PROFILE}`,
    '--remote-allow-origins=*',
    'about:blank'
  ], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });

  let cdp;
  try {
    const portFile = path.join(PROFILE, 'DevToolsActivePort');
    const started = Date.now();
    while (!fs.existsSync(portFile)) {
      if (Date.now() - started > 12000) throw new Error('Chrome did not create DevToolsActivePort');
      await wait(100);
    }
    const port = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/)[0];
    cdp = openSocket(await cdpTarget(port));
    await cdp.opened;
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await capture(cdp, 'panel-dark', 900, 'dark');
    await capture(cdp, 'panel-light', 900, 'light');
    await capture(cdp, 'panel-narrow', previewSize(360), 'dark');
    await capture(cdp, 'panel-narrow-settings', previewSize(360), 'dark', 'site');
    console.log('UI preview screenshots: PASS');
  } finally {
    cdp?.close();
    chrome.kill();
    await wait(500);
    for (let i = 0; i < 5; i++) {
      try {
        fs.rmSync(PROFILE, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
        break;
      } catch {
        await wait(150);
      }
    }
  }
})().catch((error) => {
  console.error(error.stack || error);
  process.exit(1);
});
