/**
 * Rendering options for markdown conversion.
 */
export interface RenderOptions {
  /** Use CommonMark-compliant parsing (default: false) */
  commonmark?: boolean;
  /** Allow raw HTML tags in output (default: false) */
  html?: boolean;
  /** Enable typographic replacements (default: false) */
  typographer?: boolean;
  /** Enable ~subscript~ syntax (default: false) */
  subscript?: boolean;
  /** Enable ^superscript^ syntax (default: false) */
  superscript?: boolean;
  /** Enable ==highlight== syntax (default: false) */
  mark?: boolean;
  /** Enable $inline$ and $$block$$ math syntax (default: false) */
  math?: boolean;
  /** Enable :emoji: shortcodes (default: false) */
  emoji?: boolean;
  /** Enable [[wikilinks]] (default: false) */
  wikilink?: boolean;
  /** Enable critic markup ({++add++}, {--del--}, etc.) (default: false) */
  critic?: boolean;
  /** Enable abbreviations (*[abbr]: expansion) (default: false) */
  abbr?: boolean;
  /** Enable definition lists (Term + : Definition) (default: false) */
  deflist?: boolean;
  /** Enable admonition blocks (!!! type / ??? type / ???+ type) (default: false) */
  admonition?: boolean;
  /** Enable callout blocks (> [!type] title) (default: false) */
  callout?: boolean;
  /** Enable footnotes ([^id] refs and ^[inline]) (default: false) */
  footnote?: boolean;
  /** Emit data-source-line attributes on block elements (default: false) */
  sourceMap?: boolean;
  /** Convert newlines in paragraphs to <br> (default: false) */
  breaks?: boolean;
  /** Self-close tags as <br /> instead of <br> (default: false) */
  xhtmlOut?: boolean;
  /** Turn bare addresses into links (default: false) */
  linkify?: boolean;
  /** Render fenced code as <pre data-role="codeBlock" …>, the shape crossnote's enhancers read (default: false) */
  codeBlockRole?: boolean;
  /** Enable {#id .class key=value} after headings, links and images (default: false) */
  attributes?: boolean;
  /** Enable ::: fences: diagram code blocks and divs (default: false) */
  colonFence?: boolean;
  /** Enable inline #tags (default: false) */
  tag?: boolean;
  /** Enable audio and video embeds (default: false) */
  html5Embed?: boolean;
  /** Embed through the image syntax (default: true) */
  html5EmbedUseImageSyntax?: boolean;
  /** Embed through the link syntax (default: false) */
  html5EmbedUseLinkSyntax?: boolean;
  /** Embed http:, https: and // addresses (default: false) */
  html5EmbedAllowHttp?: boolean;
  /** Attributes of the <audio> element (default: controls preload="metadata") */
  html5EmbedAudioAttributes?: string;
  /** Attributes of the <video> element (default: controls preload="metadata") */
  html5EmbedVideoAttributes?: string;
  /** Enable ![@embedding](…){embedding=…} (default: false) */
  embedding?: boolean;
  /** Allow data:image/svg+xml addresses in links and images (default: false) */
  svgDataUri?: boolean;
  /** Inline math pairs, replacing [["$", "$"]] */
  mathInlineDelimiters?: string[][];
  /** Block math pairs, replacing [["$$", "$$"]] */
  mathBlockDelimiters?: string[][];
  /** Read [[text | link]] as GitHub does: text first (default: false) */
  wikilinkGithubStyle?: boolean;
  /** CSS class prefix of fenced code blocks (default: "language-") */
  langPrefix?: string;
  /** Enable all optional extensions (default: false) */
  fullFeatures?: boolean;
}

/**
 * A markdown renderer instance backed by WebAssembly.
 */
export interface MarkdownRenderer {
  /**
   * Render a markdown string to HTML.
   * @param markdown - The markdown source text
   * @param options - Rendering options
   * @returns The rendered HTML string
   */
  render(markdown: string, options?: RenderOptions): string;

  /**
   * Free WASM module resources.
   * After calling destroy(), the renderer should not be used.
   */
  destroy(): void;
}

/**
 * Options for the Emscripten module loader.
 */
export interface WasmOptions {
  /** Custom path resolver for the .wasm file */
  locateFile?: (path: string, prefix: string) => string;
  [key: string]: unknown;
}

/**
 * Create a markdown renderer instance.
 *
 * Loads the WebAssembly module and returns a renderer with a simple
 * `render(markdown, options?)` API.
 *
 * @param wasmOptions - Options passed to the Emscripten module loader
 * @param defaultOptions - Default rendering options applied to every render() call.
 *   Per-call options override defaults.
 *
 * @example
 * ```ts
 * import { createRenderer } from "@shd101wyy/markdown-yo";
 *
 * const md = await createRenderer();
 * const html = md.render("# Hello\n\n**World**");
 * console.log(html);
 * // => <h1>Hello</h1>\n<p><strong>World</strong></p>
 *
 * // With per-call options
 * const html2 = md.render(src, { commonmark: true, html: true });
 *
 * // Set default options once
 * const md2 = await createRenderer(null, { html: true, fullFeatures: true });
 * md2.render("H~2~O"); // => <p>H<sub>2</sub>O</p>
 * ```
 */
export function createRenderer(
  wasmOptions?: WasmOptions | null,
  defaultOptions?: RenderOptions,
): Promise<MarkdownRenderer>;

export default createRenderer;
