#!/usr/bin/env node
// Generates src/data/tlds.yo: the top-level-domain list linkify-it matches
// fuzzy hosts against, and the Unicode categories (P, S, Z, Cc) of uc.micro
// that linkify-it's pattern scanners test code points against.
//
// Sources (read, never written):
//   - linkify-it's own list: the `tlds_2ch` / `tlds_default` constants of the
//     build file under crossnote's node_modules (linkify-it 6.1.0).
//   - uc.micro 3.0.0's category regexes, same node_modules tree.
//
// Usage: node scripts/generate_tlds_data.mjs > src/data/tlds.yo

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const CROSSNOTE =
  process.env.CROSSNOTE || "/Users/yiyiwang/Workspace/crossnote";
const require = createRequire(import.meta.url);

// Resolve a package's main module under crossnote's node_modules.
function packageMain(name) {
  const base = path.join(CROSSNOTE, "node_modules", name);
  const pkg = JSON.parse(
    fs.readFileSync(path.join(base, "package.json"), "utf8"),
  );
  return path.join(base, pkg.main || "index.js");
}

// ---------------------------------------------------------------------------
// linkify-it's TLD list
// ---------------------------------------------------------------------------

const linkifySource = fs.readFileSync(packageMain("linkify-it"), "utf8");

function extractStringConst(source, name) {
  const re = new RegExp(`var ${name} = "((?:[^"\\\\]|\\\\.)*)";`);
  const m = source.match(re);
  if (!m) throw new Error(`${name} not found in the linkify-it build`);
  return JSON.parse(`"${m[1]}"`);
}

function unpackTlds() {
  const result = extractStringConst(linkifySource, "tlds_default").split("|");
  extractStringConst(linkifySource, "tlds_2ch")
    .split("|")
    .forEach((item) => {
      const sep = item.indexOf(":");
      const prefix = item.slice(0, sep);
      for (const suffix of item.slice(sep + 1)) result.push(prefix + suffix);
    });
  return result;
}

// The list linkify-it matches against, deduplicated and sorted by UTF-8
// bytes (the order the binary search in re.yo expects).
const tlds = [...new Set(unpackTlds())]
  .map((t) => ({ t, b: Buffer.from(t, "utf8") }))
  .sort((x, y) => Buffer.compare(x.b, y.b))
  .map((x) => x.t);

// ---------------------------------------------------------------------------
// uc.micro category ranges
// ---------------------------------------------------------------------------

// uc.micro is a transitive dependency; under pnpm it lives in the store, so
// fall back to the newest store copy when it is not linked at the top level.
function findUcMicro() {
  const top = path.join(CROSSNOTE, "node_modules", "uc.micro");
  if (fs.existsSync(top)) return top;
  const store = path.join(CROSSNOTE, "node_modules", ".pnpm");
  const dir = fs
    .readdirSync(store)
    .filter((d) => d.startsWith("uc.micro@"))
    .sort()
    .at(-1);
  return path.join(store, dir, "node_modules", "uc.micro");
}

const ucBase = findUcMicro();
const ucMain = JSON.parse(
  fs.readFileSync(path.join(ucBase, "package.json"), "utf8"),
).main;
const uc = require(path.join(ucBase, ucMain));

// The first unescaped `]` of a char class.
function matchingBracket(s) {
  for (let i = 1; i < s.length; i++) {
    if (s[i] === "\\") i++;
    else if (s[i] === "]") return i;
  }
  throw new Error("unterminated class");
}

// Read one char class body into (start, end) code point ranges.
function parseClass(body, out) {
  let i = 0;
  const readToken = () => {
    if (i >= body.length) return null;
    if (body[i] === "\\") {
      const esc = body[i + 1];
      i += 2;
      if (esc === "x") {
        const hex = body.slice(i, i + 2);
        i += 2;
        return parseInt(hex, 16);
      }
      if (esc === "u") {
        const hex = body.slice(i, i + 4);
        i += 4;
        return parseInt(hex, 16);
      }
      if (esc === "0") return 0x00;
      const map = { n: 0x0a, r: 0x0d, t: 0x09, f: 0x0c, v: 0x0b, b: 0x08 };
      if (esc in map) return map[esc];
      return esc.codePointAt(0);
    }
    const cp = body.codePointAt(i);
    i += cp > 0xffff ? 2 : 1;
    return cp;
  };
  for (;;) {
    const start = readToken();
    if (start == null) break;
    if (body[i] === "-" && i + 1 < body.length && body[i + 1] !== "]") {
      i += 1;
      const end = readToken();
      out.push([start, end]);
    } else {
      out.push([start, start]);
    }
  }
}

// Parse a uc.micro category regex source into merged code point ranges.
// Shape: `[class]` optionally followed by `|\uD800[\uDC00-\uDCFF...]`
// astral alternatives of surrogate pairs.
function parseCategory(source) {
  const ranges = [];
  let rest = source;
  if (!rest.startsWith("[")) throw new Error(`unexpected category source`);
  const end = matchingBracket(rest);
  parseClass(rest.slice(1, end), ranges);
  rest = rest.slice(end + 1);
  while (rest.startsWith("|")) {
    rest = rest.slice(1);
    // `\uXXXX` (a high surrogate) then a low-surrogate class or literal.
    const hi = rest.match(/^\\u([0-9A-Fa-f]{4})/);
    if (!hi) throw new Error(`unexpected astral alternative: ${rest.slice(0, 40)}`);
    const high = parseInt(hi[1], 16);
    rest = rest.slice(hi[0].length);
    const base = 0x10000 + (high - 0xd800) * 0x400 - 0xdc00;
    if (rest.startsWith("[")) {
      const cend = matchingBracket(rest);
      const lows = [];
      parseClass(rest.slice(1, cend), lows);
      for (const [lo1, lo2] of lows) {
        ranges.push([base + lo1, base + lo2]);
      }
      rest = rest.slice(cend + 1);
    } else {
      const lo = rest.match(/^\\u([0-9A-Fa-f]{4})/);
      if (!lo) throw new Error(`surrogate without low range: ${rest.slice(0, 40)}`);
      const low = parseInt(lo[1], 16);
      ranges.push([base + low, base + low]);
      rest = rest.slice(lo[0].length);
    }
  }
  if (rest.trim() !== "") throw new Error(`trailing category text: ${rest.slice(0, 40)}`);
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [s, e] of ranges) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}

