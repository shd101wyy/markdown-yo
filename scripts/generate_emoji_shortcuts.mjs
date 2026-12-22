#!/usr/bin/env node
// Generates src/data/emoji-shortcuts.yo from markdown-it-emoji's emoticon
// shortcuts (lib/data/shortcuts.js) resolved against the full emoji set
// (lib/data/full.json): each alias maps to the emoji characters of its name.
//
// Usage: node scripts/generate_emoji_shortcuts.mjs > src/data/emoji-shortcuts.yo

import { createRequire } from 'node:module';

const require = createRequire(
  '/Users/yiyiwang/Workspace/crossnote/node_modules/markdown-it-emoji/',
);
const shortcuts = require('./lib/data/shortcuts.js');
const full = require('./lib/data/full.json');

const aliases = [];
for (const [name, list] of Object.entries(shortcuts)) {
  for (const alias of list) {
    if (!(name in full)) continue;
    aliases.push([alias, Buffer.from(full[name], 'utf8')]);
  }
}

function toHex(byte) {
  return '0x' + byte.toString(16).padStart(2, '0');
}

function emitPushBytes(bytes, indent) {
  return Array.from(bytes)
    .map((b) => `${indent}_ := unsafe(buf.*.push(u8(${toHex(b)})));`)
    .join('\n');
}

function emitAliasCheck(alias, offset) {
  const checks = [];
  for (let i = offset; i < alias.length; i++) {
    checks.push(`(unsafe((alias_ptr.add(usize(${i}))).*) == u8(${toHex(alias.charCodeAt(i))}))`);
  }
  if (checks.length === 0) return 'true';
  // A single comparison carries only its own operand paren; a chain keeps
  // one wrapping paren, the shape `yo fmt` leaves alone
  return checks.length === 1 ? checks[0] : `(${checks.join(' && ')})`;
}

// One cond arm per alias: an input's length pins exactly one arm, so the
// order of the arms does not matter.
const byChar = {};
for (const [alias, bytes] of aliases) {
  const ch = alias.charCodeAt(0);
  if (!(ch in byChar)) byChar[ch] = [];
  byChar[ch].push([alias, bytes]);
}

const maxLen = Math.max(...aliases.map(([a]) => a.length));
const chars = Object.keys(byChar).map(Number).sort((a, b) => a - b);

let out = '';
out += '// markdown-yo — Emoticon shortcut lookup table\n';
out += `// Auto-generated from markdown-it-emoji's lib/data/shortcuts.js resolved\n`;
out += `// against full.json: ${aliases.length} aliases\n`;
out += '//\n';
out += '// DO NOT EDIT — regenerate with: node scripts/generate_emoji_shortcuts.mjs > src/data/emoji-shortcuts.yo\n';
out += 'pragma(Pragma.AllowUnsafe);\n';
out += '{ ArrayList } :: import("std/collections/array-list");\n';
out += '\n';
out += '// The longest emoticon alias\n';
out += `EMOJI_SHORTCUT_MAX_LEN :: i32(${maxLen});\n`;
out += '\n';
out += '// Whether [alias_ptr, alias_ptr + alias_len) is an emoticon alias; the\n';
out += '// matching alias emoji characters are appended to buf.\n';
out += 'lookup_emoji_shortcut :: (fn(alias_ptr : *u8, alias_len : i32, buf : *ArrayList(u8)) -> bool)({\n';
out += '  (ch0 : i32) = i32(unsafe((alias_ptr.add(usize(0))).*));\n';
out += '  cond(\n';
const arms = chars.map((ch) => {
  const aliasArms = byChar[ch].map(([alias, bytes]) => {
    // The condition keeps one wrapping paren at cond-arm depth, the shape
    // `yo fmt` leaves alone
    const check = `((alias_len == i32(${alias.length})) && ${emitAliasCheck(alias, 1)})`;
    return (
      `      ${check} => {\n` +
      emitPushBytes(bytes, '        ') +
      `\n        return(true);\n      }`
    );
  });
  return `    (ch0 == i32(${toHex(ch)})) => cond(\n${aliasArms.join(',\n')},\n      true => false\n    )`;
});
out += arms.join(',\n');
out += ',\n    true => false\n  )\n});\n';
out += '\nexport(lookup_emoji_shortcut, EMOJI_SHORTCUT_MAX_LEN);\n';

process.stdout.write(out);
