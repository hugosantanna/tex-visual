// What changed since a commit, shown where it stands, as a word processor tracks changes: text that was added is
// colored, text that was removed is struck through at the place it had, and a bar in the margin marks every
// line that differs. The host sends the committed text (lib/git.js); the rest happens here, as the file is typed in.
//
// The marks are laid over the page from outside decorate.js: what the page shows as source or as plain text
// takes them as they are. A change inside something drawn (a formula, a citation) cannot show there, so the
// drawn thing is marked as a whole; inside a table or a figure, the bar in the margin is what tells.
import { Chunk } from '@codemirror/merge';
import { StateField, StateEffect, Text } from '@codemirror/state';
import { Decoration, WidgetType, EditorView, layer, BlockType } from '@codemirror/view';
import { decoField, parseField, focusField } from './decorate.js';
import { texToHtml, esc } from './render.js';
import { textDiff } from './textdiff.js';

export const setDiffBase = StateEffect.define();    // the committed text; null when there is none or the view is off

// by lines, then by words (textdiff.js): the package's own differ calls two versions that are far apart one change
const CONF = { override: textDiff };

export const diffField = StateField.define({
  create: () => ({ base: null, chunks: [] }),
  update(v, tr) {
    let { base, chunks } = v, fresh = false;
    for (const e of tr.effects) {
      if (!e.is(setDiffBase)) continue;
      base = e.value == null ? null : Text.of(e.value.split('\n'));
      chunks = base ? Chunk.build(base, tr.newDoc, CONF) : [];
      fresh = true;
    }
    if (!fresh && tr.docChanged && base) chunks = Chunk.updateB(chunks, base, tr.newDoc, tr.changes, CONF);
    return fresh || (tr.docChanged && base) ? { base, chunks } : v;
  },
});

const BLANK = /^\s*$/;
const squeeze = (s) => s.replace(/\s+/g, ' ').trim();
const breaks = (s) => /\n[ \t]*\n/.test(s);            // holds the blank line that ends a paragraph

// A word, as a reader of the source sees one: a command with its backslash, a number with its decimal point.
const WORD = /[\p{L}\p{N}\\@_]/u, DIGIT = /\d/;
const wordAt = (s, i) => i >= 0 && i < s.length && (WORD.test(s[i]) || ((s[i] === '.' || s[i] === ',') && DIGIT.test(s[i - 1] || '') && DIGIT.test(s[i + 1] || '')));

/**
 * The differ answers in characters: "A sentence" against "And" keeps the A and changes the rest. A reader wants
 * the words. A change that begins or ends inside a word, on either side, takes the whole word; changes that then
 * touch become one. Positions are in the two strings given, as the changes are.
 */
export function wholeWords(changes, a, b) {
  const out = [];
  for (let i = 0; i < changes.length; i++) {
    let { fromA, toA, fromB, toB } = changes[i];
    const prev = out[out.length - 1], floor = prev ? prev.toA : 0, ceil = i + 1 < changes.length ? changes[i + 1].fromA : a.length;
    if (wordAt(a, fromA - 1) && ((toA > fromA && wordAt(a, fromA)) || (toB > fromB && wordAt(b, fromB)))) {
      while (fromA > floor && fromB > 0 && wordAt(a, fromA - 1)) { fromA--; fromB--; if (a[fromA] === '\\') break; }
    }
    if (a[toA] !== '\\' && wordAt(a, toA) && ((toA > fromA && wordAt(a, toA - 1)) || (toB > fromB && wordAt(b, toB - 1)))) {
      while (toA < ceil && toB < b.length && a[toA] !== '\\' && wordAt(a, toA)) { toA++; toB++; }
    }
    if (prev && fromA <= prev.toA && fromB <= prev.toB) { prev.toA = Math.max(prev.toA, toA); prev.toB = Math.max(prev.toB, toB); }
    else out.push({ fromA, toA, fromB, toB });
  }
  return out;
}

