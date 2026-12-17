#!/usr/bin/env node
// Generates src/data/math-data.yo, the Unicode classes crossnote's math
// currency heuristics read (src/custom-markdown-it-features/math.ts):
// ENDS_WITH_WORD_CHAR (`\p{L}\p{M}\p{N}`) and SPACELESS_SCRIPT (the eight
// scripts a formula is glued to words in). The classes come from Node's own
// `\p{...}` regexes, read one code point at a time.
// Usage: node scripts/generate_math_data.mjs > src/data/math-data.yo

const wordRe = /[\p{L}\p{M}\p{N}]/u;
const spacelessRe =
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;

// Sorted [start, end] closed ranges of the code points a class matches
function rangesOf(re) {
  const ranges = [];
  let start = -1;
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue; // surrogates never match
    if (re.test(String.fromCodePoint(cp))) {
      if (start < 0) start = cp;
    } else if (start >= 0) {
      ranges.push([start, cp - 1]);
      start = -1;
    }
  }
  if (start >= 0) ranges.push([start, 0x10ffff]);
  return ranges;
}

const word = rangesOf(wordRe);
const spaceless = rangesOf(spacelessRe);
for (const [name, ranges] of [
  ["word", word],
  ["spaceless", spaceless],
]) {
  if (ranges.length < 2) throw new Error(`the ${name} table has ${ranges.length} rows`);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i][0] <= ranges[i - 1][1]) throw new Error(`the ${name} ranges overlap`);
  }
}

const hex = (c) => `0x${c.toString(16).toUpperCase()}`;
// A compile-time array, one element to a line as `yo fmt` lays it out
const list = (values) => `[\n  ${values.map((v) => `i32(${hex(v)})`).join(',\n  ')}\n]`;
const emitTable = (name, ranges) => {
  const starts = ranges.map(([s]) => s);
  const ends = ranges.map(([, e]) => e);
  return `// Sorted by start; ${name}_END runs in parallel\n${name}_START :: ${list(starts)};\n${name}_END :: ${list(ends)};\n`;
};

let out = '';
out += '// markdown-yo — Unicode classes for the math currency heuristics\n';
out += "// Auto-generated from Node's own \\p{...} regexes";
out += ` (ICU ${process.versions.icu}, Unicode ${process.versions.unicode})\n`;
out += `// ${word.length} word code point ranges (\\p{L} \\p{M} \\p{N}),`;
out += ` ${spaceless.length} spaceless-script ranges\n`;
out += '// (Han Hiragana Katakana Hangul Thai Lao Khmer Myanmar)\n';
out += '//\n';
out += '// DO NOT EDIT — regenerate with: node scripts/generate_math_data.mjs > src/data/math-data.yo\n';
out += '\n';
out += emitTable('_WORD', word);
out += '\n';
out += emitTable('_SPACELESS', spaceless);
out += '\n';
out += '// The binary search shared by the two classes: `starts` sorted ascending,\n';
out += '// `ends` its closed range ends. `cp` is in the class when it falls in the\n';
out += '// range of the last start at or below it.\n';
const lookup = (starts, ends) => `{
  (mut(lo) : usize) = usize(0);
  (mut(hi) : usize) = ${starts}.len();
  while(lo < hi, {
    (mid : usize) = ((lo + hi) / usize(2));
    if(${starts}(mid) <= cp, {
      lo = (mid + usize(1));
    }, {
      hi = mid;
    });
  });
  cond(
    ((lo > usize(0)) && (cp <= ${ends}((lo - usize(1))))) => true,
    true => false
  )
}`;
out += `math_word_char :: (fn(cp : i32) -> bool)(${lookup('_WORD_START', '_WORD_END')});\n`;
out += '\n';
out += `math_spaceless_script :: (fn(cp : i32) -> bool)(${lookup('_SPACELESS_START', '_SPACELESS_END')});\n`;
out += '\n';
out += 'export(math_word_char, math_spaceless_script);\n';

process.stdout.write(out);
