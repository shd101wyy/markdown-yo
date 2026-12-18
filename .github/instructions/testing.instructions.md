# Testing Instructions for markdown-yo

## Running Tests

`yo` on `PATH` is the compiler (the version `.yo-version` pins); the binary
under test is the one `yo build` made.

```bash
yo build                                              # -> yo-out/<target>/bin/markdown-yo
yo test ./tests --parallel 1                          # the unit tests (one file: tests/main.test.yo)
yo test ./tests/main.test.yo --test-name-pattern "escape-dense" --parallel 1
yo test ./tests/main.test.yo --bail -v --parallel 1 &> test_output.txt   # save long output to a file
node scripts/run_fixture_tests.js                     # markdown-it's own fixtures, markdown-it must be installed
node scripts/run_crossnote_fixture_tests.js           # crossnote's markdown-it setup, recorded (no dependency)
```

## Test Types

### Unit Tests (.test.yo)
- Test individual parsing rules
- Test utility functions (HTML escape, entity decode, etc.)
- Test edge cases

### Fixture Tests
- `tests/fixtures/markdown_it/*.txt`: markdown-it's `test/fixtures/*.txt` files, run by `scripts/run_fixture_tests.js`. Each fixture: input markdown block + expected HTML block; the output must be byte-identical. Suites the runner's table lists as `yoOnly: true` record markdown-yo's own behavior, for syntax markdown-it does not have.
- `tests/fixtures/markdown_it/crossnote/*.txt`: the HTML of [crossnote](https://github.com/shd101wyy/crossnote)'s markdown-it instance (markdown-it, its plugins and crossnote's own features), recorded from crossnote's renderer, run by `scripts/run_crossnote_fixture_tests.js`. The suite's first line is a JSON header; `yo` names the CLI flags its cases run with. To add a case, render the input with crossnote's pipeline and record what it prints — never write the expectation by hand. `node scripts/run_crossnote_fixture_tests.js --suite <name> -v` runs the suites whose file name contains `<name>` and prints each case.

### Benchmark Tests
- Correctness: same output as markdown-it for large inputs
- Performance: wall time and memory usage

## Writing Tests

```yo
{ assert } :: import("std/assert");
{ String } :: import("std/string");
{ markdown_to_html, Options, default_options } :: import("../src/lib.yo");

test("heading level 1", {
  (opts : Options) = default_options();
  (src : String) = String.from("# Hello\n");
  html := markdown_to_html(&src, &opts);
  assert((html == String.from("<h1>Hello</h1>\n")), "heading h1 mismatch");
});
```

A unit test is a `tests/*.test.yo` file that imports `../src/lib.yo`
(`tests/main.test.yo` holds the ones that render; `tests/wikilink-display.test.yo`
the ones that call one function). A behavior a fixture can show belongs in a
fixture suite instead: the unit tests are few and take a whole build each.

## Correctness Verification

Use the CLI to compare output with markdown-it:
```bash
# Generate HTML with markdown-yo
./yo-out/*/bin/markdown-yo input.md > output_yo.html

# Generate HTML with markdown-it
node -e "const md = require('markdown-it')(); const fs = require('fs'); process.stdout.write(md.render(fs.readFileSync('input.md', 'utf8')))" > output_js.html

# Compare
diff output_yo.html output_js.html
```

## Memory Leak Detection

```bash
# Compile with AddressSanitizer
yo compile src/main.yo --optimize 2 --sanitize address --allocator libc -o test_asan
./test_asan input.md > /dev/null
```
