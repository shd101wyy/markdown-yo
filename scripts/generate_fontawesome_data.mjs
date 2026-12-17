#!/usr/bin/env node
// Generates src/data/fontawesome-data.yo from crossnote's Font Awesome name
// table (src/custom-markdown-it-features/fontawesome.ts): the `others` list
// becomes solid icons, the `brandes` list brand icons. Every name carries the
// `fa-` prefix, so the generated lookup switches on the byte after it.
//
// Usage: node scripts/generate_fontawesome_data.mjs > src/data/fontawesome-data.yo

import { readFileSync } from 'node:fs';

const SRC =
  '/Users/yiyiwang/Workspace/crossnote/src/custom-markdown-it-features/fontawesome.ts';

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

const others = grabArray('others');
const brandes = grabArray('brandes');

function toHex(byte) {
  return '0x' + byte.toString(16).padStart(2, '0');
}

// A nested if per byte: yo fmt has no boolean chains to re-parenthesize,
// so the emitted shape is exactly what `yo fmt` leaves alone.
function emitNameCheck(name, offset, indent) {
  let out = '';
  for (let i = offset; i < name.length; i++) {
    const at = indent + '  '.repeat(i - offset);
    out += `${at}if((name_ptr.add(usize(${i}))).* == u8(${toHex(name.charCodeAt(i))}), {\n`;
    if (i === name.length - 1) {
      out += `${at}  return(true);\n`;
    }
  }
  for (let i = name.length - 1; i >= offset; i--) {
    out += `${indent + '  '.repeat(i - offset)}});\n`;
  }
  return out;
}

// Group names by the byte after the shared `fa-` prefix, then by length
const FA_PREFIX_LEN = 3; // "fa-"
function groupBy(names) {
  const byChar = {};
  for (const name of names) {
    const ch = name.charCodeAt(FA_PREFIX_LEN);
    if (!(ch in byChar)) byChar[ch] = {};
    const len = name.length;
    if (!(len in byChar[ch])) byChar[ch][len] = [];
    byChar[ch][len].push(name);
  }
  const keys = Object.keys(byChar).map(Number).sort((a, b) => a - b);
  const arms = keys.map((ch) => {
    const lens = Object.keys(byChar[ch]).map(Number).sort((a, b) => a - b);
    const lenArms = lens.map((len) => {
      const names = byChar[ch][len];
      const body = names
        .map((n) => emitNameCheck(n, FA_PREFIX_LEN + 1, '        ').trimEnd())
        .join('\n');
      return (
        `      (name_len == i32(${len})) => {\n` +
        body +
        `\n        false\n      }`
      );
    });
    return (
      `    (ch3 == i32(${toHex(ch)})) => cond(\n` +
      lenArms.join(',\n') +
      `,\n      true => false\n    )`
    );
  });
  return (
    '  (ch3 : i32) = i32((name_ptr.add(usize(3))).*);\n' +
    '  cond(\n' +
    arms.join(',\n') +
    ',\n    true => false\n  )\n'
  );
}

const maxLen = Math.max(...[...others, ...brandes].map((n) => n.length));

let out = '';
out += '// markdown-yo — Font Awesome shortcode lookup tables\n';
out += `// Auto-generated from crossnote's src/custom-markdown-it-features/fontawesome.ts\n`;
out += `// ${others.length} solid names, ${brandes.length} brand names (all carry the fa- prefix)\n`;
out += '//\n';
out += '// DO NOT EDIT — regenerate with: node scripts/generate_fontawesome_data.mjs > src/data/fontawesome-data.yo\n';
out += 'pragma(Pragma.AllowUnsafe);\n';
out += '\n';
out += `// Whether name is a Font Awesome shortcode name (fa-...)\n`;
out += 'is_fontawesome :: (fn(name_ptr : *u8, name_len : i32) -> bool)({\n';
out += `  if(name_len < i32(5), {\n    return(false);\n  });\n`;
out += `  if(name_len > i32(${maxLen}), {\n    return(false);\n  });\n`;
out += '  if((name_ptr.add(usize(0))).* != u8(0x66), {\n    return(false);\n  }); // f\n';
out += '  if((name_ptr.add(usize(1))).* != u8(0x61), {\n    return(false);\n  }); // a\n';
out += '  if((name_ptr.add(usize(2))).* != u8(0x2d), {\n    return(false);\n  }); // -\n';
out += groupBy([...others, ...brandes]);
out += '});\n';
out += '\nexport(is_fontawesome, is_fontawesome_brand);\n';
out += '\n';
out += '// Whether name is a Font Awesome brand icon (fa-brands class)\n';
out += 'is_fontawesome_brand :: (fn(name_ptr : *u8, name_len : i32) -> bool)({\n';
out += `  if(name_len < i32(5), {\n    return(false);\n  });\n`;
out += `  if(name_len > i32(${maxLen}), {\n    return(false);\n  });\n`;
out += '  if((name_ptr.add(usize(0))).* != u8(0x66), {\n    return(false);\n  }); // f\n';
out += '  if((name_ptr.add(usize(1))).* != u8(0x61), {\n    return(false);\n  }); // a\n';
out += '  if((name_ptr.add(usize(2))).* != u8(0x2d), {\n    return(false);\n  }); // -\n';
out += groupBy(brandes);
out += '});\n';

process.stdout.write(out);