const lists = new WeakMap();
/** [from, to) of a text with the white space around it: one line break does not tell whether a blank line stands there. */
function spaceAround(text, from, to) {
  const lo = Math.max(0, from - 80), s = text.sliceString(lo, Math.min(text.length, to + 80));
  let a = from - lo, b = Math.min(to - lo, s.length);
  while (a > 0 && /\s/.test(s[a - 1])) a--;
  while (b < s.length && /\s/.test(s[b])) b++;
  return s.slice(a, b);
}

/**
 * The changes to show, in the document's positions: { from, to, ins, del, para }, where [from, to) is what was
 * added (empty when text was only removed) and del is what stood there before.
 * A paragraph wrapped or indented another way is the same paragraph: the same words with other space between
 * them are no change, unless a paragraph was split ('split' in para) or two were joined ('join').
 */
export function changeList(state) {
  const diff = state.field(diffField, false);
  if (!diff || !diff.base) return [];
  let list = lists.get(diff);
  if (list) return list;
  list = [];
  const doc = state.doc;
  for (const c of diff.chunks) {
    const a = diff.base.sliceString(c.fromA, Math.min(c.toA, diff.base.length)), b = doc.sliceString(c.fromB, Math.min(c.toB, doc.length));
    for (const ch of wholeWords(c.changes, a, b)) {
      const del = a.slice(ch.fromA, ch.toA), ins = b.slice(ch.fromB, ch.toB);
      let para = null;
      if (squeeze(del) === squeeze(ins)) {
        const was = breaks(spaceAround(diff.base, c.fromA + ch.fromA, c.fromA + ch.toA)), is = breaks(spaceAround(doc, c.fromB + ch.fromB, c.fromB + ch.toB));
        if (was === is) continue;
        para = is ? 'split' : 'join';
      }
      list.push({ from: c.fromB + ch.fromB, to: c.fromB + Math.min(ch.toB, b.length), ins, del, para });
    }
  }
  lists.set(diff, list);
  return list;
}

/**
 * The lines that differ from the commit, for the bar in the margin: line number -> 'add' for a line that is new
 * as a whole, 'del' for one where lines were taken out and nothing else changed, 'mod' for the rest.
 */
export function changedLines(state) {
  const out = new Map(), doc = state.doc;
  for (const c of changeList(state)) {
    const a = doc.lineAt(c.from), b = c.to > c.from ? doc.lineAt(c.to - 1) : a;      // an added stretch that ends with a line break stops there
    for (let n = a.number; n <= b.number; n++) {
      const line = n === a.number ? a : n === b.number ? b : doc.line(n);
      if (a !== b && BLANK.test(line.text)) continue;        // the blank lines of a stretch that was added: nothing to stand beside
      const rest = doc.sliceString(line.from, Math.max(line.from, Math.min(c.from, line.to))) + doc.sliceString(Math.min(Math.max(c.to, line.from), line.to), line.to);
      const kind = c.para ? 'mod' : BLANK.test(c.del) && BLANK.test(rest) ? 'add' : BLANK.test(c.ins) && c.del.includes('\n') ? 'del' : 'mod';
      const was = out.get(n);
      out.set(n, was && was !== kind ? 'mod' : kind);
    }
  }
  return out;
}

// ------------------------------------------------------------------ on the page

/** Close unclosed groups and drop stray '}' so a fragment can be drawn; null for environments or unclosed math. */
function whole(s) {
  if (/\\(begin|end)\b/.test(s)) return null;
  let depth = 0, math = 0, out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') { out += s.slice(i, i + 2); i++; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { if (depth === 0) continue; depth--; }
    else if (ch === '$') math++;
    out += ch;
  }
  return math % 2 === 0 ? out + '}'.repeat(depth) : null;
}

/** Text that was removed, as it would have read; as source when it is a fragment that cannot be drawn. */
export function removedHtml(text, ctx) {
  let t = text.replace(/[ \t]*\n[ \t]*\n\s*/g, ' ¶ ').replace(/\s+/g, ' ');
  if (t.length > 1500) t = t.slice(0, 900) + ' … ' + t.slice(-400);       // a section that went: its start and its end
  else {
    const src = whole(t);
    if (src) {
      try { const html = texToHtml(src, ctx); if (html && /\S/.test(html.replace(/<[^>]*>/g, ''))) return html; } catch (_e) { /* as source, below */ }
    }
  }
  return esc(t);
}

