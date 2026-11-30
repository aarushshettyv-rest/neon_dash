# ndcl-to-js

Convert Neon Dash custom level (`.ndcl`) files into JavaScript so they can be
loaded by the game as built-in levels.

## Install

```sh
npm install ndcl
# or run directly from a clone:
node ndcl/bin/ndcl.js level.ndcl -o level.js
```

## CLI

```sh
ndcl <input.ndcl> [options]
```

| Option | Description |
| --- | --- |
| `-o, --out <file>` | Output file (default: `<input>.js`) |
| `-g, --global <name>` | Browser global name (default: `NDCL_LEVEL`) |
| `-n, --name <name>` | Override the level name |
| `-m, --module <type>` | `global` (default), `esm`, or `cjs` |
| `-p, --pretty` | Pretty-print the embedded JSON |
| `-c, --comment <txt>` | Prepend a `//` comment header (bare `-c` for a default) |

### Examples

```sh
# Browser global used by the game
ndcl Demonic-Saw.ndcl -g DEMONIC_SAW_LEVEL -o demonic-saw.js

# ES module / CommonJS
ndcl level.ndcl -m esm -o level.mjs
ndcl level.ndcl -m cjs -o level.cjs
```

## API

```js
const { toJs, convert, validate } = require("ndcl");

// From parsed .ndcl JSON
const js = toJs(data, { global: "MY_LEVEL" });

// From raw file text
const js2 = convert(fs.readFileSync("level.ndcl", "utf8"), { pretty: true });
```

`toJs(data, opts)` options: `global`, `module` (`"esm"`/`"cjs"`), `name`,
`pretty`.

## Using a converted level in Neon Dash

1. Generate the JS file (see above).
2. Add a `<script src="your-level.js"></script>` tag before `game.js` in
   `index.html`.
3. In `makeLevels()` (game.js), compile it:

```js
const lv = compileEditor(window.YOUR_LEVEL.objs, window.YOUR_LEVEL.name);
built.push(lv);
```

For the desktop app, also add the generated `.js` file to the copy list in
`desktop/build.bat`.
