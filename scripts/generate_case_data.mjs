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
const hex = (c) => `0x${c.toString(16).toUpperCase()}`;

// U+0334 has the lowest combining class there is (1) and U+0301 the class
// most marks have (230). NFD moves a mark in front of U+0334 when its class
// is above 1, and moves it behind U+0301 when its class is below 230; a
// character NFD moves neither way is a starter. Two marks have the same
// class when NFD keeps each of them in front of the other.
const DOTTED_CIRCLE = '\u25CC';
const keepsOrder = (a, b) => (DOTTED_CIRCLE + a + b).normalize('NFD') === DOTTED_CIRCLE + a + b;
const isNonStarter = (ch) => !keepsOrder(ch, '\u0334') || !keepsOrder('\u0301', ch);
const sameClass = (a, b) => keepsOrder(a, b) && keepsOrder(b, a);
const lowerClass = (a, b) => keepsOrder(a, b) && !keepsOrder(b, a);

const survivors = []; // [code point, the one character it leaves]
const pairs = []; // [letter, combining mark, the composed character]
const intoRanges = []; // [code point, the character of magicSplit NFC turns it into]
const letterDecomps = []; // [a letter of the ranges, its base, its mark]
const markDecomps = []; // [a mark, its first part, its second part or -1]
const classReps = []; // one mark per combining class, in class order
const rankOf = new Map(); // non-starter -> the place of its class among the classes
const decomposing = []; // the marks NFD takes apart

for (let cp = 0; cp <= 0x10ffff; cp++) {
  if (cp >= 0xd800 && cp <= 0xdfff) continue;
  const ch = String.fromCodePoint(cp);
  const nfd = ch.normalize('NFD');
  const nfc = ch.normalize('NFC');
  const kept = nfd.replace(dropped, '');
  if (cp > 0x7f && kept.length > 0 && nfd !== ch) {
    if (kept.length !== 1) throw new Error(`U+${hex(cp)} keeps ${kept.length} characters`);
    survivors.push([cp, kept.charCodeAt(0)]);
  }
  // A canonical decomposition pair: NFD ends with the mark of the pair, and
  // NFC of what precedes it is its first character (Hangul falls out too)
  if (nfd.length >= 2 && nfc === ch) {
    const base = nfd.slice(0, -1).normalize('NFC');
    if (base.length === 1 && isLetter(base.charCodeAt(0))) {
      pairs.push([base.charCodeAt(0), nfd.codePointAt(nfd.length - 1), cp]);
    }
  }
  if (nfc.length === 1 && nfc.codePointAt(0) !== cp && isSplitChar(nfc.codePointAt(0)) && !isSplitChar(cp)) {
    intoRanges.push([cp, nfc.codePointAt(0)]);
  }
  if (isRangeLetter(cp) && nfd !== ch) {
    if (nfd.length !== 2 || !isLetter(nfd.charCodeAt(0))) {
      throw new Error(`U+${hex(cp)} decomposes into something else than a letter and a mark`);
    }
    letterDecomps.push([cp, nfd.charCodeAt(0), nfd.charCodeAt(1)]);
  }
  if (nfd === ch && isNonStarter(ch)) {
    const rep = classReps.find((r) => sameClass(ch, r));
    if (rep === undefined) {
      classReps.push(ch);
      rankOf.set(cp, ch);
    } else {
      rankOf.set(cp, rep);
    }
  } else if (nfd !== ch) {
    decomposing.push([cp, [...nfd].map((c) => c.codePointAt(0))]);
  }
}

// compose_pair binary-searches by letter, then mark
pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);

// The combining classes in their order
classReps.sort((x, y) => (lowerClass(x, y) ? -1 : lowerClass(y, x) ? 1 : 0));
const ranks = new Map([...rankOf].map(([cp, rep]) => [cp, classReps.indexOf(rep)]));
for (const [cp, r] of ranks) {
  if (r < 0) throw new Error(`U+${hex(cp)} has no combining class`);
}

