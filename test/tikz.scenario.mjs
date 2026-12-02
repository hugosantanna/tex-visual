export default async function ({ page, goto, assert, waitFor, sleep, shot }) {
  const requests = [];
  page.on('request', req => requests.push(req.url()));
  const picture = () => page.$eval('img.tv-tikz', img => {
    const svg = new DOMParser().parseFromString(decodeURIComponent(img.src.slice(img.src.indexOf(',') + 1)), 'image/svg+xml');
    // The bundled BaKoMa fonts map OT1 glyph slots into the private-use area.
    const glyphs = [...svg.querySelectorAll('text')].map(el => el.textContent).join('');
    return glyphs.replace(/[\uf000-\uf07f\uf0bf]/g, c => c === '\uf0bf' ? 'ø' : String.fromCharCode(c.charCodeAt(0) - 0xf000));
  }).catch(() => '');
  const configure = enabled => page.evaluate(enabled => window.postMessage({ type: 'config', data: { tikzPreview: enabled } }, '*'), enabled);
  const change = (from, to) => page.evaluate((from, to) => {
    const v = window.__tv.view;
    const at = v.state.doc.toString().indexOf(from);
    if (at < 0) throw Error('Missing source: ' + from);
    v.dispatch({ changes: { from: at, to: at + from.length, insert: to } });
  }, from, to);
  await change('Start here.', 'Start here.\n' + 'A separate paragraph.\n\n'.repeat(140));
  await goto('Start here.');
  await configure(true);
  await sleep(500);
  assert(!requests.some(url => url.includes('/tikz')), 'no TikZ resources while enabled but off screen');
  await configure(false);
  await goto('Finish here.');
  await sleep(400);
  assert(!await picture() && !requests.some(url => url.includes('/tikz')), 'opt-out leaves visible source untouched');
  await configure(true);
  const svg = await waitFor(picture, 20000);
  assert(svg && svg.includes('Start') && svg.includes('End'), 'visible picture uses imported macro, color, style, and positioning library');
  if (!svg) throw Error('Missing initial TikZ picture');
  await shot('tikz-rendered');
  await page.click('img.tv-tikz');
  assert(!await picture(), 'click reveals source');
  await change('{End}', '{Kjøper}');
  await goto('Finish here.');
  const edited = await waitFor(picture);
  assert(edited.includes('Kjøper'), 'leaving edited source renders new label');
  await change('\\node[diagram box]', '\\undefinedDiagramCommand\\node[diagram box]');
  await goto('Finish here.');
  await sleep(1500);
  assert(!await picture(), 'erroneous source stays editable');
  // Drop one RPC to exercise the wall-clock timeout without a busy TeX program.
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.method === 'texify') {
        Worker.prototype.postMessage = send;
        window.__tikzDropped = true;
        return;
      }
      return send.call(this, message, ...args);
    };
  });
  await change('\\undefinedDiagramCommand', '');
  await change('{Kjøper}', '{Late}');
  assert(await waitFor(() => page.evaluate(() => window.__tikzDropped)), 'timeout fixture reached the worker');
  await sleep(12500);
  assert(!await picture(), 'timed out picture remains source');
  await change('{Late}', '{Again}');
  assert(await waitFor(async () => (await picture()).includes('Again'), 18000), 'next edit renders with a fresh worker');
  await page.evaluate(() => {
    const data = { ...window.__EXT__, rootPreamble: window.__EXT__.rootPreamble.replace('{Start}', '{Updated}') };
    window.postMessage({ type: 'external', data }, '*');
  });
  assert(await waitFor(async () => (await picture()).includes('Updated')), 'preamble change invalidates the picture');
  await configure(false);
  await sleep(100);
  assert(!await picture(), 'disabling removes preview');
}
