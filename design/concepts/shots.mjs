// node shots.mjs <rawDir> <outDir> file1.html file2.html ...  — скриншоты экранов 1:1
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const [,, rawDir, outDir, ...files] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--disable-gpu', '--remote-debugging-port=9334', '--user-data-dir=' + process.env.TEMP + '/cdp-prof2', 'about:blank']);
await new Promise((r) => setTimeout(r, 2500));
const tabs = await (await fetch('http://127.0.0.1:9334/json')).json();
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
let id = 0; const pend = {};
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pend[m.id]) { pend[m.id](m.result); delete pend[m.id]; } };
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { pend[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
await send('Page.enable');
for (const f of files) {
  const dk = f.includes('-dk');
  const [w, h] = dk ? [1440, 900] : [390, 844];
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !dk });
  await send('Page.navigate', { url: 'file:///' + path.join(rawDir, f).replace(/\\/g, '/') });
  await new Promise((r) => setTimeout(r, 2500));
  const ov = await send('Runtime.evaluate', { expression: `(() => { const r = document.querySelector('.scr'); const bad = []; r.querySelectorAll('*').forEach(el => { if (el.closest('svg') && el.tagName !== 'svg') return; const b = el.getBoundingClientRect(); if (b.width && (b.right > ${w} + 1 || b.bottom > ${h} + 1)) bad.push(el.tagName + '.' + (el.className.baseVal ?? el.className) + ' ' + Math.round(b.right) + 'x' + Math.round(b.bottom)); if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow === 'visible' && el.children.length === 0) bad.push('overflowtext:' + el.textContent.slice(0, 30)); }); return bad.slice(0, 8).join(' | '); })()`, returnByValue: true });
  if (process.env.EVAL) console.log('EVAL', (await send('Runtime.evaluate', { expression: process.env.EVAL, returnByValue: true, awaitPromise: true })).result.value);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, f.replace('.html', '.png')), Buffer.from(shot.data, 'base64'));
  console.log(f, ov.result.value ? 'OUT OF BOUNDS: ' + ov.result.value : 'ok');
}
ws.close(); chrome.kill();
