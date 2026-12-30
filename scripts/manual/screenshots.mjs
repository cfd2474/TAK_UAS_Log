// Takes the screenshots of the user manual, docs/images/*.webp, with an installed Chrome.
//   node scripts/manual/screenshots.mjs http://127.0.0.1:3080 [name ...]
// The server must hold the flights of demo-data.mjs. With names, only those pictures are taken.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = new URL(process.argv[2] ?? 'http://127.0.0.1:3080');
const only = process.argv.slice(3);
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const folder = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/images');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const profile = mkdtempSync(join(tmpdir(), 'manual-chrome-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--lang=en-US',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable', '--no-proxy-server',
  // Shows an example address instead of that of the test server.
  `--host-resolver-rules=MAP logs.example.com ${target.hostname}:${target.port}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
const browserUrl = await new Promise((done, fail) => {
  let output = '';
  chrome.stderr.on('data', (data) => {
    output += data;
    const match = output.match(/ws:\/\/\S+/);
    if (match) done(match[0]);
  });
  chrome.on('exit', () => fail(new Error(`Chrome did not start: ${output}`)));
});
const [page] = await (await fetch(`http://${new URL(browserUrl).host}/json/list`)).json();
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((done) => { socket.onopen = done; });
let last = 0;
const waiting = new Map();
socket.onmessage = ({ data }) => {
  const { id, result, error } = JSON.parse(data);
  waiting.get(id)?.(error ? Promise.reject(new Error(error.message)) : result);
  waiting.delete(id);
};
const send = (method, params = {}) => new Promise((done) => {
  waiting.set(++last, done);
  socket.send(JSON.stringify({ id: last, method, params }));
});

/** Runs code in the page, with the helpers below. */
async function run(code) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}
const HELPERS = `
  window.wait = (ms) => new Promise((done) => setTimeout(done, ms));
  window.shown = (e) => e.getClientRects().length > 0;
  window.withText = (text, selector = 'button') => {
    const all = [...document.querySelectorAll(selector)].filter(shown);
    const found = all.find((e) => e.textContent.trim() === text) ?? all.find((e) => e.textContent.trim().startsWith(text));
    if (!found) throw new Error('Not on the page: ' + text);
    return found;
  };
  window.click = async (text, selector, ms = 500) => { withText(text, selector).click(); await wait(ms); };
  window.set = (element, value) => {
    const type = element.tagName === 'SELECT' ? HTMLSelectElement : element.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(element, value);
    element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  };
  window.openFlight = async (name) => {
    await click('Flights');
    [...document.querySelectorAll('[data-flight-id]')].find((e) => e.textContent.includes(name)).click();
    await wait(3500);
  };
  window.settings = async () => { document.querySelector('button[title="Settings"], button[aria-label="Settings"]').click(); await wait(3000); };
  window.choose = async (current, option) => { await click(current, 'button'); await click(option, '[data-option]', 1500); };
  /** The box of a page or window that has this heading. */
  window.box = (heading, selector = '.card, section, [role=dialog]') => withText(heading, 'h2, h3, h4').closest(selector);
  window.dialog = () => [...document.querySelectorAll('[role=dialog], dialog[open]')].at(-1);
  window.menu = (e) => e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 170, clientY: e.getBoundingClientRect().top + 20 }));
  /** Elements to cut out of the picture; without any, the whole window is shown. */
  window.mark = (...elements) => { window.marked = elements; };
`;

async function size(width, height, mobile = false) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.5, mobile });
}
async function load() {
  const { errorText } = await send('Page.navigate', { url: 'http://logs.example.com/' });
  if (errorText) throw new Error(`Could not open the app: ${errorText}`);
  await sleep(2500);
  await run(HELPERS);
}

/** `code` prepares the page. It can `mark` elements to cut out; otherwise the whole window is shown. */
const SHOTS = (await import('./shots.mjs')).default;

mkdirSync(folder, { recursive: true });
const failed = [];
try {
  await send('Page.enable');
  await size(1360, 850);
  await send('Emulation.setTimezoneOverride', { timezoneId: 'America/Denver' }); // where the made-up flights take place
  await load();
  await run("localStorage.setItem('themeMode', 'light'); localStorage.setItem('unitPrefs', JSON.stringify({ distance: 'imperial', speed: 'mph', altitude: 'imperial', temperature: 'imperial' })); localStorage.setItem('dateLocale', 'MM/DD/YYYY');");
  for (const { name, width = 1360, height = 850, mobile, margin = 12, code } of SHOTS) {
    if (only.length && !only.includes(name)) continue;
    // A busy computer can take too long to show a page, so there is a second try.
    for (let tries = 1; tries <= 2; tries++) try {
      await size(width, height, mobile);
      await load();
      await run(code);
      const clip = await run(`
        if (!window.marked) return null;
        marked[0].scrollIntoView({ block: 'center' }); await wait(400);
        const boxes = marked.map((e) => e.getBoundingClientRect());
        const left = Math.max(0, Math.min(...boxes.map((b) => b.left)) - ${margin}), top = Math.max(0, Math.min(...boxes.map((b) => b.top)) - ${margin});
        return { x: left, y: top, width: Math.min(innerWidth, Math.max(...boxes.map((b) => b.right)) + ${margin}) - left,
          height: Math.min(innerHeight, Math.max(...boxes.map((b) => b.bottom)) + ${margin}) - top, scale: 1 };`);
      const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: 80, ...(clip && { clip }) });
      writeFileSync(join(folder, `${name}.webp`), Buffer.from(data, 'base64'));
      console.log(name, Math.round(data.length * 0.75 / 1024), 'KB');
      break;
    } catch (error) {
      if (tries < 2) continue;
      failed.push(name);
      console.error(name, 'FAILED:', error.message.split('\n')[0]);
    }
  }
} finally {
  socket.close();
  chrome.kill();
  await sleep(1000);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    console.warn(`Could not delete ${profile}`);
  }
}
if (failed.length) process.exit(1);