// A character whose parts are all marks is a mark itself
for (const [cp, parts] of decomposing) {
  if (!parts.every((p) => ranks.has(p))) continue;
  if (parts.length > 2) throw new Error(`U+${hex(cp)} decomposes into ${parts.length} marks`);
  markDecomps.push([cp, parts[0], parts.length === 2 ? parts[1] : -1]);
  ranks.set(cp, ranks.get(parts[0]));
}
markDecomps.sort((x, y) => x[0] - y[0]);
const nonStarters = [...ranks].sort((x, y) => x[0] - y[0]);

// `[a, b, …]` is how the file spells an array; `[a]` and `[]` are not ones
for (const values of [survivors, pairs, intoRanges, letterDecomps, markDecomps, nonStarters]) {
  if (values.length < 2) throw new Error(`a table has ${values.length} rows`);
}

// A compile-time array, one element to a line as `yo fmt` lays it out
const literal = (v) => (v < 0 ? `-${hex(-v)}` : hex(v));
const list = (values, type) => `[\n  ${values.map((v) => `${type}(${literal(v)})`).join(',\n  ')}\n]`;
// The body of a function that binary-searches `cp` in the sorted `table` and
// answers with what `found` makes of the place it finds
const search = (table, found) => {
  const lines = [
    '  (mut(lo) : usize) = usize(0);',
    `  (mut(hi) : usize) = ${table}.len();`,
    '  while(lo < hi, {',
    '    (mid : usize) = ((lo + hi) / usize(2));',
    `    if(${table}(mid) < cp, {`,
    '      lo = (mid + usize(1));',
    '    }, {',
    '      hi = mid;',
    '    });',
    '  });',
    '  cond(',
    `    ((lo < ${table}.len()) && (${table}(lo) == cp)) => ${found},`,
    '    true => i32(-1)',
    '  )',
  ];
  return lines.join('\n') + '\n';
};

