/**
 * markdown-yo — High-performance Markdown-to-HTML converter (WebAssembly)
 *
 * @example
 * ```js
 * import { createRenderer } from "@shd101wyy/markdown-yo";
 * const md = await createRenderer();
 * const html = md.render("# Hello\n\nWorld");
 * ```
 */

// Re-export the Emscripten module loader
const createMarkdownYo =
  typeof require !== "undefined"
    ? require("./markdown-yo-wasm-api.js")
    : undefined;

/**
 * Render options for markdown conversion.
 * @typedef {Object} RenderOptions
 * @property {boolean} [commonmark=false] - Use CommonMark-compliant parsing
 * @property {boolean} [html=false] - Allow raw HTML tags in output
 * @property {boolean} [typographer=false] - Enable typographic replacements
 * @property {boolean} [subscript=false] - Enable ~subscript~ syntax
 * @property {boolean} [superscript=false] - Enable ^superscript^ syntax
 * @property {boolean} [mark=false] - Enable ==highlight== syntax
 * @property {boolean} [math=false] - Enable $inline$ and $$block$$ math
 * @property {boolean} [emoji=false] - Enable :emoji: shortcodes
 * @property {boolean} [wikilink=false] - Enable [[wikilinks]]
 * @property {boolean} [critic=false] - Enable critic markup ({++add++}, {--del--}, etc.)
 * @property {boolean} [abbr=false] - Enable abbreviations (*[abbr]: expansion)
 * @property {boolean} [deflist=false] - Enable definition lists (Term + : Definition)
 * @property {boolean} [admonition=false] - Enable admonition blocks (!!! type / ??? type / ???+ type)
 * @property {boolean} [callout=false] - Enable callout blocks (> [!type] title)
 * @property {boolean} [footnote=false] - Enable footnotes ([^id] refs and ^[inline])
 * @property {boolean} [sourceMap=false] - Emit data-source-line attributes on block elements
 * @property {boolean} [breaks=false] - Convert newlines in paragraphs to <br>
 * @property {boolean} [xhtmlOut=false] - Self-close tags as <br /> instead of <br>
 * @property {boolean} [linkify=false] - Turn bare addresses into links
 * @property {boolean} [codeBlockRole=false] - Render fenced code as <pre data-role="codeBlock" …>
 * @property {boolean} [attributes=false] - Enable {#id .class key=value} after headings, links and images
 * @property {boolean} [colonFence=false] - Enable ::: fences: diagram code blocks and divs
 * @property {boolean} [tag=false] - Enable inline #tags
 * @property {boolean} [html5Embed=false] - Enable audio and video embeds
 * @property {boolean} [html5EmbedUseImageSyntax=true] - Embed through the image syntax
 * @property {boolean} [html5EmbedUseLinkSyntax=false] - Embed through the link syntax
 * @property {boolean} [html5EmbedAllowHttp=false] - Embed http:, https: and // addresses
 * @property {string} [html5EmbedAudioAttributes] - Attributes of the <audio> element
 * @property {string} [html5EmbedVideoAttributes] - Attributes of the <video> element
 * @property {boolean} [embedding=false] - Enable ![@embedding](…){embedding=…}
 * @property {boolean} [svgDataUri=false] - Allow data:image/svg+xml addresses in links and images
 * @property {string[][]} [mathInlineDelimiters] - Inline math pairs, replacing [["$", "$"]]
 * @property {string[][]} [mathBlockDelimiters] - Block math pairs, replacing [["$$", "$$"]]
 * @property {boolean} [wikilinkGithubStyle=false] - Read [[text | link]] as GitHub does: text first
 * @property {string} [langPrefix] - CSS class prefix of fenced code blocks (default: "language-")
 * @property {boolean} [fullFeatures=false] - Enable all optional extensions
 */

/**
 * A markdown renderer instance backed by WebAssembly.
 * @typedef {Object} MarkdownRenderer
 * @property {function(string, RenderOptions=): string} render - Render markdown to HTML
 * @property {function(): void} destroy - Free WASM resources
 */

/**
 * Build a flags bitmask from options.
 * @param {RenderOptions} [options]
 * @returns {number}
 */
function buildFlags(options) {
  if (!options) return 0;
  let flags = 0;
  if (options.commonmark) flags |= 1;
  if (options.html) flags |= 2;
  if (options.typographer) flags |= 4;
  if (options.subscript || options.fullFeatures) flags |= 8;
  if (options.superscript || options.fullFeatures) flags |= 16;
  if (options.mark || options.fullFeatures) flags |= 32;
  if (options.math || options.fullFeatures) flags |= 64;
  if (options.emoji || options.fullFeatures) flags |= 128;
  if (options.wikilink || options.fullFeatures) flags |= 256;
  if (options.critic || options.fullFeatures) flags |= 512;
  if (options.abbr || options.fullFeatures) flags |= 1024;
  if (options.deflist || options.fullFeatures) flags |= 2048;
  if (options.admonition || options.fullFeatures) flags |= 4096;
  if (options.callout || options.fullFeatures) flags |= 8192;
  if (options.footnote || options.fullFeatures) flags |= 16384;
  if (options.sourceMap) flags |= 32768;
  if (options.breaks) flags |= 65536;
  if (options.xhtmlOut) flags |= 131072;
  if (options.linkify) flags |= 262144;
  if (options.codeBlockRole) flags |= 524288;
  if (options.attributes || options.fullFeatures) flags |= 1048576;
  if (options.colonFence || options.fullFeatures) flags |= 2097152;
  if (options.tag || options.fullFeatures) flags |= 4194304;
  if (options.html5Embed || options.fullFeatures) flags |= 8388608;
  if (options.embedding || options.fullFeatures) flags |= 16777216;
  if (options.svgDataUri) flags |= 33554432;
  if (options.wikilinkGithubStyle) flags |= 67108864;
  return flags;
}