class Removed extends WidgetType {
  constructor(text, ctx, sep = false) { super(); this.text = text; this.ctx = ctx; this.sep = sep; }
  eq(o) { return o.text === this.text && o.sep === this.sep; }
  toDOM() {
    const el = document.createElement('del');
    el.className = this.sep ? 'tv-del tv-del-sep' : 'tv-del';
    el.title = 'Removed since the commit';
    el.innerHTML = removedHtml(this.text, this.ctx);
    return el;
  }
  ignoreEvent() { return true; }
}

/** A paragraph that was split shows where: there is no text to color. */
class Break extends WidgetType {
  eq() { return true; }
  toDOM() {
    const el = document.createElement('ins');
    el.className = 'tv-ins tv-ins-break';
    el.title = 'A paragraph starts here since the commit';
    el.textContent = '¶';
    return el;
  }
  ignoreEvent() { return true; }
}

// inclusive, to open before whatever starts at the same place: a formula that is new as a whole is then inside the mark
const INS = Decoration.mark({ tagName: 'ins', class: 'tv-ins', inclusive: true });
const brief = (s) => { s = squeeze(s); return s.length > 240 ? s.slice(0, 240) + '…' : s; };

function buildDeco(state) {
  const list = changeList(state);
  if (!list.length) return Decoration.none;
  const page = state.field(decoField, false) || Decoration.none;
  const parsed = state.field(parseField, false);
  const ctx = parsed ? parsed.ctx : {};
  const out = [], marked = new Map();        // drawn things marked as changed: "from,to" -> what to say of them

  // the drawn thing a change lies inside, where a mark or a struck word would not show
  const drawnAround = (from, to) => {
    let hit = null;
    page.between(from, Math.max(from, to), (f, t, d) => {
      if (t <= f || d.spec.block || !d.spec.widget) return undefined;
      const inside = to > from ? (f <= from && to <= t && !(f === from && t === to)) : (f < from && from < t);
      if (inside) { hit = [f, t]; return false; }
      return undefined;
    });
    return hit;
  };

  for (const c of list) {
    const around = drawnAround(c.from, c.to);
    if (around) {
      const key = around.join(',');
      const say = (BLANK.test(c.del) ? '' : 'was: ' + brief(c.del)) + (BLANK.test(c.ins) ? '' : (BLANK.test(c.del) ? 'added: ' : '  →  ') + brief(c.ins));
      marked.set(key, marked.has(key) ? marked.get(key) + '\n' + say : say);
      continue;
    }
    if (c.para) {       // the words are the same; the paragraphs are not
      out.push(Decoration.widget({ widget: c.para === 'split' ? new Break() : new Removed('\n\n', ctx), side: -1 }).range(c.from));
      continue;
    }
    const hasIns = c.to > c.from && !BLANK.test(c.ins);
    // CodeMirror puts a cm-widgetBuffer between <del> and <ins>, so the gap lives on <del> itself
    if (!BLANK.test(c.del)) out.push(Decoration.widget({ widget: new Removed(c.del, ctx, hasIns && !/\s$/.test(c.del) && !/^\s/.test(c.ins)), side: -1 }).range(c.from));
    if (hasIns) out.push(INS.range(c.from, c.to));
  }
  for (const [key, say] of marked) {
    const [f, t] = key.split(',').map(Number);
    out.push(Decoration.mark({ class: 'tv-mod', inclusive: true, attributes: { title: 'Changed since the commit\n' + say } }).range(f, t));
  }
  return Decoration.set(out, true);
}

