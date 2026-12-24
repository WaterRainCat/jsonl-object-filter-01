// JSONL object filter (Node 22, plain JavaScript in a .ts file).
//
// Reads the only file in the input directory (/input/<id>.in, or
// $MAKEFUN_INPUT_DIR) and writes /output/<id>.out (or $MAKEFUN_OUTPUT_DIR).
//
// A line ends at an LF byte (0x0A) and nowhere else: a CR is a byte of its
// line, so a CRLF-terminated passing line is written with its CR and then
// one LF. A last line with no LF is still a line; a file ending in LF has
// no extra line after it; an empty file has no lines.
//
// A line passes when the whole line parses per RFC 8259 as a single JSON
// value whose top level is an object. Passing lines are written byte for
// byte as read (never re-serialized), each followed by exactly one LF.
// Everything else (arrays, strings, numbers, true/false/null, malformed
// JSON, blank or whitespace-only lines) is dropped. The output file is
// always written, even when nothing passes.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

const LF = 0x0a;
const LF_BUFFER = Buffer.from([LF]);
const SPACE = 0x20;
const TAB = 0x09;
const CR = 0x0d;
const LBRACE = 0x7b; // {
const RBRACE = 0x7d; // }

function main() {
  const names = readdirSync(inputDir)
    .filter((name) => name.endsWith(".in"))
    .sort();
  // The kit provides exactly one input file; with none there is no id to
  // name an output after, so there is nothing to write.
  if (names.length === 0) return;

  const inputName = names[0];
  const id = inputName.slice(0, -".in".length);
  const data = readFileSync(join(inputDir, inputName));

  const kept = [];
  let keptBytes = 0;
  let start = 0;
  while (start < data.length) {
    let end = data.indexOf(LF, start);
    if (end === -1) end = data.length;
    const line = data.subarray(start, end);
    if (isJsonObjectLine(line)) {
      kept.push(line, LF_BUFFER);
      keptBytes += line.length + 1; // line bytes plus its LF
    }
    start = end + 1;
  }

  mkdirSync(outputDir, { recursive: true });
  // Passing the total length spares Buffer.concat a second pass to sum it.
  writeFileSync(join(outputDir, id + ".out"), Buffer.concat(kept, keptBytes));
}

// The line is a JSON object exactly when, after optional JSON whitespace
// (space 0x20, tab 0x09, CR 0x0D; LF cannot occur inside a line), it begins
// with "{" and the whole line parses as one JSON value. JSON.parse accepts
// exactly the RFC 8259 grammar: it rejects other whitespace characters
// (NBSP, form feed, U+2028, NUL) beside or inside the value, raw control
// characters and unknown escapes in strings, malformed numbers, trailing
// commas, a second value, and anything after the object; it accepts
// duplicate keys, empty keys, "__proto__", huge/exponent numbers, and
// escaped lone surrogate halves. A value that starts with "{" and parses
// is necessarily an object (never an array or null).
function isJsonObjectLine(line) {
  let i = 0;
  while (i < line.length) {
    const b = line[i];
    if (b === SPACE || b === TAB || b === CR) {
      i++;
    } else {
      break;
    }
  }
  if (i >= line.length || line[i] !== LBRACE) return false;
  // Cheap tail pre-check before decoding/parsing the whole line: a JSON
  // object must end with "}" once trailing JSON whitespace (which includes
  // a CR kept from a CRLF ending) is skipped. This rejects trailing
  // garbage such as `{"a":1} x` without a UTF-8 decode or a parse.
  let j = line.length - 1;
  while (j > i) {
    const b = line[j];
    if (b === SPACE || b === TAB || b === CR) {
      j--;
    } else {
      break;
    }
  }
  if (line[j] !== RBRACE) return false;
  try {
    // Starts with "{" and parses as one value, so it is necessarily an
    // object (never an array or null); no further shape check is needed.
    JSON.parse(line.toString("utf8"));
    return true;
  } catch {
    return false;
  }
}

main();
