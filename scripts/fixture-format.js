// The fixture format of scripts/run_fixture_tests.js and
// scripts/run_crossnote_fixture_tests.js.
//
// A fixture file is a sequence of cases separated by blank lines:
//
//   title line(s)
//   .
//   input markdown
//   .
//   expected html
//   .
//
// A line that is exactly `.` ends a section, so no section can contain one.
// The sections are read verbatim, each ending in a newline. crossnote's fence
// renderer ends its output without a newline; diff(1)'s notation records that
// in the expected section:
//
//   </pre>
//   \ No newline at end of output
//   .

const NO_EOL = "\\ No newline at end of output";

// Read a section: its lines up to the next `.`, joined with a newline.
function readSection(lines, state) {
  const out = [];
  while (state.i < lines.length && lines[state.i] !== ".") out.push(lines[state.i++]);
  state.i++; // the closing `.`
  if (out.length && out[out.length - 1] === NO_EOL) {
    out.pop();
    return out.join("\n");
  }
  return out.join("\n") + "\n";
}

// Every case of `content`, as `{ title, input, expected }`.
function parseFixtures(content) {
  const lines = content.split("\n");
  const fixtures = [];
  const state = { i: 0 };
  while (state.i < lines.length) {
    if (lines[state.i].trim() === "") {
      state.i++;
      continue;
    }
    const title = [];
    while (state.i < lines.length && lines[state.i].trim() !== ".") {
      title.push(lines[state.i++].trim());
    }
    if (state.i >= lines.length) break;
    state.i++; // the `.` after the title
    const input = readSection(lines, state);
    if (state.i >= lines.length) break;
    const expected = readSection(lines, state);
    fixtures.push({ title: title.join(" "), input, expected });
  }
  return fixtures;
}

module.exports = { NO_EOL, parseFixtures };