let out = '';
out += '// markdown-yo — Unicode data for snakeCase\n';
out += "// Auto-generated from Node's String.prototype.normalize";
out += ` (ICU ${process.versions.icu}, Unicode ${process.versions.unicode})\n`;
out += `// ${survivors.length} characters NFD leaves as one of [a-zA-ZØßø0-9],`;
out += ` ${pairs.length} compositions of a letter with a combining mark,`;
out += ` ${nonStarters.length} non-starters in ${classReps.length} combining classes\n`;
out += '//\n';
out += '// DO NOT EDIT — regenerate with: node scripts/generate_case_data.mjs > src/data/case-data.yo\n';
out += '\n';
out += '// Sorted by code point; _NFD_SURVIVOR_TO runs in parallel\n';
out += `_NFD_SURVIVOR_CP :: ${list(survivors.map(([cp]) => cp), 'i32')};\n`;
out += `_NFD_SURVIVOR_TO :: ${list(survivors.map(([, to]) => to), 'i32')};\n`;
out += '// Sorted by letter, then by mark; the three run in parallel\n';
out += `_COMPOSE_LETTER :: ${list(pairs.map(([a]) => a), 'i32')};\n`;
out += `_COMPOSE_MARK :: ${list(pairs.map(([, b]) => b), 'i32')};\n`;
out += `_COMPOSE_TO :: ${list(pairs.map(([, , c]) => c), 'i32')};\n`;
out += '// Sorted by code point; the three run in parallel\n';
out += `_LETTER_DECOMP_CP :: ${list(letterDecomps.map(([cp]) => cp), 'i32')};\n`;
out += `_LETTER_DECOMP_BASE :: ${list(letterDecomps.map(([, b]) => b), 'i32')};\n`;
out += `_LETTER_DECOMP_MARK :: ${list(letterDecomps.map(([, , m]) => m), 'i32')};\n`;
out += '_MARK_DECOMP_CP :: ' + list(markDecomps.map(([cp]) => cp), 'i32') + ';\n';
out += '_MARK_DECOMP_FIRST :: ' + list(markDecomps.map(([, f]) => f), 'i32') + ';\n';
out += '_MARK_DECOMP_SECOND :: ' + list(markDecomps.map(([, , s]) => s), 'i32') + ';\n';
out += '_NON_STARTER_CP :: ' + list(nonStarters.map(([cp]) => cp), 'i32') + ';\n';
out += '_NON_STARTER_RANK :: ' + list(nonStarters.map(([, r]) => r), 'i32') + ';\n';
out += '\n';
out += '// The character `cp` leaves in `[a-zA-ZØßø0-9]` after NFD: an ASCII letter,\n';
out += '// or one of Ø ß ø. -1 when it leaves none.\n';
out += 'nfd_survivor :: (fn(cp : i32) -> i32)({\n';
out += search('_NFD_SURVIVOR_CP', '_NFD_SURVIVOR_TO(lo)');
out += '});\n';
out += '\n';
out += '// The character NFC makes of the letter `letter` and the mark `mark`, or\n';
out += '// -1 when the two do not compose. `letter` is one magicSplit reads; a\n';
out += '// character outside those is not in the result, composed or not.\n';
out += 'compose_pair :: (fn(letter : i32, mark : i32) -> i32)({\n';
out += [
  '  (mut(lo) : usize) = usize(0);',
  '  (mut(hi) : usize) = _COMPOSE_LETTER.len();',
  '  while(lo < hi, {',
  '    (mid : usize) = ((lo + hi) / usize(2));',
  '    if((_COMPOSE_LETTER(mid) < letter) || ((_COMPOSE_LETTER(mid) == letter) && (_COMPOSE_MARK(mid) < mark)), {',
  '      lo = (mid + usize(1));',
  '    }, {',
  '      hi = mid;',
  '    });',
  '  });',
  '  cond(',
  '    ((lo < _COMPOSE_LETTER.len()) && (_COMPOSE_LETTER(lo) == letter) && (_COMPOSE_MARK(lo) == mark)) => _COMPOSE_TO(lo),',
  '    true => i32(-1)',
  '  )',
].join('\n') + '\n';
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
out += '// Where the decomposition of the letter `cp` is recorded (`letter_base`,\n';
out += '// `letter_mark`), or -1 when `cp` is a letter NFD leaves alone:\n';
out += `// ${[...new Set(letterDecomps.map(([cp]) => String.fromCodePoint(cp)))].join(' ')}\n`;
out += 'letter_decomposition :: (fn(cp : i32) -> i32)({\n';
out += search('_LETTER_DECOMP_CP', 'i32(lo)');
out += '});\n';
out += '\n';
out += 'letter_base :: (fn(d : usize) -> i32)(_LETTER_DECOMP_BASE(d));\n';
out += 'letter_mark :: (fn(d : usize) -> i32)(_LETTER_DECOMP_MARK(d));\n';
out += '\n';
out += '// Where the NFD of the mark `cp` is recorded (`mark_first`, `mark_second`:\n';
out += '// -1 when it has one part), or -1 when NFD leaves the mark alone:\n';
out += `// ${markDecomps.map(([cp]) => `U+${cp.toString(16).toUpperCase()}`).join(' ')}\n`;
out += 'mark_decomposition :: (fn(cp : i32) -> i32)({\n';
out += search('_MARK_DECOMP_CP', 'i32(lo)');
out += '});\n';
out += '\n';
out += 'mark_first :: (fn(d : usize) -> i32)(_MARK_DECOMP_FIRST(d));\n';
out += 'mark_second :: (fn(d : usize) -> i32)(_MARK_DECOMP_SECOND(d));\n';
out += '\n';
out += `// The place of the combining class of \`cp\` among the ${classReps.length} classes,\n`;
out += '// the lowest first, for a character NFD moves (\`mark_decomposition\` tells\n';
out += '// the ones that decompose); -1 for a starter.\n';
out += 'combining_rank :: (fn(cp : i32) -> i32)({\n';
out += search('_NON_STARTER_CP', '_NON_STARTER_RANK(lo)');
out += '});\n';
out += '\n';
out += 'export(\n';
out += '  nfd_survivor,\n';
out += '  compose_pair,\n';
out += '  nfc_letter,\n';
out += '  letter_decomposition,\n';
out += '  letter_base,\n';
out += '  letter_mark,\n';
out += '  mark_decomposition,\n';
out += '  mark_first,\n';
out += '  mark_second,\n';
out += '  combining_rank\n';
out += ');\n';

process.stdout.write(out);
