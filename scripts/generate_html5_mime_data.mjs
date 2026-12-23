// Generates src/data/html5-embed-mime-data.yo: the extension -> mime type
// table of mimoza 1.0.0 (markdown-it-html5-embed's mime lookup), restricted
// to the types the plugin embeds — audio/* and video/*.
//
// mimoza's builtin instance registers every mime-db entry that carries
// extensions; a later db entry overwrites an earlier one for the same
// extension. This generator replays that registration in db order, keeps
// the extensions whose final type is audio/* or video/*, and emits a lookup
// function shaped like src/data/emoji-data.yo's.
//
// Usage: node scripts/generate_html5_mime_data.mjs > src/data/html5-embed-mime-data.yo
//   MIME_DB=/path/to/db.json to read another mime-db (default: crossnote's,
//   the db crossnote's mimoza@1.0.0 resolves to).

import fs from 'node:fs';

const DEFAULT_DB = '/Users/yiyiwang/Workspace/crossnote/node_modules/.pnpm/mime-db@1.54.0/node_modules/mime-db/db.json';
const dbPath = process.env.MIME_DB || DEFAULT_DB;
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));

// mimoza's normalize: '.mp4' style key from a path (or extension)
function normalize(path) {
  if (/[\\/][^\\/.]+$/.test(path)) { return ''; }
  return '.' + path.replace(/.*[\.\/\\]/, '').toLowerCase();
}

// Replay mimoza's registration: extension -> mime type, last write wins
const types = Object.create(null);
for (const mime of Object.keys(db)) {
  const val = db[mime];
  if (val.extensions) {
    for (const ext of val.extensions) {
      types[normalize(ext)] = mime;
    }
  }
}

const entries = Object.entries(types)
  .filter(([ext, mime]) => /^audio\//.test(mime) || /^video\//.test(mime))
  .map(([ext, mime]) => [ext.slice(1), mime]) // drop the leading '.'
  .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

for (const [ext] of entries) {
  if (!/^[a-z0-9+.\-!]*$/.test(ext)) {
    throw new Error(`unexpected characters in extension ${JSON.stringify(ext)}`);
  }
}

function isLetter(c) {
  return c >= 'a' && c <= 'z';
}

// A case-insensitive comparison of byte `i` of the input against `c`
function byteCheck(ext, i, c) {
  const at = `unsafe((ext_ptr.add(usize(${i}))).*)`;
  if (isLetter(c)) {
    const lower = c.charCodeAt(0);
    const upper = lower - 0x20;
    return `(${at} == u8(0x${lower.toString(16)})) || (${at} == u8(0x${upper.toString(16)}))`;
  }
  return `${at} == u8(0x${c.charCodeAt(0).toString(16)})`;
}

function fullCompare(ext) {
  const checks = [];
  for (let i = 1; i < ext.length; i++) {
    checks.push(byteCheck(ext, i, ext[i]));
  }
  if (checks.length === 0) return 'true';
  if (checks.length === 1) return checks[0];
  // yo fmt keeps one paren layer per check when checks combine
  return checks.map((c) => `(${c})`).join('\n        && ');
}

function emitMime(mime) {
  return [...Buffer.from(mime, 'utf8')]
    .map((b) => `          _ := unsafe(mime_buf.*.push(u8(0x${b.toString(16)})));`)
    .join('\n');
}

function mediaType(mime) {
  return mime.startsWith('audio/') ? 1 : 2;
}

// Group by first character, then by length
const byFirstChar = {};
for (const [ext, mime] of entries) {
  const ch = ext[0];
  if (!(ch in byFirstChar)) byFirstChar[ch] = {};
  const len = ext.length;
  if (!(len in byFirstChar[ch])) byFirstChar[ch][len] = [];
  byFirstChar[ch][len].push([ext, mime]);
}

const firstCharCond = (ch) => {
  const lower = ch.charCodeAt(0);
  if (isLetter(ch)) {
    return `((b0 == i32(0x${lower.toString(16)})) || (b0 == i32(0x${(lower - 0x20).toString(16)})))`;
  }
  return `(b0 == i32(0x${lower.toString(16)}))`;
};

let out = '';
out += '// markdown-yo — the mime table of markdown-it-html5-embed\n';
out += '// Auto-generated from mime-db 1.54.0 (crossnote\'s mimoza@1.0.0 dependency)\n';
out += `// ${entries.length} audio/* and video/* extensions\n`;
out += '//\n';
out += '// mimoza registers every mime-db entry that carries extensions, a later\n';
out += '// db entry overwriting an earlier one for the same extension; only the\n';
out += '// extensions whose final type the plugin embeds (audio/*, video/*) are\n';
out += '// kept.\n';
out += '//\n';
out += '// DO NOT EDIT — regenerate with: node scripts/generate_html5_mime_data.mjs > src/data/html5-embed-mime-data.yo\n';
out += 'pragma(Pragma.AllowUnsafe);\n';
out += '{ ArrayList } :: import("std/collections/array-list");\n';
out += '\n';
out += '// The mime type of a file extension (as written in the address — the\n';
out += '// comparison folds case, mimoza lowercases first). Appends the mime\n';
out += '// type\'s bytes and returns 1 for audio/* and 2 for video/*, or 0 when\n';
out += '// the extension is not one the plugin embeds.\n';
out += 'lookup_media_mime :: (fn(ext_ptr : *u8, ext_len : i32, mime_buf : *ArrayList(u8)) -> i32)({\n';
out += '  if(ext_len < i32(1), {\n';
out += '    return(i32(0));\n';
out += '  });\n';
out += '  (b0 : i32) = i32(unsafe((ext_ptr.add(usize(0))).*));\n';
out += '  cond(\n';

const charKeys = Object.keys(byFirstChar);
charKeys.forEach((ch, ci) => {
  const group = byFirstChar[ch];
  const lenKeys = Object.keys(group).map(Number).sort((a, b) => a - b);
  let inner = '';
  inner += 'cond(\n';
  lenKeys.forEach((len, li) => {
    inner += `      (ext_len == i32(${len})) => {\n`;
    for (const [ext, mime] of group[len]) {
      inner += `        // ${ext} -> ${mime}\n`;
      inner += `        if(${fullCompare(ext)}, {\n`;
      inner += emitMime(mime) + '\n';
      inner += `          return(i32(${mediaType(mime)}));\n`;
      inner += '        });\n';
    }
    inner += '        i32(0)\n';
    inner += '      },\n';
  });
  inner += '      true => i32(0)\n';
  inner += '    )';
  out += `    ${firstCharCond(ch)} => ${inner},\n`;
});

out += '    true => i32(0)\n';
out += '  )\n';
out += '});\n';
out += '\n';
out += 'export(lookup_media_mime);\n';

process.stdout.write(out);
