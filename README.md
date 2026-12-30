# markdown-yo

A high-performance markdown-to-HTML converter written in [Yo](https://github.com/shd101wyy/Yo).

> **Renamed:** this package was `markdown_yo` until v0.0.22 (2026-10-30). The release archives and the binary are now `markdown-yo`, and the npm package is `@shd101wyy/markdown-yo` (npm refuses `markdown-yo` as too similar to the old name); the old npm package `markdown_yo` is deprecated.

Inspired by [markdown-it](https://github.com/markdown-it/markdown-it) (parsing rules & test fixtures), [md4c](https://github.com/mity/md4c) (performance-focused C design), and [markdown-wasm](https://github.com/rsms/markdown-wasm) (WASM compilation target).

> **See also:** [markdown_it_yo](https://github.com/shd101wyy/markdown_it_yo) — a separate 1:1 direct port of markdown-it to Yo. markdown-yo is a **custom implementation** optimized for speed, while markdown_it_yo faithfully mirrors the original JS architecture for easier maintenance.

## Architecture

markdown-yo uses a **hybrid SAX + token** architecture:

- **Block parser** — SAX-style (streaming). Block rules (paragraph, heading, list, blockquote, code block, table, etc.) call renderer methods **directly** during parsing — no intermediate block token objects are allocated. For example, the heading rule calls `renderer.open_heading(level)` and `renderer.close_heading(level)` inline.

- **Inline parser** — Token accumulation. Inline rules (emphasis, links, code spans, etc.) push lightweight `InlineToken` value-type structs (~40 bytes each) into a reusable buffer. A post-processing pass resolves delimiter pairs (emphasis, strikethrough), then walks the token buffer calling renderer methods.

- **Renderer** — Pure callback receiver. The `HtmlRenderer` exposes SAX-style methods (`open_paragraph()`, `text()`, `open_link()`, etc.) that write directly to a pre-allocated output buffer (~1.5× input size).

Key design choices for performance:

- **Zero-copy** — all content references are `str` slices into the source buffer
- **Value-type tokens** — `InlineToken` is a plain struct with no reference counting
- **No intermediate AST** — block parsing skips token allocation entirely
- **In-place operations** — tight paragraph compaction, bulk memory copies

This is in contrast to [markdown_it_yo](https://github.com/shd101wyy/markdown_it_yo), which faithfully mirrors markdown-it's Token-based AST architecture.

## Features

- **98.7% CommonMark compatibility** — 815/826 spec tests passing
- **5-8× faster than markdown-it** (native), **2-6× faster** (WASM) at ≥1 MB
- Compiles to native executables for macOS (Apple Silicon, Intel), Linux (x86_64, arm64) and Windows (x86_64, arm64), and to WebAssembly
- Full support: CommonMark, tables, strikethrough, typographer, smartquotes, HTML blocks, `breaks`, linkify
- **Inline extensions**: subscript (`~sub~`), superscript (`^sup^`), mark/highlight (`==mark==`), math (`$...$`, `$$...$$`, with configurable delimiters), emoji (`:smile:`) and Font Awesome (`:fa-camera:`), wikilinks (`[[page]]`), critic markup (`{++add++}`, `{--del--}`, etc.), tags (`#tag`)
- **Block extensions**: abbreviations, definition lists, admonitions (`!!! type`, collapsible `???` / `???+`), callouts (`> [!type]`), footnotes (`[^id]`), attributes (`{#id .class key=value}`), `:::` fences, HTML5 audio and video embeds, embedded markdown (`![@embedding](…)`)
- **Source map**: optional `data-source-line` attributes on block-level elements for editor integration
- **crossnote parity** — every extension [crossnote](https://github.com/shd101wyy/crossnote) gives its markdown-it is ported, quirks included, and pinned by fixtures recorded from crossnote's own renderer (see [crossnote parity](#crossnote-parity))
- [**Live Demo**](#live-demo) — try it in the browser via WebAssembly

## npm Package (WebAssembly)

Use markdown-yo in JavaScript/TypeScript via WebAssembly:

```bash
npm install @shd101wyy/markdown-yo
```

```js
import { createRenderer } from "@shd101wyy/markdown-yo";

const md = await createRenderer();
const html = md.render("# Hello\n\n**World**");
// <h1>Hello</h1>
// <p><strong>World</strong></p>

// With options
md.render(src, { commonmark: true, html: true, typographer: true });

// Enable inline extensions
md.render("H~2~O is ==water==", { subscript: true, mark: true });
// <p>H<sub>2</sub>O is <mark>water</mark></p>

// Enable all optional extensions at once
md.render(src, { fullFeatures: true });

// Source map for editor integration
md.render(src, { sourceMap: true });
// Block elements get data-source-line="N" attributes

// The options that are not a yes or a no
md.render(src, { langPrefix: "lang-", mathInlineDelimiters: [["\\(", "\\)"]] });
```

See [docs/WASM.md](docs/WASM.md) for the full API reference, browser usage, and examples.

## crossnote parity

[crossnote](https://github.com/shd101wyy/crossnote) renders with markdown-it 15, seven of its plugins (footnote, sub, sup, deflist, abbr, mark, emoji) and a set of rules of its own. markdown-yo reproduces that pipeline's HTML byte for byte, quirks included. `tests/fixtures/markdown_it/crossnote/` pins it: 692 cases in 40 suites, every one recorded from crossnote's renderer and replayed by

```bash
node scripts/run_crossnote_fixture_tests.js
```

What is on is crossnote's configuration's business. Always on: code fences in the shape crossnote's enhancers read, `:::` fences, `{…}` attributes, admonitions, callouts, embedded markdown and SVG data URIs. On by crossnote's default configuration, and switchable: `breaks`, `linkify`, emoji, wikilinks, tags, math and the source map. Off there: `typographer`, critic markup and HTML5 embeds.

```bash
# crossnote's default configuration
markdown-yo --html --breaks --linkify --emoji --wikilink --math --tag --source-map \
  --subscript --superscript --mark --footnote --deflist --abbr --admonition --callout \
  --attributes --colon-fence --code-block-role --embedding --svg-data-uri file.md
```

```js
const crossnote = {
  html: true, breaks: true, linkify: true,
  emoji: true, wikilink: true, math: true, tag: true, sourceMap: true,
  codeBlockRole: true, attributes: true, colonFence: true, embedding: true, svgDataUri: true,
  subscript: true, superscript: true, mark: true,
  footnote: true, deflist: true, abbr: true, admonition: true, callout: true,
};
md.render(src, crossnote);
```

What stays with crossnote, for markdown-it just as for markdown-yo: it renders math with KaTeX or MathJax afterwards, resolves wikilink targets against the notebook, and rewrites tables, diagrams and code chunks in the rendered HTML. markdown-yo hands it the same HTML to work on.

A link's address is validated as markdown-it validates it: a `data:` address is an image only for `gif`, `png`, `jpeg` and `webp`, and `--svg-data-uri` adds crossnote's `validateLink` wrapper, which lets `data:image/svg+xml` through too.

Wikilinks are the one place the HTML is not the same before that step. A wikilink's target is a path in the notebook, so markdown-yo writes it as written and marks the link for crossnote to resolve: `<a href="My Note" class="wikilink">My Note</a>` is what `[[My Note]]` renders to, and crossnote's `postProcessMarkdownYo` (the function it already uses for markdown-yo) turns the address into `My Note.md`. The `href` is the side of the `|` split that crossnote reads the link off — the first side, the second under `useGitHubStylePipedLink` (`[[text | link]]`) — trimmed, and the text is the other side: `[[text | link]]` in that style renders to `<a href="link" class="wikilink">text</a>`. markdown-it's own wikilink renderer resolves while it renders and writes no class, and crossnote's `postProcessMarkdownYo` resolves through that renderer's code and writes the same link. Run through that function, markdown-yo's HTML matches crossnote's on every recorded wikilink.

### Known differences

- **Wikilinks** are resolved by the host (above): without crossnote's post-processing the `href` is the link side as written and the link carries `class="wikilink"`.
- **`??? type`** is markdown-yo's own collapsed admonition (`<details class="admonition">`). crossnote has no such syntax and renders the text.
- **A footnote definition inside a blockquote or a list item** is consumed but not registered, so its reference stays text; markdown-it registers it (`issues/footnote-definitions-nested-in-a-container-are-not-registered.md`).
- **An abbreviation definition** is registered wherever its line is — inside a fenced code block or an HTML block, where markdown-it does not — and not inside a blockquote, where markdown-it does (`issues/abbreviation-prescan-ignores-block-context.md`).
- **A footnote reference inside link text** (`[[^1] x](y)`) makes a link here; markdown-it 15 leaves that text as it is.
- **Nested inline footnotes** (`^[a ^[b]]`) nest here; crossnote's inner one refers to the outer one's own label.
- **With emoji off**, crossnote still rewrites an emoticon such as `:)` to `:smiley:` as text. markdown-yo leaves the text.
- **Where crossnote throws** — a fenced code block whose attribute value is an array, like ```` ```js {class=[1,2]} ```` — markdown-yo renders the block.
- **A media link the HTML5 embed plugin throws on** — emphasis in its text, a line break, an image or a second link after it — is a link. markdown-it-html5-embed's `clearTokens` throws there and the render fails; crossnote's wrapper around the plugin (`src/custom-markdown-it-features/html5-embed.ts`) keeps the link, and the recorded cases come from it. An embedded image never throws: emphasis in its label is part of the description, as written.

## Live Demo

Try markdown-yo in the browser — no install needed:

👉 **[Live Demo](https://shd101wyy.github.io/markdown-yo/)**

The demo compiles markdown-yo to WebAssembly (about 0.9 MB) and renders markdown in real-time as you type. Options for CommonMark mode, HTML tags, and typographic replacements are available.

## Benchmarks

Comparison against markdown-it (Node.js) — median of 10 runs, 3 warmup:

| Input Size | markdown-it (JS) | Native    | Speedup | WASM     | Speedup |
| ---------- | ---------------- | --------- | ------- | -------- | ------- |
| 64 KB      | 2.1 ms           | 0.4 ms    | 4.8×    | 9.5 ms   | 0.2×    |
| 256 KB     | 7.3 ms           | 1.4 ms    | 5.2×    | 9.6 ms   | 0.8×    |
| 1 MB       | 30.2 ms          | 5.3 ms    | 5.7×    | 12.7 ms  | 2.4×    |
| 5 MB       | 163.0 ms         | 26.0 ms   | 6.3×    | 46.7 ms  | 3.5×    |
| 20 MB      | 733.5 ms         | 105.2 ms  | 7.0×    | 171.5 ms | 4.3×    |

_Native: Apple M4, macOS, clang -O3 -flto. WASM: Emscripten, Node.js, -O3 -flto._
_Native and WASM times use `--repeat 20` to amortize process/WASM startup._
_WASM overhead at small sizes (64K, 256K) is dominated by Node.js startup and WASM compilation (about 9 ms per iteration)._

## Build

Each [release](https://github.com/shd101wyy/markdown-yo/releases) carries an executable for every native target — `markdown-yo-macos-arm64.tar.gz`, `markdown-yo-macos-x86_64.tar.gz`, `markdown-yo-linux-x86_64.tar.gz`, `markdown-yo-linux-arm64.tar.gz` and, as a `.zip`, `markdown-yo-windows-x86_64` and `markdown-yo-windows-arm64`. To build one yourself:

```bash
# Build native executable
yo build

# Build WASM CLI target (Node.js NODERAWFS)
yo build wasm_exe

# Build WASM API module (browser + Node.js)
yo build wasm_api
./scripts/build_demo.sh  # or manually: copy yo-out/wasm32-unknown-emscripten/bin/markdown-yo-wasm-api.{js,wasm} to demo/
```

## Use as a library

`markdown-yo` is a Yo package, so add it and import it by name — no paths:

```bash
yo add shd101wyy/markdown-yo
```

```rust
{ markdown_to_html, Options, default_options } :: import("markdown-yo");
{ println } :: import("std/fmt");

main :: (fn() -> unit)({
  (mut(opts) : Options) = default_options();
  opts.html = true;

  html := markdown_to_html(`# Hello\n\nSome **bold** text.`, &opts);
  println(&html);
});

export(main);
```

Prints:

```html
<h1>Hello</h1>
<p>Some <strong>bold</strong> text.</p>
```

`commonmark_options()` is the strict-CommonMark preset; `default_options()` has
the extensions off, and each is a field you can flip (`enable_math`,
`enable_footnote`, `enable_emoji`, …) exactly as the CLI flags below do.

## Usage (CLI)

```bash
# Convert a file
markdown-yo file.md > output.html

# Read from stdin
cat file.md | markdown-yo -

# Options
markdown-yo --html --typographer --breaks --linkify file.md
markdown-yo --commonmark file.md
markdown-yo --xhtml file.md

# Inline extensions
markdown-yo --subscript --superscript --mark --math file.md
markdown-yo --emoji --wikilink --critic --tag file.md

# Block extensions
markdown-yo --abbr --deflist --admonition --callout --footnote file.md
markdown-yo --attributes --colon-fence --html5-embed --embedding file.md

# Fenced code in the shape crossnote's enhancers read
markdown-yo --code-block-role file.md

# Enable all extensions at once
markdown-yo --full-features file.md

# Source map (adds data-source-line attributes for editor integration)
markdown-yo --source-map file.md

# The options that are not a yes or a no
markdown-yo --lang-prefix lang-: file.md             # class prefix of fenced code
markdown-yo --math-inline-delim '\(' '\)' file.md    # replaces $…$ (repeatable)
markdown-yo --math-block-delim '\[' '\]' file.md     # replaces $$…$$ (repeatable)

markdown-yo --help
```

## Run

```bash
yo build run
```

## Test

```bash
# Run fixture tests (requires Node.js + markdown-it)
node scripts/run_fixture_tests.js

# Run with stats
node scripts/run_fixture_tests.js --suite-stats

# Run the crossnote suites (recorded from crossnote's renderer; no dependency)
node scripts/run_crossnote_fixture_tests.js
```

## Benchmark

```bash
# Run all benchmarks (native + WASM vs JS)
node benchmark/run.js

# Run specific size
node benchmark/run.js --size 1M

# Skip WASM
node benchmark/run.js --no-wasm
```

## Optimizations Applied

Key performance techniques beyond the SAX architecture:

- **Block-start dispatch table** — 128-byte lookup table maps first char → candidate rules, skipping irrelevant block rules entirely
- **Combined inline pre-scan table** — 256-byte table encodes 3-way dispatch (0=safe, 1=inline-special, 2=HTML-escape-only) for inline content processing
- **Escape-HTML lookup table** — 256-byte table with direct pointer writes for `&amp;`, `&lt;`, `&gt;`, `&quot;`; eliminates branches in the hot escape path
- **Reusable buffers** — InlineState holds pre-allocated buffers for validation, entities, and link parsing, avoiding per-token allocations
- **Fence batch emit** — fenced code blocks with no indent emit the entire content range in one `escape_html_buf` call
- **Table 3-way cell dispatch** — table cells use the combined special_table: special→full inline parse, HTML-char→escape only, pure text→direct memcpy
- **Deferred table allocation** — column alignment arrays are counted in silent mode, allocated only when rendering
- **Pre-allocated output buffer** — renderer allocates ~1.5× input size upfront, growing only for pathological inputs
- **Borrow-chain RC optimization** — Yo compiler eliminates redundant `dup`/`drop` calls for borrowed references (e.g., HashMap lookups), removing RC overhead from the hot path

## License

MIT (`LICENSE`), and MPL-2.0 for one file: `src/inline/html5-embed.yo`, a version in Yo of markdown-it-html5-embed, is under the Mozilla Public License 2.0. `THIRD-PARTY-NOTICES.txt` holds the notices of the projects this one contains work from, and the MPL's text.

## Acknowledgments

- [markdown-it](https://github.com/markdown-it/markdown-it) by Vitaly Puzrin and Alex Kocharin — parsing rules, test fixtures, and CommonMark compliance strategy
- [md4c](https://github.com/mity/md4c) by Martin Mitáš — inspiration for performance-focused C design
- [markdown-wasm](https://github.com/rsms/markdown-wasm) — inspiration for WASM compilation target