const P = parseCategory(uc.P.source);
const S = parseCategory(uc.S.source);
const Z = parseCategory(uc.Z.source);
const Cc = parseCategory(uc.Cc.source);

// ---------------------------------------------------------------------------
// Emit — `yo fmt` lays array elements one per line and leaves the last one
// without a trailing comma, so the output must be exactly that shape.
// ---------------------------------------------------------------------------

function emitRanges(name, fnName, comment, ranges) {
  // The elements one per line, the last without a trailing comma (the shape
  // `yo fmt` leaves), and the binary-search lookup beside them, in the shape
  // of generate_case_data.mjs's nfd_survivor.
  const elems = [];
  for (const [s, e] of ranges) {
    elems.push(`  i32(0x${s.toString(16).padStart(4, "0")})`);
    elems.push(`  i32(0x${e.toString(16).padStart(4, "0")})`);
  }
  return [
    `// ${comment}`,
    `// Inclusive (start, end) code point ranges, two array elements per range.`,
    `${name} :: [`,
    elems.join(",\n"),
    `];`,
    `// Whether the code point is in the category.`,
    `${fnName} :: (fn(cp : i32) -> bool)({`,
    `  (mut(lo) : usize) = usize(0);`,
    `  (mut(hi) : usize) = (${name}.len() / usize(2));`,
    `  while(lo < hi, {`,
    `    (mid : usize) = ((lo + hi) / usize(2));`,
    `    if(cp < ${name}(mid * usize(2)), {`,
    `      hi = mid;`,
    `    }, {`,
    `      if(cp > ${name}((mid * usize(2)) + usize(1)), {`,
    `        lo = (mid + usize(1));`,
    `      }, {`,
    `        return(true);`,
    `      });`,
    `    });`,
    `  });`,
    `  false`,
    `});`,
    ``,
  ].join("\n");
}

const out = [];
out.push(`// markdown-yo — data for the linkify scanners: the top-level-domain list`);
out.push(`// linkify-it matches fuzzy hosts against, and the Unicode categories`);
out.push(`// (P, S, Z, Cc) its pattern pieces test code points against.`);
out.push(`// Auto-generated from linkify-it 6.1.0 (tlds_2ch + tlds_default) and`);
out.push(`// uc.micro 3.0.0 (categories P, S, Z, Cc) under crossnote's node_modules.`);
out.push(`//`);
out.push(`// DO NOT EDIT — regenerate with: node scripts/generate_tlds_data.mjs > src/data/tlds.yo`);
out.push(``);
// The TLD list, deduplicated and sorted by UTF-8 bytes (the order the
// binary search expects), packed into one string of NUL-separated names
// with an offsets table. Case-insensitive: fold ASCII and the Cyrillic pair
// of "рф" before comparing.
const packed = tlds.join("\u0000") + "\u0000";
const offsets = [0];
let acc = 0;
for (const t of tlds) {
  acc += Buffer.byteLength(t, "utf8") + 1;
  offsets.push(acc);
}
out.push(`// linkify-it's TLD list, deduplicated and sorted by UTF-8 bytes (the`);
out.push(`// order the binary search expects), packed as NUL-separated names:`);
out.push(`// entry i is TLDS_PACKED[TLDS_OFFSETS(i) .. TLDS_OFFSETS(i+1)-1).`);
out.push(`// Case-insensitive: fold ASCII and the Cyrillic pair of "рф" before`);
out.push(`// comparing.`);
out.push(`TLDS_PACKED :: ${JSON.stringify(packed)};`);
out.push(`TLDS_OFFSETS :: [`);
out.push(offsets.map((o) => `  i32(${o})`).join(",\n"));
out.push(`];`);
out.push(``);
// The merged P and S ranges back the "punctuation or symbol" test of
// crossnote's wrapped test (its punctuation-to-spaces transform).
const PS = (() => {
  const all = [...P, ...S].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [s, e] of all) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
})();

out.push(emitRanges(`UC_P_RANGES`, `uc_p`, `Unicode category P (punctuation), uc.micro 3.0.0.`, P));
out.push(emitRanges(`UC_PS_RANGES`, `uc_p_or_s`, `The ranges of uc.micro's P and S merged: the punctuation and symbols crossnote's wrapped test turns into spaces.`, PS));
out.push(emitRanges(`UC_Z_RANGES`, `uc_z`, `Unicode category Z (spaces), uc.micro 3.0.0.`, Z));
out.push(emitRanges(`UC_CC_RANGES`, `uc_cc`, `Unicode category Cc (controls), uc.micro 3.0.0.`, Cc));
out.push(`export(TLDS_PACKED, TLDS_OFFSETS, uc_p, uc_p_or_s, uc_z, uc_cc);`);

process.stdout.write(out.join("\n") + "\n");
