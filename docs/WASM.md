# markdown-yo — WebAssembly API

A high-performance Markdown-to-HTML converter compiled to WebAssembly.

## Installation

```bash
npm install @shd101wyy/markdown-yo
```

## Quick Start

```js
import { createRenderer } from "@shd101wyy/markdown-yo";

const md = await createRenderer();
const html = md.render("# Hello\n\n**World**");
console.log(html);
// <h1>Hello</h1>
// <p><strong>World</strong></p>
```

## API

### `createRenderer(wasmOptions?): Promise<MarkdownRenderer>`

Creates a new renderer instance by loading the WebAssembly module.
Call this once and reuse the returned renderer for all conversions.

**Parameters:**

| Name | Type | Description |
|------|------|-------------|
| `wasmOptions` | `WasmOptions` | Optional. Configuration for the Emscripten module loader. |

**`WasmOptions`:**

| Property | Type | Description |
|----------|------|-------------|
| `locateFile` | `(path: string, prefix: string) => string` | Custom resolver for the `.wasm` file location |

**Returns:** `Promise<MarkdownRenderer>`

---

### `MarkdownRenderer.render(markdown, options?): string`

Render a Markdown string to HTML.

**Parameters:**

| Name | Type | Description |
|------|------|-------------|
| `markdown` | `string` | The Markdown source text |
| `options` | `RenderOptions` | Optional. Rendering options |

**`RenderOptions`:**

Every option is optional. The extensions in the table are off by default; tables and strikethrough are on, as in GitHub-flavored Markdown, unless `commonmark` is set.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `commonmark` | `boolean` | `false` | Use CommonMark-compliant parsing |
| `html` | `boolean` | `false` | Allow raw HTML tags in output |
| `typographer` | `boolean` | `false` | Enable typographic replacements (`"` → `“`, `--` → `—`, etc.) |
| `breaks` | `boolean` | `false` | Turn a newline inside a paragraph into `<br>` |
| `xhtmlOut` | `boolean` | `false` | Self-close tags: `<br />` instead of `<br>` |
| `linkify` | `boolean` | `false` | Turn bare addresses into links |
| `langPrefix` | `string` | `"language-"` | CSS class prefix of fenced code blocks |
| `subscript` | `boolean` | `false` | Enable `~subscript~` syntax → `<sub>` |
| `superscript` | `boolean` | `false` | Enable `^superscript^` syntax → `<sup>` |
| `mark` | `boolean` | `false` | Enable `==highlight==` syntax → `<mark>` |
| `math` | `boolean` | `false` | Enable `$inline$` and `$$block$$` math syntax |
| `mathInlineDelimiters` | `string[][]` | `[["$", "$"]]` | Inline math pairs; they replace the default |
| `mathBlockDelimiters` | `string[][]` | `[["$$", "$$"]]` | Block math pairs; they replace the default |
| `emoji` | `boolean` | `false` | Enable `:smile:` shortcodes and Font Awesome `:fa-camera:` |
| `wikilink` | `boolean` | `false` | Enable `[[page]]` and `[[page\|text]]` |
| `wikilinkGithubStyle` | `boolean` | `false` | Read `[[text \| link]]` as GitHub does: text first |
| `critic` | `boolean` | `false` | Enable critic markup (`{++add++}`, `{--del--}`, etc.) |
| `tag` | `boolean` | `false` | Enable inline `#tags` |
| `attributes` | `boolean` | `false` | Enable `{#id .class key=value}` after headings, links and images |
| `colonFence` | `boolean` | `false` | Enable `:::` fences: diagram code blocks and divs |
| `html5Embed` | `boolean` | `false` | Enable audio and video embeds |
| `html5EmbedUseImageSyntax` | `boolean` | `true` | Embed through the image syntax |
| `html5EmbedUseLinkSyntax` | `boolean` | `false` | Embed through the link syntax |
| `html5EmbedAllowHttp` | `boolean` | `false` | Embed `http:`, `https:` and `//` addresses |
| `html5EmbedAudioAttributes` | `string` | `controls preload="metadata"` | Attributes of the `<audio>` element |
| `html5EmbedVideoAttributes` | `string` | `controls preload="metadata"` | Attributes of the `<video>` element |
| `embedding` | `boolean` | `false` | Enable `![@embedding](…){embedding=…}` |
| `abbr` | `boolean` | `false` | Enable abbreviations (`*[abbr]: expansion`) |
| `deflist` | `boolean` | `false` | Enable definition lists (`Term` + `: Definition`) |
| `admonition` | `boolean` | `false` | Enable admonition blocks (`!!! type`, `??? type`, `???+ type`) |
| `callout` | `boolean` | `false` | Enable callout blocks (`> [!type] title`) |
| `footnote` | `boolean` | `false` | Enable footnotes (`[^id]` references and `^[inline]`) |
| `codeBlockRole` | `boolean` | `false` | Render fenced code as `<pre data-role="codeBlock" …>`, the shape crossnote's enhancers read |
| `sourceMap` | `boolean` | `false` | Emit `data-source-line` attributes on block elements |
| `svgDataUri` | `boolean` | `false` | Allow `data:image/svg+xml` addresses in links and images |
| `fullFeatures` | `boolean` | `false` | Turn on every extension: `subscript` through `footnote`, and `attributes`, `colonFence`, `tag`, `html5Embed` and `embedding` |

