# Crossnote Integration Plan

> **Status (2026-12-18): the markdown-yo side has landed.** markdown-yo reproduces the HTML of crossnote's markdown-it instance byte for byte — markdown-it 15, its plugins footnote, sub, sup, deflist, abbr, mark and emoji, and every rule under crossnote's `src/custom-markdown-it-features/` — behind one option per crossnote switch. `tests/fixtures/markdown_it/crossnote/` pins it with 646 cases in 39 suites, recorded from crossnote's own renderer (`node scripts/run_crossnote_fixture_tests.js`). The option list is in the README, under *crossnote parity*, and so is the short list of what still differs from crossnote (*Known differences*).
>
> **Not done: the crossnote side** (Phase 5, step 4). crossnote already selects markdown-yo (`markdownParser: 'markdown-yo'`, `buildMarkdownYoOptions`, `buildMarkdownYoBinaryArgs` in `src/notebook/index.ts`), but that mapping does not pass `breaks`, `linkify`, `tag`, the code-fence role, attributes, `:::` fences, embedding or SVG data URIs yet, and its CLI flag builder has no `--breaks`.
>
> Two things this plan got wrong, since corrected in place: it listed linkify as already supported (it was not — `--linkify` is a port of linkify-it 6 with crossnote's `REBuilder` subclass), and it put code-fence attributes, curly-bracket attributes and HTML5 embeds on the post-render side. In crossnote those are markdown-it plugins: they run at parse time, so the parser does them.

## Goal

Add markdown_yo as the **third parser option** in [crossnote](https://github.com/shd101wyy/crossnote) alongside markdown-it and Pandoc. To achieve this, markdown_yo must support the features crossnote relies on from markdown-it.

## Architecture: How crossnote selects parsers

Crossnote's rendering pipeline in `src/markdown-engine/index.ts`:

```
parseMD()
  → onWillParseMarkdown()          ← pre-processing hook
  → transformMarkdown()             ← @import files, directives
  → Parser selection:
      if (usePandocParser)   → pandocRender()
      else if (useYoParser)  → yoRender()      ← NEW
      else                   → md.render()      ← markdown-it
  → cheerio.load(html)              ← load into DOM
  → enhanceWithFencedMath()         ← KaTeX/MathJax rendering
  → enhanceWithFencedDiagrams()     ← Mermaid, PlantUML, etc.
  → enhanceWithFencedCodeChunks()   ← code execution
  → enhanceWithCodeBlockStyling()   ← syntax highlighting
  → enhanceWithResolvedImagePaths() ← path resolution
  → sanitizeRenderedHTML()          ← XSS prevention
  → onDidParseMarkdown()            ← post-processing hook
```

**Key insight:** The post-render enhancers are **parser-agnostic** — they process HTML via cheerio DOM. markdown_yo only needs to produce compatible HTML output. It does NOT need to provide a token/AST API.

## Current State: What markdown_yo supports

Everything crossnote's markdown-it instance does, behind its option (the defaults below are markdown-yo's; crossnote's own are listed in the README's *crossnote parity* section):

- CommonMark core (98.7% spec compliance, 815/826 tests), GFM tables, GFM strikethrough
- `html`, `breaks`, `xhtmlOut`, `langPrefix` — the markdown-it options crossnote sets; links validated as markdown-it validates them (a `data:` address is an image only for `gif`, `png`, `jpeg` and `webp`)
- Typographer (`--typographer`), linkify (`--linkify`: linkify-it 6.1.0 as crossnote configures it, and markdown-it 15's two passes, the inline `://` rule and the core rule)
- markdown-it's plugins, as crossnote configures them: footnote, sub, sup, deflist, abbr, mark, emoji (with crossnote's Font Awesome names)
- crossnote's own rules: admonition, callout, code fences (`--code-block-role`, with block-info parsing), `:::` fences, critic markup, `{…}` attributes (a port of `src/lib/block-attributes/`), HTML5 embed, `![@embedding](…)`, wikilink, math with configurable delimiters, source map, `#tags`, and the SVG data-URI `validateLink` wrapper (`--svg-data-uri`)
- Every output is checked against fixtures recorded from crossnote's renderer: `tests/fixtures/markdown_it/crossnote/`

## Feature Gap Analysis

### Features the parser MUST handle

These require parse-time syntax recognition — they cannot be done in post-processing.

| Feature              | Syntax                   | Priority | Complexity | Notes                                                                                             |
| -------------------- | ------------------------ | -------- | ---------- | ------------------------------------------------------------------------------------------------- |
| **Footnotes**        | `[^1]` + `[^1]: text`    | High     | High       | Block + inline, cross-referencing, backrefs                                                       |
| **Math**             | `$...$`, `$$...$$`       | High     | Medium     | Escape from normal inline parsing; actual rendering done by crossnote's KaTeX/MathJax post-render |
| **Subscript**        | `H~2~O`                  | High     | Low        | Inline delimiter pair, single `~`                                                                 |
| **Superscript**      | `x^2^`                   | High     | Low        | Inline delimiter pair, single `^`                                                                 |
| **Mark/Highlight**   | `==text==`               | High     | Low        | Inline delimiter pair, `==`                                                                       |
| **Definition lists** | `Term\n: Definition`     | Medium   | Medium     | Block-level, Pandoc/PHP-extra style                                                               |
| **Abbreviations**    | `*[abbr]: Full Text`     | Medium   | Medium     | Define + auto-replace throughout doc                                                              |
| **Admonition**       | `!!! type Title`         | Medium   | Medium     | Block-level, indented content, 28 types                                                           |
| **Callout**          | `> [!type] Title`        | Medium   | Low        | Extension of blockquote parsing                                                                   |
| **Wikilinks**        | `[[link\|text]]`         | Medium   | Low        | Inline rule, configurable                                                                         |
| **Critic markup**    | `{--del--}`, `{++ins++}` | Low      | Medium     | 5 inline patterns                                                                                 |
| **Emoji**            | `:smile:`                | Low      | Low        | Lookup table replacement                                                                          |
| **Source map**       | (automatic)              | High     | Medium     | Track source line → output element mapping                                                        |

### Features handled by crossnote post-render (no parser work needed)

These work on HTML output and are parser-agnostic:

| Feature                           | How it works                                        | Parser requirement                             |
| --------------------------------- | --------------------------------------------------- | ---------------------------------------------- |
| Math rendering (KaTeX/MathJax)    | Finds `<code class="language-math">` or math tokens | Parser must output math in recognizable format |
| Diagram rendering (Mermaid, etc.) | Finds `<code class="language-mermaid">` etc.        | Already works — fenced code blocks ✅          |
| Code execution                    | Finds `<pre>` with data attributes                  | Already works — fenced code blocks ✅          |
| Syntax highlighting               | Adds Prism classes to `<code>`                      | Already works ✅                               |
| Image path resolution             | Rewrites `<img src>`                                | Already works ✅                               |
| Extended table syntax             | Processes `^` and `>` markers in cells              | Already works — tables ✅                      |
| Embedded images/SVGs              | Converts file:// to base64                          | Already works ✅                               |
| XSS sanitization                  | Strips dangerous HTML                               | Already works ✅                               |

### Features this plan first put on the post-render side

Each of these is a markdown-it plugin in crossnote (`src/custom-markdown-it-features/`): it runs at parse time and its result is in the HTML crossnote's post-render starts from, so the parser does them. All have landed.

| Feature              | crossnote source                        | markdown-yo option                  |
| -------------------- | --------------------------------------- | ----------------------------------- |
| Code fence attributes | `code-fences.ts`, `lib/block-info/`     | `codeBlockRole` / `--code-block-role` |
| Curly bracket attributes | `curly-bracket-attributes.ts`, `lib/block-attributes/` | `attributes` / `--attributes` |
| HTML5 embed          | `html5-embed.ts`                        | `html5Embed` / `--html5-embed` and its five companions |
| Embedded markdown    | `widget.ts`: `![@embedding](…)`, the markdown base64 in the URL, rendered by a fresh instance with the source map off | `embedding` / `--embedding`. The `![@widget-name](…)` form around it is commented out in crossnote ("under design"): there is nothing to port |
| Font Awesome         | `fontawesome.ts`, names merged into the emoji plugin | `emoji` / `--emoji` |

Still crossnote's, after the render: the extended table syntax (`enableExtendedTableSyntax`, `src/markdown-engine/index.ts`), math rendering by KaTeX or MathJax, wikilink target resolution against the notebook, diagram and code-chunk enhancers.

## Implementation Phases

### Phase 1: Core Inline Extensions

**Goal:** Support the most common markdown extensions that are universally useful.

1. **Subscript** — `H~2~O` → `<sub>2</sub>`
   - Add inline rule for single `~` delimiter pairs
   - Must not conflict with strikethrough (`~~`)

2. **Superscript** — `x^2^` → `<sup>2</sup>`
   - Add inline rule for single `^` delimiter pairs

3. **Mark/Highlight** — `==text==` → `<mark>text</mark>`
   - Add inline rule for `==` delimiter pairs

4. **Math syntax** — `$...$` and `$$...$$`
   - Inline: `$E=mc^2$` → `<code class="language-math math-inline" data-math-display="false">E=mc^2</code>`
   - Block: `$$\n...\n$$` → `<pre><code class="language-math math-block" data-math-display="true">...</code></pre>`
   - Output format must be compatible with crossnote's `enhanceWithFencedMath`
   - Alternative: output `<span class="math inline">` / `<div class="math display">` (KaTeX convention)
   - **Configurable delimiters** (crossnote allows custom pairs)

### Phase 2: Block Extensions

1. **Footnotes** — `[^1]` references + `[^1]: text` definitions
   - Block rule: collect `[^id]: content` definitions (can be multi-line with indentation)
   - Inline rule: replace `[^id]` with superscript link
   - End-of-document: render footnotes section `<section class="footnotes">`
   - Back-references: each footnote links back to its usage(s)
   - Most complex feature — consider following markdown-it-footnote's output format

2. **Definition lists** — Pandoc/PHP Markdown Extra style

   ```
   Term
   :   Definition 1
   :   Definition 2
   ```

   - Block rule: detect `:   ` pattern after paragraph
   - Output: `<dl><dt>Term</dt><dd>Definition</dd></dl>`

3. **Abbreviations** — `*[HTML]: Hyper Text Markup Language`
   - Block rule: collect `*[abbr]: expansion` definitions
   - Post-parse: replace all occurrences of `abbr` in text with `<abbr title="expansion">abbr</abbr>`
   - Word-boundary aware

4. **Admonition blocks** — `!!! type Title`

   ```
   !!! warning "Be careful"
       This is an admonition body.
       It can span multiple lines.
   ```

   - Block rule: detect `!!!` prefix, parse type and optional title
   - Body: indented content (4 spaces), recursively parsed
   - Output: `<div class="admonition warning"><p class="admonition-title">Be careful</p>...</div>`
   - 28 type aliases (note, abstract, info, tip, success, question, warning, failure, danger, bug, example, quote)

5. **Callout blocks** (GitHub-style) — `> [!NOTE]`
   ```
   > [!WARNING]
   > This is a callout
   ```

   - Extension of blockquote parsing
   - Detect `[!type]` at start of first paragraph inside blockquote
   - Foldable variant: `> [!NOTE]+` (open) / `> [!NOTE]-` (closed)
   - Output: `<div class="callout" data-callout="warning">` or `<details class="callout">`

### Phase 3: Remaining Inline Extensions

1. **Wikilinks** — `[[target]]` or `[[target|display text]]`
   - Inline rule: detect `[[` opening
   - Output: `<a href="target" class="wikilink">display text</a>`
   - Configurable: file extension append, link text case transformation

2. **Critic markup** — 5 patterns
   - `{--deleted text--}` → `<del>deleted text</del>`
   - `{++inserted text++}` → `<ins>inserted text</ins>`
   - `{~~old text~>new text~~}` → `<del>old text</del><ins>new text</ins>`
   - `{==highlighted text==}` → `<mark>highlighted text</mark>`
   - `{>>comment text<<}` → `<span class="critic comment">comment text</span>`
   - Inline rule: char-by-char pattern matching

3. **Emoji** — `:emoji_name:` → Unicode emoji
   - Inline rule: detect `:name:` pattern
   - Lookup table: ~1800 named emoji (gemoji set)
   - Output: Unicode character directly

### Phase 4: Source Map Support

1. **Line tracking** — track source line numbers during parsing
   - Block elements: record start/end line for each block
   - Output: `data-source-line="N"` attribute on block-level HTML elements
   - Essential for crossnote's editor synchronization (scroll sync, click-to-source)

2. **New option**: `source_map: bool` (default: false)
   - When enabled, block-level elements include `data-source-line` attribute
   - May need to add to Options struct and WASM flags bitmask

### Phase 5: Crossnote Integration

1. **Expanded WASM API** — landed
   - `wasm_render(ptr, len, flags)`: one bit per yes-or-no option, bits 0–26 (the list is the header comment of `src/wasm-api.yo`)
   - `wasm_render_with_config(ptr, len, flags, config_ptr, config_len)`: the options that are not a yes or no, as `name<TAB>value` lines — `lang_prefix`, the five `html5_embed_*` values and the math delimiter pairs
   - `npm/index.js` builds both from `RenderOptions` (`buildFlags`, `buildConfig`); `npm/index.d.ts` is the typed surface

2. **Native CLI feature flags** — landed as `--html`, `--breaks`, `--linkify`, `--subscript`, `--footnote`, `--math-inline-delim OPEN CLOSE`, … (`markdown-yo --help`). No `--enable-…`/`--disable-…` pairs and no `--preset crossnote`: an extension is off until its flag, and the README's *crossnote parity* section gives crossnote's list.

3. **npm package updates** — landed: `RenderOptions` has a field per option (`docs/WASM.md`)

4. **crossnote integration PR** — partly in crossnote already (`markdownParser: 'markdown-yo'`, a WASM renderer or a native binary, KaTeX post-processing, wikilink href rewriting); what is left of it is listed in the status note at the top of this file

## WASM API Design (Phase 5)

As recommended below, both landed — with the text config in a line format, not JSON: `wasm_render_with_config` takes `name<TAB>value` lines because the parser has no JSON reader and the wrapper has nothing nested to send. The bit numbers this section first proposed are not the ones that landed; `src/wasm-api.yo`'s header comment is the list.

```c
// wasm_render(input_ptr, input_len, flags) -> *(u8)
// wasm_render_with_config(input_ptr, input_len, flags, config_ptr, config_len) -> *(u8)
```

```
lang_prefix	lang-
math_inline_delim	\(\)
```

## crossnote Integration Design

crossnote has the selection since `v0.2.x` of its own: `markdownParser` is `'markdown-it'` (default), `'markdown-yo'` or `'pandoc'`, `markdownYoBinaryPath` picks the native binary over the WASM module, and `renderMarkdown` in `src/notebook/index.ts` calls `buildMarkdownYoOptions` → the renderer → `postProcessMarkdownYo` (KaTeX on `<span class="mathjax-exps">` and `<div class="mathjax-exps">`, then the wikilink hrefs). `docs/en-US/` there documents it.

What that mapping does not pass yet, and can now:

| crossnote                         | markdown-yo option                         |
| --------------------------------- | ------------------------------------------ |
| `breakOnSingleNewLine`            | `breaks`                                   |
| `enableLinkify`                   | `linkify`                                  |
| `enableTagSyntax`                 | `tag`                                      |
| always on (`code-fences.ts`)       | `codeBlockRole`                            |
| always on (`curly-bracket-attributes.ts`) | `attributes`                       |
| always on (`colon-fenced-code-blocks.ts`)  | `colonFence`                        |
| always on (`widget.ts`)            | `embedding`                                |
| the `validateLink` wrapper        | `svgDataUri`                               |
| `enableHTML5Embed` and its five companions | `html5Embed`, `html5EmbedUseImageSyntax`, … |
| `mathInlineDelimiters`, `mathBlockDelimiters` | `mathInlineDelimiters`, `mathBlockDelimiters` |
| `useGitHubStylePipedLink`         | `wikilinkGithubStyle`                      |

`buildMarkdownYoBinaryArgs` needs the matching CLI flags; its comment that `breaks` "is not supported by the native binary CLI" is no longer true.

The transformer (`transformMarkdown` in `src/markdown-engine/transformer.ts`: `@import`, `<!-- slide -->`, its own rewriting of `:::` blocks and its `{data-source-line="N"}` injection) runs before whichever parser is selected and is not the parser's.

## Output Compatibility

For crossnote's post-render pipeline to work, markdown_yo must produce specific HTML structures:

### Math output (for `enhanceWithFencedMath`)

crossnote looks for:

```html
<!-- Inline math -->
<span class="math inline">E=mc^2</span>

<!-- Block math -->
<div class="math display">\int_0^\infty e^{-x} dx = 1</div>
```

Or fenced code blocks:

```html
<pre><code class="language-math">
\int_0^\infty e^{-x} dx = 1
</code></pre>
```

### Admonition output

```html
<div class="admonition warning">
  <p class="admonition-title">Be careful</p>
  <p>Content here.</p>
</div>
```

### Callout output

```html
<div class="callout" data-callout="warning">
  <div class="callout-title">Warning</div>
  <div class="callout-content">
    <p>Content here.</p>
  </div>
</div>
```

### Footnotes output

```html
<p>
  Some text<sup class="footnote-ref"><a href="#fn1" id="fnref1">1</a></sup>
</p>
...
<section class="footnotes">
  <ol>
    <li id="fn1">
      <p>Footnote text. <a href="#fnref1" class="footnote-backref">↩</a></p>
    </li>
  </ol>
</section>
```

### Source map output

```html
<h1 data-source-line="0">Title</h1>
<p data-source-line="2">Paragraph text</p>
```

## Testing Strategy

1. **Per-feature test fixtures** — Add test files in `tests/fixtures/` for each new feature
   - Follow existing format: `name\n.\ninput\n.\nexpected\n.`
   - Use markdown-it plugin output as reference for expected HTML

2. **Compatibility tests** — Verify output matches markdown-it for shared features
   - Run same input through both markdown-it and markdown_yo
   - Compare HTML output (normalize whitespace)

3. **crossnote integration test** — End-to-end test with real crossnote documents
   - Sample notebooks with all features enabled
   - Verify post-render pipeline produces correct results

## Estimated Scope

| Phase     | Features                                  | New LOC (est.) |
| --------- | ----------------------------------------- | -------------- |
| Phase 1   | Sub/Sup/Mark/Math                         | ~800           |
| Phase 2   | Footnotes/Deflist/Abbr/Admonition/Callout | ~2,500         |
| Phase 3   | Wikilink/Critic/Emoji                     | ~1,200         |
| Phase 4   | Source map                                | ~500           |
| Phase 5   | API + crossnote integration               | ~400           |
| **Total** |                                           | **~5,400**     |

Current codebase: ~12,600 LOC → would grow to ~18,000 LOC.

## Design Decisions

1. **Math delimiter configurability** — Yes, support custom math delimiters like crossnote allows. The WASM API must accept delimiter configuration (requires JSON config approach, not just bitmask flags).
2. **WASM only for crossnote** — Use WASM exclusively (no native binary). This is required because crossnote powers VS Code extensions including the web version (vscode.dev), where native binaries cannot run.
3. **Feature flags granularity** — Each feature is individually toggleable. The native CLI also exposes flags to enable/disable each feature (e.g., `--enable-footnotes`, `--disable-math`).
4. **Emoji dataset** — Ship gemoji (~1800 entries) as compile-time data baked into the binary. No runtime loading.
5. **Admonition type list** — Match crossnote's 28 types exactly.
6. **Callout syntax** — Match crossnote's implementation (GitHub-style with foldable `+`/`-` variants, 25 types).
