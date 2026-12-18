#!/usr/bin/env node
// Run the crossnote fixture suites: the output of crossnote's markdown-it
// setup (markdown-it, its plugins and crossnote's own features), recorded as
// the HTML markdown-yo has to reproduce byte for byte.
//
// Usage:
//   node scripts/run_crossnote_fixture_tests.js               # every suite
//   node scripts/run_crossnote_fixture_tests.js --verbose      # each case
//   node scripts/run_crossnote_fixture_tests.js --suite math   # suites named like this
//
// A suite is a file under tests/fixtures/markdown_it/crossnote/. Its first
// line is a JSON header:
//   { "yo": ["--html", "--math"],       the CLI flags the cases run with
//     "cfg": {...}, "opts": {...},      the crossnote config and markdown-it
//                                       options the expected output came from
//     "note": "..." }
// and the rest is the fixture format of scripts/fixture-format.js. The suites
// are discovered, so a new file needs no registration.

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { parseFixtures } = require("./fixture-format.js");

const args = process.argv.slice(2);
const verbose = args.includes("--verbose") || args.includes("-v");
const suiteFilter = (() => {
  const i = args.indexOf("--suite");
  return i >= 0 ? args[i + 1] : null;
})();

const root = path.join(__dirname, "..");
const suitesDir = path.join(root, "tests", "fixtures", "markdown_it", "crossnote");

// The native binary under yo-out/<target>/bin/ (a Windows build names it
// markdown-yo.exe)
const yoOutDir = path.join(root, "yo-out");
const yoBin = fs.existsSync(yoOutDir)
  ? fs
      .readdirSync(yoOutDir)
      .filter((target) => !target.startsWith("wasm"))
      .flatMap((target) =>
        ["markdown-yo", "markdown-yo.exe"].map((name) =>
          path.join(yoOutDir, target, "bin", name),
        ),
      )
      .find((p) => fs.existsSync(p))
  : undefined;
if (!yoBin) {
  console.error("ERROR: Binary not found in yo-out/<target>/bin/markdown-yo\nRun `yo build` first.");
  process.exit(1);
}

const files = fs.existsSync(suitesDir)
  ? fs.readdirSync(suitesDir).filter((f) => f.endsWith(".txt")).sort()
  : [];
if (files.length === 0) {
  console.log(`⊘ no suites under ${path.relative(root, suitesDir)}`);
  process.exit(0);
}

function runYo(input, flags) {
  return execFileSync(yoBin, [...flags, "-"], {
    input,
    encoding: "utf8",
    timeout: 10000,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

let totalPassed = 0;
let totalFailed = 0;
const failedTests = [];

for (const file of files) {
  if (suiteFilter && !file.includes(suiteFilter)) continue;
  const text = fs.readFileSync(path.join(suitesDir, file), "utf8");
  const header = JSON.parse(text.slice(0, text.indexOf("\n")));
  const fixtures = parseFixtures(text.slice(text.indexOf("\n") + 1));
  let passed = 0;
  let failed = 0;
  for (const fix of fixtures) {
    let output;
    try {
      output = runYo(fix.input, header.yo || []);
    } catch (e) {
      output = `[ERROR: ${e.message.split("\n")[0]}]`;
    }
    if (output === fix.expected) {
      passed++;
      if (verbose) console.log(`  ✓ ${fix.title}`);
    } else {
      failed++;
      failedTests.push({ suite: file, title: fix.title, expected: fix.expected, got: output });
      if (verbose) {
        console.log(`  ✗ ${fix.title}`);
        console.log(`    Expected: ${fix.expected.trim().split("\n").slice(0, 3).join("\n    ")}`);
        console.log(`    Got:      ${output.trim().split("\n").slice(0, 3).join("\n    ")}`);
      }
    }
  }
  totalPassed += passed;
  totalFailed += failed;
  console.log(`${failed ? "✗" : "✓"} ${file}: ${passed} passed, ${failed} failed (${fixtures.length} total)`);
}

console.log(`\n${"═".repeat(60)}`);
console.log(`Total: ${totalPassed} passed, ${totalFailed} failed`);

if (failedTests.length > 0 && !verbose) {
  console.log(`\nFirst ${Math.min(5, failedTests.length)} failures:`);
  for (const f of failedTests.slice(0, 5)) {
    console.log(`  [${f.suite}] ${f.title}`);
    console.log(`    Expected: ${f.expected.trim().split("\n")[0]}`);
    console.log(`    Got:      ${f.got.trim().split("\n")[0]}`);
  }
}

process.exit(totalFailed > 0 ? 1 : 0);