**Returns:** `string` — the rendered HTML

`fullFeatures` does not touch `html`, `typographer`, `breaks`, `linkify`, `xhtmlOut`, `codeBlockRole`, `sourceMap`, `svgDataUri` or `wikilinkGithubStyle`: set those yourself. Tables and strikethrough are on unless `commonmark` is set; `fullFeatures` does not force them back on, as the CLI's `--full-features` does.

To render the way [crossnote](https://github.com/shd101wyy/crossnote) does, see [crossnote parity](../README.md#crossnote-parity) in the README; the options there are the same names with a capital first letter (`--code-block-role` is `codeBlockRole`).

---

### `MarkdownRenderer.destroy(): void`

Release WASM module resources. The renderer should not be used after calling this.

## Examples

### Node.js

```js
const { createRenderer } = require("@shd101wyy/markdown-yo");

async function main() {
  const md = await createRenderer();

  // Basic rendering
  console.log(md.render("# Title\n\nA paragraph with **bold** text."));

  // With CommonMark mode
  console.log(md.render(source, { commonmark: true }));

  // Allow HTML passthrough
  console.log(md.render("<div>raw html</div>", { html: true }));

  md.destroy();
}

main();
```

### Browser (bundler)

```js
import { createRenderer } from "@shd101wyy/markdown-yo";

const md = await createRenderer();
document.getElementById("preview").innerHTML = md.render(markdownSource);
```

### Browser (script tag)

```html
<script src="https://unpkg.com/@shd101wyy/markdown-yo/markdown-yo-wasm-api.js"></script>
<script src="https://unpkg.com/@shd101wyy/markdown-yo/index.js"></script>
<script>
  markdownYo.createRenderer().then((md) => {
    const html = md.render("# Hello from **markdown-yo**!");
    document.body.innerHTML = html;
  });
</script>
```

### Custom WASM file location

If you host the `.wasm` file separately (e.g., on a CDN), use `locateFile`:

```js
const md = await createRenderer({
  locateFile: (path) => `https://cdn.example.com/wasm/${path}`,
});
```

### TypeScript

```ts
import { createRenderer, type RenderOptions } from "@shd101wyy/markdown-yo";

const md = await createRenderer();

const opts: RenderOptions = { commonmark: true, html: true };
const html: string = md.render("# Hello", opts);
```

## Supported Markdown Features

- **CommonMark** — 815/826 spec tests pass (98.7%)
- **GFM Tables** — pipe tables with alignment
- **Strikethrough** — `~~text~~`
- **Fenced code blocks** — with language info strings
- **HTML passthrough** — when `html: true` is set
- **Typographic replacements** — when `typographer: true` is set
- **`breaks`** — a newline inside a paragraph becomes `<br>` (when `breaks: true`)
- **Linkify** — bare addresses become links (when `linkify: true`)
- **Inline extensions** — subscript, superscript, mark, math, emoji, wikilinks, critic markup and tags (each behind its option)
- **Block extensions** — abbreviations, definition lists, admonitions, callouts, footnotes, attributes, `:::` fences and HTML5 embeds (each behind its option)
- **crossnote parity** — every extension crossnote gives its markdown-it; the README's [crossnote parity](../README.md#crossnote-parity) section lists the options

## Live Demo

Try it in the browser: **https://shd101wyy.github.io/markdown-yo/**

## Building from Source

Requires the [Yo compiler](https://github.com/shd101wyy/Yo) and [Emscripten](https://emscripten.org/).

```bash
# Install Yo compiler
curl -sSL https://shd101wyy.github.io/Yo/install.sh | sh

# Build the WASM API target
yo build wasm_api

# Output files:
#   yo-out/wasm32-unknown-emscripten/bin/markdown-yo-wasm-api.js
#   yo-out/wasm32-unknown-emscripten/bin/markdown-yo-wasm-api.wasm
```

## License

MIT, and MPL-2.0 for one file of the source: [`src/inline/html5-embed.yo`](https://github.com/shd101wyy/markdown-yo/blob/master/src/inline/html5-embed.yo), a version in Yo of
[markdown-it-html5-embed](https://github.com/cmrd-senya/markdown-it-html5-embed). `THIRD-PARTY-NOTICES.txt` in this package holds the notices and the MPL's text.
