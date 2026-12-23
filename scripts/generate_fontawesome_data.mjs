#!/usr/bin/env node
// Generates src/data/fontawesome-data.yo from crossnote's Font Awesome name
// table (src/custom-markdown-it-features/fontawesome.ts): the `others` list
// becomes solid icons, the `brandes` list brand icons.
//
// Every name carries the `fa-` prefix, which the lookup checks once; the table
// stores what follows it. The names, deduplicated and sorted by bytes (the
// solid ones first), are the NUL-separated entries of one string, and an
// offsets array gives each one's place: a binary search finds a name. The
// form src/data/tlds.yo has; as a decision tree in code the same names took
// 250 KB of the WASM module.
//
// Usage: node scripts/generate_fontawesome_data.mjs > src/data/fontawesome-data.yo
//   CROSSNOTE=<dir> names the crossnote checkout to read.

import { readFileSync } from 'node:fs';
import path from 'node:path';

const CROSSNOTE = process.env.CROSSNOTE || '/Users/yiyiwang/Workspace/crossnote';
const SRC = path.join(CROSSNOTE, 'src/custom-markdown-it-features/fontawesome.ts');

// The file has an empty `const others = [];`/`const brandes = [];` pair inside
// a leading comment, then the real array literals later — take the last ones.
function grabArray(name) {
  const start = readFileSync(SRC, 'utf8');
  const decl = start.lastIndexOf(`const ${name} = [`);
  const open = start.indexOf('[', decl);
  let depth = 0;
  let i = open;
  for (; i < start.length; i++) {
    if (start[i] === '[') depth++;
    else if (start[i] === ']') {
      depth--;
      if (depth === 0) break;
    }
  }
  return Array.from(start.slice(open + 1, i).matchAll(/'([^']+)'/g)).map((m) => m[1]);
}

// The lookups, in the shape `yo fmt` leaves alone.
const LOOKUP = `
// \`fa-\`, then at least one byte
_fa_prefix :: (fn(name_ptr : *u8, name_len : i32) -> bool)({
  if(name_len <= FA_PREFIX_LEN, {
    return(false);
  });
  if(unsafe((name_ptr.add(usize(0))).*) != u8(0x66), {
    return(false);
  });
  if(unsafe((name_ptr.add(usize(1))).*) != u8(0x61), {
    return(false);
  });
  unsafe((name_ptr.add(usize(2))).*) == u8(0x2D)
});

// Compare name[0..name_len) with entry \`entry\`, byte by byte: -1 when the
// name sorts first, 0 when they are equal, 1 when it sorts after.
_fa_cmp :: (fn(name_ptr : *u8, name_len : i32, entry : i32) -> i32)({
  (pk : *u8) = (*u8)(FA_NAMES);
  (start : i32) = FA_OFFSETS(usize(entry));
  (entry_len : i32) = (FA_OFFSETS(usize(entry + i32(1))) - start - i32(1));
  (n : i32) = cond((name_len < entry_len) => name_len, true => entry_len);
  (mut(i) : i32) = i32(0);
  while(i < n, {
    (a : u8) = unsafe((name_ptr.add(usize(i))).*);
    (b : u8) = unsafe((pk.add(usize(start + i))).*);
    if(a != b, {
      return(cond((a < b) => (i32(0) - i32(1)), true => i32(1)));
    });
    i = (i + i32(1));
  });
  cond(
    (name_len == entry_len) => i32(0),
    (name_len < entry_len) => (i32(0) - i32(1)),
    true => i32(1)
  )
});

// Whether name is one of the entries [lo, hi): a binary search over the
// sorted table.
_fa_find :: (fn(name_ptr : *u8, name_len : i32, lo : i32, hi : i32) -> bool)({
  (mut(a) : i32) = lo;
  (mut(b) : i32) = hi;
  while(a < b, {
    (mid : i32) = ((a + b) / i32(2));
    (cmp : i32) = unsafe(_fa_cmp(name_ptr, name_len, mid));
    if(cmp == i32(0), {
      return(true);
    });
    if(cmp < i32(0), {
      b = mid;
    }, {
      a = (mid + i32(1));
    });
  });
  false
});

// Whether name is a Font Awesome shortcode name (fa-...): a solid or a
// brand icon
is_fontawesome :: (fn(name_ptr : *u8, name_len : i32) -> bool)({
  if(!unsafe(_fa_prefix(name_ptr, name_len)), {
    return(false);
  });
  (rest : *u8) = unsafe(name_ptr.add(usize(FA_PREFIX_LEN)));
  (rest_len : i32) = (name_len - FA_PREFIX_LEN);
  if(unsafe(_fa_find(rest, rest_len, i32(0), FA_BRAND_FIRST)), {
    return(true);
  });
  unsafe(_fa_find(rest, rest_len, FA_BRAND_FIRST, FA_COUNT))
});

// Whether name is a Font Awesome brand icon (fa-brands class)
is_fontawesome_brand :: (fn(name_ptr : *u8, name_len : i32) -> bool)({
  if(!unsafe(_fa_prefix(name_ptr, name_len)), {
    return(false);
  });
  unsafe(
    _fa_find(
      name_ptr.add(usize(FA_PREFIX_LEN)),
      name_len - FA_PREFIX_LEN,
      FA_BRAND_FIRST,
      FA_COUNT
    )
  )
});
`;

