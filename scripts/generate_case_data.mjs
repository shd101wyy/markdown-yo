#!/usr/bin/env node
// Generates src/data/case-data.yo, the Unicode data snakeCase needs
// (src/common/block-attributes.yo), from Node's own String.prototype.normalize.
// Usage: node scripts/generate_case_data.mjs > src/data/case-data.yo

// case-anything's magicSplit reads these as letters: ASCII letters and the
// Latin-1 letters À-ÖØ-ß / à-öø-ÿ.
const isRangeLetter = (c) =>
  (c >= 0xc0 && c <= 0xd6) ||
  (c >= 0xd8 && c <= 0xdf) ||
  (c >= 0xe0 && c <= 0xf6) ||
  (c >= 0xf8 && c <= 0xff);
const isLetter = (c) =>
  isRangeLetter(c) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
// What magicSplit matches at all: a letter, or a digit
const isSplitChar = (c) => isLetter(c) || (c >= 0x30 && c <= 0x39);
// What survives `.normalize('NFD').replace(/[^a-zA-ZØßø0-9]/g, '')`
const dropped = /[^a-zA-ZØßø0-9]/g;

const survivors = []; // [code point, the one character it leaves]
const pairs = []; // [letter, combining mark, the composed character]
const intoRanges = []; // [code point, the range letter NFC turns it into]

for (let cp = 0; cp <= 0x10ffff; cp++) {
  if (cp >= 0xd800 && cp <= 0xdfff) continue;
  const ch = String.fromCodePoint(cp);
  const nfd = ch.normalize('NFD');
  const nfc = ch.normalize('NFC');
  const kept = nfd.replace(dropped, '');
  if (cp > 0x7f && kept.length > 0 && nfd !== ch) {
    if (kept.length !== 1) throw new Error(`U+${cp.toString(16)} keeps ${kept.length} characters`);
    survivors.push([cp, kept.charCodeAt(0)]);
  }
  // A canonical decomposition pair: NFD ends with the mark of the pair, and
  // NFC of what precedes it is its first character (Hangul falls out too)
  if (nfd.length >= 2 && ch.normalize('NFC') === ch) {
    const base = nfd.slice(0, -1).normalize('NFC');
    if (base.length === 1 && isLetter(base.charCodeAt(0))) {
      pairs.push([base.charCodeAt(0), nfd.charCodeAt(nfd.length - 1), cp]);
    }
  }
  if (nfc.length === 1 && nfc.charCodeAt(0) !== cp && isSplitChar(nfc.charCodeAt(0)) && !isSplitChar(cp)) {
    intoRanges.push([cp, nfc.charCodeAt(0)]);
  }
}

// compose_pair binary-searches by letter, then mark
pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);

// `[a, b, …]` is how this file spells an array; `[a]` and `[]` are not ones
for (const values of [survivors, pairs, intoRanges]) {
  if (values.length < 2) throw new Error(`a table has ${values.length} rows`);
}

const hex = (c) => `0x${c.toString(16).toUpperCase()}`;
// A compile-time array, one element to a line as `yo fmt` lays it out
const list = (values, type) => `[\n  ${values.map((v) => `${type}(${hex(v)})`).join(',\n  ')}\n]`;

let out = '';
out += '// markdown-yo — Unicode data for snakeCase\n';
out += "// Auto-generated from Node's String.prototype.normalize";
out += ` (ICU ${process.versions.icu}, Unicode ${process.versions.unicode})\n`;
out += `// ${survivors.length} characters NFD leaves as one of [a-zA-ZØßø0-9],`;
out += ` ${pairs.length} compositions of a letter with a combining mark\n`;
out += '//\n';
out += '// DO NOT EDIT — regenerate with: node scripts/generate_case_data.mjs > src/data/case-data.yo\n';
out += '\n';
out += '// Sorted by code point; _NFD_SURVIVOR_TO runs in parallel\n';
out += `_NFD_SURVIVOR_CP :: ${list(survivors.map(([cp]) => cp), 'i32')};\n`;
out += `_NFD_SURVIVOR_TO :: ${list(survivors.map(([, to]) => to), 'i32')};\n`;
out += '// Sorted by letter, then by mark\n';
out += `_COMPOSE_LETTER :: ${list(pairs.map(([a]) => a), 'i32')};\n`;
out += `_COMPOSE_MARK :: ${list(pairs.map(([, b]) => b), 'i32')};\n`;
out += `_COMPOSE_TO :: ${list(pairs.map(([, , c]) => c), 'i32')};\n`;
out += '\n';
out += '// The character `cp` leaves in `[a-zA-ZØßø0-9]` after NFD: an ASCII letter,\n';
out += '// or one of Ø ß ø. -1 when it leaves none.\n';
out += 'nfd_survivor :: (fn(cp : i32) -> i32)({\n';
out += '  (mut(lo) : usize) = usize(0);\n';
out += '  (mut(hi) : usize) = _NFD_SURVIVOR_CP.len();\n';
out += '  while(lo < hi, {\n';
out += '    (mid : usize) = ((lo + hi) / usize(2));\n';
out += '    if(_NFD_SURVIVOR_CP(mid) < cp, {\n';
out += '      lo = (mid + usize(1));\n';
out += '    }, {\n';
out += '      hi = mid;\n';
out += '    });\n';
out += '  });\n';
out += '  cond(\n';
out += '    ((lo < _NFD_SURVIVOR_CP.len()) && (_NFD_SURVIVOR_CP(lo) == cp)) => _NFD_SURVIVOR_TO(lo),\n';
out += '    true => i32(-1)\n';
out += '  )\n';
out += '});\n';
out += '\n';
out += '// The character NFC makes of the letter `letter` and the mark `mark`, or\n';
out += '// -1 when the two do not compose. `letter` is one magicSplit reads; a\n';
out += '// character outside those is not in the result, composed or not.\n';
out += 'compose_pair :: (fn(letter : i32, mark : i32) -> i32)({\n';
out += '  (mut(lo) : usize) = usize(0);\n';
out += '  (mut(hi) : usize) = _COMPOSE_LETTER.len();\n';
out += '  while(lo < hi, {\n';
out += '    (mid : usize) = ((lo + hi) / usize(2));\n';
out += '    if((_COMPOSE_LETTER(mid) < letter) || ((_COMPOSE_LETTER(mid) == letter) && (_COMPOSE_MARK(mid) < mark)), {\n';
out += '      lo = (mid + usize(1));\n';
out += '    }, {\n';
out += '      hi = mid;\n';
out += '    });\n';
out += '  });\n';
out += '  cond(\n';
out += '    ((lo < _COMPOSE_LETTER.len()) && (_COMPOSE_LETTER(lo) == letter) && (_COMPOSE_MARK(lo) == mark)) => _COMPOSE_TO(lo),\n';
out += '    true => i32(-1)\n';
out += '  )\n';
out += '});\n';
out += '\n';
out += '// The character NFC reads where the source has `cp`, for each `cp` that\n';
out += '// magicSplit does not match but whose NFC form it does:\n';
for (const [a, b] of intoRanges) {
  out += `// U+${a.toString(16).toUpperCase()} -> ${String.fromCodePoint(b)}\n`;
}
out += 'nfc_letter :: (fn(cp : i32) -> i32)({\n';
out += '  cond(\n';
for (const [a, b] of intoRanges) {
  out += `    (cp == i32(${hex(a)})) => i32(${hex(b)}),\n`;
}
out += '    true => cp\n';
out += '  )\n';
out += '});\n';
out += '\n';
out += 'export(nfd_survivor, compose_pair, nfc_letter);\n';

process.stdout.write(out);