const changesDeco = StateField.define({
  create: buildDeco,
  update(v, tr) {
    if (tr.docChanged || tr.startState.field(diffField) !== tr.state.field(diffField) ||
        tr.startState.field(decoField) !== tr.state.field(decoField)) return buildDeco(tr.state);
    return v;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ------------------------------------------------------------------ the bar in the margin

class Bar {
  constructor(kind, x, y, h) { this.kind = kind; this.x = x; this.y = y; this.h = h; }
  eq(o) { return o.kind === this.kind && o.x === this.x && o.y === this.y && o.h === this.h; }
  draw() { return this.place(document.createElement('div')); }
  update(el) { this.place(el); return true; }
  place(el) {
    el.className = 'tv-chgbar tv-chgbar-' + this.kind;
    el.style.left = this.x + 'px';
    el.style.top = this.y + 'px';
    el.style.height = this.h + 'px';
    return el;
  }
}

function bars(view) {
  const { state } = view, doc = state.doc;
  const lines = changedLines(state);
  if (!lines.size) return [];
  const round = (v) => Math.round(v * 10) / 10;
  // laid out as the line numbers are (lines.js): in the scroller's coordinates, in the gap left of the text
  const sr = view.scrollDOM.getBoundingClientRect();
  const left0 = sr.left - view.scrollDOM.scrollLeft * view.scaleX;
  const top0 = sr.top - view.scrollDOM.scrollTop * view.scaleY;
  const content = view.contentDOM.getBoundingClientRect();
  const x = round(content.left + parseFloat(getComputedStyle(view.contentDOM).paddingLeft) * view.scaleX - left0 - 7);
  const out = [];
  for (const block of view.viewportLineBlocks) {
    for (const b of Array.isArray(block.type) ? block.type : [block]) {
      if (b.type === BlockType.Text) {
        for (let pos = b.from; pos <= b.to;) {
          const line = doc.lineAt(pos);
          pos = line.to + 1;
          const kind = lines.get(line.number);
          if (!kind) continue;
          const a = view.coordsAtPos(line.from, 1), z = view.coordsAtPos(line.to, -1);
          if (!a) continue;
          // a line the page hides (a \label, a length) still gets a tick
          out.push(new Bar(kind, x, round(a.top - top0), round(Math.max(4, (z ? Math.max(z.bottom, a.bottom) : a.bottom) - a.top))));
        }
      } else if (b.widget && b.length > 0 && b.height > 0) {
        // a table, a figure, a display: one bar for the lines it stands for
        let kind = null;
        for (let n = doc.lineAt(b.from).number, e = doc.lineAt(b.to).number; n <= e; n++) {
          const k = lines.get(n);
          if (k) kind = kind && kind !== k ? 'mod' : k;
        }
        if (kind) out.push(new Bar(kind === 'del' ? 'mod' : kind, x, round(view.documentTop + b.top * view.scaleY - top0 + 3), round(Math.max(4, b.height * view.scaleY - 6))));
      }
    }
  }
  return out;
}

const barLayer = layer({
  above: false,
  class: 'tv-chgbars',
  update: (u) => u.docChanged || u.selectionSet || u.viewportChanged || u.geometryChanged ||
    u.startState.field(diffField) !== u.state.field(diffField) ||
    u.startState.field(decoField) !== u.state.field(decoField) ||
    u.startState.field(focusField) !== u.state.field(focusField),
  markers: bars,
});

export const changes = [diffField, changesDeco, barLayer];

// ------------------------------------------------------------------ from one change to the next

/** Put the cursor on the next change (dir 1) or the one before (dir -1), around the ends of the document. */
export function gotoChange(view, dir) {
  const list = changeList(view.state);
  if (!list.length) return false;
  const head = view.state.selection.main.head;
  let i;
  if (dir > 0) { i = list.findIndex((c) => c.from > head); if (i < 0) i = 0; }
  else { i = list.length - 1; for (let k = list.length - 1; k >= 0; k--) if (list[k].from < head) { i = k; break; } }
  view.dispatch({ selection: { anchor: list[i].from }, effects: EditorView.scrollIntoView(list[i].from, { y: 'center' }) });
  view.focus();
  return true;
}