const FA_PREFIX = 'fa-';

// The solid list names an icon once per category it appears under; a table
// needs each name once. Sorted by UTF-8 bytes, the order the search expects.
function tableOf(names) {
  const unique = [...new Set(names)];
  for (const name of unique) {
    if (!name.startsWith(FA_PREFIX) || !/^[a-z0-9-]+$/.test(name)) {
      throw new Error(`unexpected Font Awesome name: ${name}`);
    }
  }
  unique.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return unique.map((name) => name.slice(FA_PREFIX.length));
}

const solid = tableOf(grabArray('others'));
const brand = tableOf(grabArray('brandes'));
const entries = [...solid, ...brand];

// Entry i is FA_NAMES[FA_OFFSETS(i) .. FA_OFFSETS(i+1)-1): one more offset
// than entries, the last one the packed string's length.
let packed = '';
const offsets = [];
for (const entry of entries) {
  offsets.push(packed.length);
  packed += entry + '\0';
}
offsets.push(packed.length);

// A NUL separator is written `\u0000`; nothing else in the table needs an escape.
function yoString(text) {
  return '"' + text.replace(/\0/g, '\\u0000') + '"';
}

let out = '';
out += '// markdown-yo — Font Awesome shortcode lookup tables\n';
out += `// Auto-generated from crossnote's src/custom-markdown-it-features/fontawesome.ts\n`;
out += `// ${solid.length} solid names, ${brand.length} brand names\n`;
out += '//\n';
out += '// DO NOT EDIT — regenerate with: node scripts/generate_fontawesome_data.mjs > src/data/fontawesome-data.yo\n';
out += 'pragma(Pragma.AllowUnsafe);\n';
out += '\n';
out += '// The part of each name after `fa-`, the solid names then the brand names,\n';
out += '// each table sorted by bytes: entry i is FA_NAMES[FA_OFFSETS(i) ..\n';
out += '// FA_OFFSETS(i+1)-1). Entries [0, FA_BRAND_FIRST) are the solid names.\n';
out += `FA_NAMES :: ${yoString(packed)};\n`;
out += 'FA_OFFSETS :: [\n';
out += offsets.map((o) => `  i32(${o})`).join(',\n');
out += '\n];\n';
out += `FA_BRAND_FIRST :: i32(${solid.length});\n`;
out += `FA_COUNT :: i32(${entries.length});\n`;
out += `FA_PREFIX_LEN :: i32(${FA_PREFIX.length});\n`;
out += LOOKUP;
out += '\nexport(is_fontawesome, is_fontawesome_brand);\n';

process.stdout.write(out);
