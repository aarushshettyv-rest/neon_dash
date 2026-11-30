#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { convert } = require("../index.js");

function usage() {
  console.log(`Usage: ndcl <input.ndcl> [options]

Options:
  -o, --out <file>     Output file (default: <input>.js)
  -g, --global <name>  Browser global name (default: NDCL_LEVEL)
  -n, --name <name>    Override the level name
  -m, --module <type>  Output module format: global (default) | esm | cjs
  -p, --pretty         Pretty-print the embedded JSON
  -c, --comment <txt>  Prepend a // comment header (or bare -c for a default)
  -h, --help           Show this help
`);
}

function main(argv) {
  const args = argv.slice(2);
  let input = null;
  const opts = {};

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-h" || a === "--help") {
      usage();
      return 0;
    } else if (a === "-o" || a === "--out") {
      opts.out = args[++i];
    } else if (a === "-g" || a === "--global") {
      opts.global = args[++i];
    } else if (a === "-n" || a === "--name") {
      opts.name = args[++i];
    } else if (a === "-m" || a === "--module") {
      opts.module = args[++i];
    } else if (a === "-p" || a === "--pretty") {
      opts.pretty = true;
    } else if (a === "-c" || a === "--comment") {
      const next = args[i + 1];
      opts.comment = next && !next.startsWith("-") ? args[++i] : true;
    } else if (!a.startsWith("-") && !input) {
      input = a;
    } else {
      console.error(`ndcl: unexpected argument "${a}"`);
      usage();
      return 1;
    }
  }

  if (!input) {
    usage();
    return 1;
  }
  if (opts.module && !["global", "esm", "cjs"].includes(opts.module)) {
    console.error(`ndcl: invalid module type "${opts.module}"`);
    return 1;
  }

  const text = fs.readFileSync(path.resolve(input), "utf8");
  const js = convert(text, {
    global: opts.global,
    name: opts.name,
    module: opts.module === "global" ? undefined : opts.module,
    pretty: opts.pretty,
    comment: opts.comment,
  });

  const out =
    opts.out ||
    path.join(
      path.dirname(path.resolve(input)),
      path.basename(input, path.extname(input)) + ".js"
    );
  fs.writeFileSync(out, js);
  console.log(`ndcl: wrote ${out}`);
  return 0;
}

process.exitCode = main(process.argv);
