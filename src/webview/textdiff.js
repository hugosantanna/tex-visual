// The difference between two versions of a paper, found the way a reader would look for it: first which lines
// are not in both, then, within those, which words. A differ that goes character by character from one end
// gives up between versions that are far apart (ten commits of a draft) and calls the whole file changed;
// lines that did not change hold everything else in place, however much did.
import { diff, Change } from '@codemirror/merge';

// A command with its backslash, a number with its decimal point, a word, a run of white space, or one other character.
const TOKEN = /\\[a-zA-Z@]+\*?|\d+(?:[.,]\d+)*|[\p{L}\p{N}_]+|\s+|[^]/gu;
const LINE = /[^\n]*\n|[^\n]+$/g;
const PARA = /\n[ \t]*\n/;
const FIRST = 0x100, LAST = 0xd7ff;        // one character for each distinct piece, short of the surrogates

/** The difference between two lists of strings, in items. Null when they hold more distinct strings than fit. */
function pieces(as, bs, conf) {
  const codes = new Map();
  let next = FIRST, full = false;
  const encode = (parts) => {
    let s = '';
    for (const p of parts) {
      let c = codes.get(p);
      if (c === undefined) { if (next > LAST) { full = true; return ''; } codes.set(p, c = next++); }
      s += String.fromCharCode(c);
    }
    return s;
  };
  const ca = encode(as), cb = encode(bs);
  return full ? null : diff(ca, cb, conf);
}

/** Where each item of a list starts in the text they make up, and where the last one ends. */
function starts(parts) {
  const at = new Array(parts.length + 1);
  at[0] = 0;
  for (let i = 0; i < parts.length; i++) at[i + 1] = at[i] + parts[i].length;
  return at;
}

/**
 * Two sentences that say different things still share their "the" and their "of". Kept as common text, such
 * words cut a rewritten passage into shreds: a struck phrase, a word that stayed, a new phrase, and so on. An
 * unchanged stretch that is shorter than the changes on both sides of it is such a coincidence, not text that
 * stayed: it goes into the change, which then reads as one passage replaced by another.
 */
function settle(changes, a) {
  const size = (c) => Math.max(c.toA - c.fromA, c.toB - c.fromB);
  for (let again = true; again && changes.length > 1;) {
    again = false;
    const out = [changes[0]];
    for (let i = 1; i < changes.length; i++) {
      const p = out[out.length - 1], c = changes[i];
      const gap = a.slice(p.toA, c.fromA), mid = gap.trim();
      // pure whitespace merges (except paragraph breaks); a non-empty gap merges only if it is one short word inside a rewrite, never across a pure insertion
      const merge = !mid
        ? !PARA.test(gap)
        : mid.length <= 8 && !/[\s.!?]/.test(mid) && p.toA > p.fromA && c.toA > c.fromA && (p.toB > p.fromB || c.toB > c.fromB) &&
          mid.length <= Math.min(size(p), size(c)) && mid.length * 3 <= size(p) + size(c);
      if (merge) { out[out.length - 1] = { fromA: p.fromA, toA: c.toA, fromB: p.fromB, toB: c.toB }; again = true; }
      else out.push(c);
    }
    changes = out;
  }
  return changes;
}

/** The words that differ between a and b, which stand at baseA and baseB of the whole texts. */
function words(a, b, baseA, baseB, out) {
  const ta = a.match(TOKEN) || [], tb = b.match(TOKEN) || [];
  // treat soft line breaks and spaces as equal before settle(), while keeping \n\n distinct
  const key = (t) => (/^\s+$/.test(t) && !PARA.test(t) ? ' ' : t);
  const d = pieces(ta.map(key), tb.map(key), { timeout: 200 });
  let found;
  if (d) {
    const oa = starts(ta), ob = starts(tb);
    found = d.map((c) => ({ fromA: oa[c.fromA], toA: oa[c.toA], fromB: ob[c.fromB], toB: ob[c.toB] }));
  } else found = diff(a, b, { scanLimit: 2000, timeout: 200 }).map((c) => ({ fromA: c.fromA, toA: c.toA, fromB: c.fromB, toB: c.toB }));
  for (const c of settle(found, a)) out.push(new Change(baseA + c.fromA, baseA + c.toA, baseB + c.fromB, baseB + c.toB));
}

/** The changes from a to b, each a whole number of words, in the positions of the two texts. */
export function textDiff(a, b) {
  const out = [];
  if (a === b) return out;
  const la = a.match(LINE) || [], lb = b.match(LINE) || [];
  const d = la.length + lb.length > 6 ? pieces(la, lb, { timeout: 500 }) : null;
  if (!d) { words(a, b, 0, 0, out); return out; }
  const oa = starts(la), ob = starts(lb);
  for (const c of d) words(a.slice(oa[c.fromA], oa[c.toA]), b.slice(ob[c.fromB], ob[c.toB]), oa[c.fromA], ob[c.fromB], out);
  return out;
}