/**
 * Build the config text for the options that are not a yes or no: one
 * `name<TAB>value` line each (the format is documented in src/wasm-api.yo).
 * Empty when the options hold none.
 * @param {RenderOptions} [options]
 * @returns {string}
 */
function buildConfig(options) {
  if (!options) return "";
  const lines = [];
  const add = (name, value) => lines.push(`${name}\t${value}`);
  if (options.langPrefix !== undefined) add("lang_prefix", options.langPrefix);
  if (options.html5EmbedUseImageSyntax !== undefined) {
    add("html5_embed_use_image_syntax", options.html5EmbedUseImageSyntax);
  }
  if (options.html5EmbedUseLinkSyntax !== undefined) {
    add("html5_embed_use_link_syntax", options.html5EmbedUseLinkSyntax);
  }
  if (options.html5EmbedAllowHttp !== undefined) {
    add("html5_embed_allow_http", options.html5EmbedAllowHttp);
  }
  if (options.html5EmbedAudioAttributes !== undefined) {
    add("html5_embed_audio_attributes", options.html5EmbedAudioAttributes);
  }
  if (options.html5EmbedVideoAttributes !== undefined) {
    add("html5_embed_video_attributes", options.html5EmbedVideoAttributes);
  }
  for (const [open, close] of options.mathInlineDelimiters || []) {
    add("math_inline_delim", `${open}\x1f${close}`);
  }
  for (const [open, close] of options.mathBlockDelimiters || []) {
    add("math_block_delim", `${open}\x1f${close}`);
  }
  return lines.length ? lines.join("\n") + "\n" : "";
}

/**
 * Create a markdown renderer instance.
 *
 * Loads the WebAssembly module and returns a renderer with a simple
 * `render(markdown, options?)` API.
 *
 * @param {Object} [wasmOptions] - Options passed to the Emscripten module loader
 * @param {string} [wasmOptions.locateFile] - Custom path resolver for .wasm file
 * @param {RenderOptions} [defaultOptions] - Default rendering options applied to every render() call
 * @returns {Promise<MarkdownRenderer>}
 *
 * @example
 * ```js
 * import { createRenderer } from "@shd101wyy/markdown-yo";
 *
 * const md = await createRenderer();
 * console.log(md.render("**bold**"));
 * // => <p><strong>bold</strong></p>
 *
 * console.log(md.render("# Title", { commonmark: true, html: true }));
 *
 * // Set default options once — applied to all render() calls
 * const md2 = await createRenderer(null, { html: true, fullFeatures: true });
 * console.log(md2.render("H~2~O"));
 * // => <p>H<sub>2</sub>O</p>
 * ```
 */
async function createRenderer(wasmOptions, defaultOptions) {
  let loader;
  if (createMarkdownYo) {
    loader = createMarkdownYo;
  } else {
    // ESM / browser dynamic import
    const mod = await import("./markdown-yo-wasm-api.js");
    loader = mod.default || mod.createMarkdownYo || mod;
  }

  let wasmModule = await loader(wasmOptions || {});
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return {
    /**
     * Render a markdown string to HTML.
     * @param {string} markdown - The markdown source text
     * @param {RenderOptions} [options] - Rendering options
     * @returns {string} The rendered HTML
     */
    render(markdown, options) {
      const merged = defaultOptions
        ? { ...defaultOptions, ...options }
        : options;
      const inputBytes = encoder.encode(markdown);
      const inputPtr = wasmModule._malloc(inputBytes.length);
      try {
        wasmModule.HEAPU8.set(inputBytes, inputPtr);
        const flags = buildFlags(merged);
        const config = buildConfig(merged);
        let resultPtr;
        if (config) {
          const configBytes = encoder.encode(config);
          const configPtr = wasmModule._malloc(configBytes.length);
          try {
            wasmModule.HEAPU8.set(configBytes, configPtr);
            resultPtr = wasmModule._wasm_render_with_config(
              inputPtr,
              inputBytes.length,
              flags,
              configPtr,
              configBytes.length,
            );
          } finally {
            wasmModule._free(configPtr);
          }
        } else {
          resultPtr = wasmModule._wasm_render(
            inputPtr,
            inputBytes.length,
            flags,
          );
        }
        const resultLen = wasmModule._wasm_result_len();
        const resultBytes = wasmModule.HEAPU8.slice(
          resultPtr,
          resultPtr + resultLen,
        );
        wasmModule._wasm_free(resultPtr);
        return decoder.decode(resultBytes);
      } finally {
        wasmModule._free(inputPtr);
      }
    },

    /**
     * Free WASM module resources.
     * After calling destroy(), the renderer should not be used.
     */
    destroy() {
      // Emscripten modules don't have a standard destroy, but we clear the ref
      wasmModule = null;
    },
  };
}

// CommonJS + ESM compatible exports
if (typeof module !== "undefined" && module.exports) {
  module.exports = { createRenderer };
  module.exports.createRenderer = createRenderer;
  module.exports.default = createRenderer;
} else if (typeof globalThis !== "undefined") {
  globalThis.markdownYo = { createRenderer };
}
