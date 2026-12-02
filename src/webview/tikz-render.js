// Loaded on first use. Serialize jobs because the TeX worker has one virtual filesystem.
import { spawn } from 'threads';

let session;
let queue = Promise.resolve();
const fonts = new Map();

// VS Code's resource service is attached to the webview document. Read worker
// assets through that document, restricted to named files in the bundled runtime.
function workerFetch() {
  self.fetch = url => new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = ({ data }) => {
      channel.port1.close();
      if (data instanceof ArrayBuffer) resolve(new Response(data));
      else reject(Error('Unavailable TikZ resource'));
    };
    self.postMessage({ tikzAsset: String(url) }, [channel.port2]);
  });
}

async function start(current, root) {
  const response = await fetch(root + '/run-tex.js', { signal: current.abort.signal });
  if (!response.ok) throw Error('Missing TikZ worker');
  const bundle = await response.blob();
  current.abort.signal.throwIfAborted();
  const guard = '(' + workerFetch.toString() + ')();\n';
  const url = URL.createObjectURL(new Blob([guard, bundle], { type: 'text/javascript' }));
  current.worker = new Worker(url);
  current.worker.addEventListener('message', async ({ data, ports }) => {
    if (typeof data === 'string' && data.startsWith('!')) current.texError ||= data;
    if (!ports[0] || typeof data?.tikzAsset !== 'string') return;
    const file = data.tikzAsset.slice(root.length + 1);
    try {
      if (!data.tikzAsset.startsWith(root + '/') || !/^(?:core[.]dump[.]gz|tex[.]wasm[.]gz|tex_files\/[a-zA-Z0-9_.+-]+[.]gz)$/.test(file)) throw Error();
      const asset = await fetch(data.tikzAsset, { signal: current.abort.signal });
      if (!asset.ok) throw Error();
      const bytes = await asset.arrayBuffer();
      ports[0].postMessage(bytes, [bytes]);
    } catch { ports[0].postMessage(null); }
    finally { ports[0].close(); }
  });
  const api = await spawn(current.worker).finally(() => URL.revokeObjectURL(url));
  await api.load(root);
  return api;
}

async function fontData(root, name) {
  if (!fonts.has(name)) {
    const result = fetch(root + '/fonts/' + name + '.woff2').then(async response => {
      if (!response.ok) throw Error('Missing font ' + name);
      const bytes = new Uint8Array(await response.arrayBuffer());
      return 'data:font/woff2;base64,' + btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
    }).catch(error => { fonts.delete(name); throw error; });
    fonts.set(name, result);
  }
  return fonts.get(name);
}

async function imageData(svgText, root) {
  const svg = new DOMParser().parseFromString(svgText, 'image/svg+xml').documentElement;
  if (svg.localName !== 'svg') throw Error('Invalid TikZ image');
  // An SVG loaded as <img> has no ambient page fonts. Embed only the faces this picture uses.
  const names = new Set(Array.from(svg.querySelectorAll('[font-family]'), el => el.getAttribute('font-family')));
  const rules = await Promise.all([...names].filter(name => /^[a-z0-9]+$/i.test(name)).map(async name =>
    '@font-face{font-family:' + name + ';src:url(' + await fontData(root, name) + ')}'));
  const style = svg.ownerDocument.createElementNS(svg.namespaceURI, 'style');
  style.textContent = rules.join('\n');
  svg.prepend(style);
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
}

// This TeX format accepts 7-bit input. Translate Nordic text only in the rendering copy.
const nordic = { 'ø': '{\\o}', 'Ø': '{\\O}', 'æ': '{\\ae}', 'Æ': '{\\AE}', 'å': '{\\aa}', 'Å': '{\\AA}' };
const texText = value => value.replace(/[øØæÆåÅ]/g, c => nordic[c]);

function release(current) {
  if (!current) return;
  current.abort.abort();
  current.worker?.terminate();
  if (session === current) session = null;
}

let generation = 0;
export function stop() {
  generation++;
  release(session);
  fonts.clear();
}

async function renderOne(source, setup, root) {
  const current = session ||= { abort: new AbortController() };
  let timer, cancel;
  try {
    const timeout = new Promise((_, reject) => {
      cancel = () => reject(Error('TikZ preview disabled'));
      current.abort.signal.addEventListener('abort', cancel, { once: true });
      timer = setTimeout(() => reject(Error('TikZ timed out')), 12000);
    });
    const job = async () => {
      current.ready ||= start(current, root);
      const api = await current.ready;
      current.texError = false;
      const svg = await api.texify(texText(source), { addToPreamble: texText(setup), showConsole: 'true' })
        .catch(error => { throw current.texError ? Error(current.texError) : error; });
      if (current.texError) throw Error(current.texError);
      return imageData(svg, root);
    };
    return await Promise.race([job(), timeout]);
  } catch (error) {
    release(current);
    throw error;
  } finally {
    clearTimeout(timer);
    current.abort.signal.removeEventListener('abort', cancel);
  }
}

export function render(source, setup, root) {
  const active = generation;
  const next = queue.then(() => active === generation ? renderOne(source, setup, root) : null);
  queue = next.catch(() => {});
  return next;
}
