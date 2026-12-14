// Top-10 word frequency in Node: count lowercase a-z words in the input
// file and write the ten most frequent as "<word> <count>", count
// descending, ties in ascending lexicographic (byte) order.
//
// One pass over the raw bytes with a custom open-addressing hash table.
// Each slot is four int32s in one typed array: word start + 1 (0 = empty),
// word length, count, and the word's first four bytes packed. Probing
// compares length, packed prefix and then every remaining byte, so words
// are never merged on a hash or prefix alone. The best ten are then picked
// from the distinct slots without sorting all of them.
const fs = require('fs');

function solve(buf) {
  const n = buf.length;
  let size = 16384;
  while (size < 262144 && size * 3 < n) size <<= 1;
  let mask = size - 1;
  let tab = new Int32Array(size * 4);
  let distinct = new Int32Array(size);
  let nd = 0;

  let i = 0;
  while (i < n) {
    let c = buf[i];
    if (c < 97 || c > 122) { i++; continue; }
    const start = i;
    // Rotate-xor hash: cheaper per byte than a multiply hash on long
    // words and well spread for short ones. Identity is never decided
    // by the hash alone; probing compares the whole word.
    let h = 0;
    while (i < n && (c = buf[i]) >= 97 && c <= 122) {
      h = (((h << 5) | (h >>> 27)) ^ c) | 0;
      i++;
    }
    const len = i - start;
    const pack = len >= 4
      ? buf[start] | (buf[start + 1] << 8) | (buf[start + 2] << 16) | (buf[start + 3] << 24)
      : 0;
    let slot = (h ^ (h >>> 16)) & mask;
    for (;;) {
      const o = slot * 4;
      const s = tab[o];
      if (s === 0) {
        tab[o] = start + 1;
        tab[o + 1] = len;
        tab[o + 2] = 1;
        tab[o + 3] = pack;
        distinct[nd++] = slot;
        if (nd > size - (size >> 2)) {
          // Grow and rehash (hashes are recomputed from the word bytes).
          const oldTab = tab, oldDistinct = distinct, oldNd = nd;
          size <<= 1; mask = size - 1;
          tab = new Int32Array(size * 4);
          distinct = new Int32Array(size);
          nd = 0;
          for (let d = 0; d < oldNd; d++) {
            const oo = oldDistinct[d] * 4;
            const os = oldTab[oo] - 1, olen = oldTab[oo + 1];
            let oh = 0;
            for (let j = 0; j < olen; j++) oh = (((oh << 5) | (oh >>> 27)) ^ buf[os + j]) | 0;
            let ns = (oh ^ (oh >>> 16)) & mask;
            while (tab[ns * 4] !== 0) ns = (ns + 1) & mask;
            const no = ns * 4;
            tab[no] = oldTab[oo];
            tab[no + 1] = olen;
            tab[no + 2] = oldTab[oo + 2];
            tab[no + 3] = oldTab[oo + 3];
            distinct[nd++] = ns;
          }
        }
        break;
      }
      if (tab[o + 1] === len && tab[o + 3] === pack) {
        const ss = s - 1;
        let eq = true;
        for (let j = len >= 4 ? 4 : 0; j < len; j++) {
          if (buf[ss + j] !== buf[start + j]) { eq = false; break; }
        }
        if (eq) { tab[o + 2]++; break; }
      }
      slot = (slot + 1) & mask;
    }
  }

  // Pick the best ten distinct slots, best first.
  const best = [];
  const cmpWord = (a, b) => {
    const la = tab[a * 4 + 1], lb = tab[b * 4 + 1];
    const m = la < lb ? la : lb;
    const sa = tab[a * 4] - 1, sb = tab[b * 4] - 1;
    for (let j = 0; j < m; j++) {
      const d = buf[sa + j] - buf[sb + j];
      if (d) return d;
    }
    return la - lb;
  };
  for (let d = 0; d < nd; d++) {
    const slot = distinct[d];
    const c = tab[slot * 4 + 2];
    if (best.length === 10) {
      const last = best[9];
      const lc = tab[last * 4 + 2];
      if (c < lc || (c === lc && cmpWord(slot, last) > 0)) continue;
    }
    let k = best.length;
    while (k > 0) {
      const p = best[k - 1];
      const pc = tab[p * 4 + 2];
      if (pc > c || (pc === c && cmpWord(p, slot) < 0)) break;
      k--;
    }
    best.splice(k, 0, slot);
    if (best.length > 10) best.length = 10;
  }
  let out = '';
  for (let b = 0; b < best.length; b++) {
    const o = best[b] * 4;
    out += buf.toString('latin1', tab[o] - 1, tab[o] - 1 + tab[o + 1]) + ' ' + tab[o + 2] + '\n';
  }
  return out;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
let name = null;
try {
  const files = fs.readdirSync(inDir);
  for (let i = 0; i < files.length; i++) if (files[i].endsWith('.in')) { name = files[i]; break; }
  if (!name && files.length) name = files[0];
} catch (e) { /* no input directory: fall back to stdin/stdout */ }
if (name) {
  const buf = fs.readFileSync(inDir + '/' + name);
  fs.writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), solve(buf));
} else {
  process.stdout.write(solve(fs.readFileSync(0)));
}
