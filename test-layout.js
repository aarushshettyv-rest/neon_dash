// Headless layout checker: loads game.js with DOM stubs and verifies
// menu button hitboxes never overlap or leave the screen.
"use strict";
const fs = require("fs");

function makeCtx() {
  const grad = { addColorStop() {} };
  const target = { canvas: null };
  return new Proxy(target, {
    get(t, p) {
      if (p === "createLinearGradient" || p === "createRadialGradient" || p === "createPattern")
        return () => grad;
      if (p === "measureText") return () => ({ width: 60 });
      if (p === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
      if (p === "canvas") return t.canvas;
      if (p in t) return t[p];
      return () => {};
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}

function makeEl(id) {
  const el = {
    id,
    style: {},
    dataset: {},
    hidden: false,
    textContent: "",
    innerHTML: "",
    value: "",
    width: 0,
    height: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild() {}, removeChild() {}, addEventListener() {}, removeEventListener() {},
    setAttribute() {}, getAttribute: () => null, removeAttribute() {},
    querySelector: () => makeEl("q"), querySelectorAll: () => [],
    getContext: () => ctxStub,
    focus() {}, click() {}, showModal() {}, close() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  };
  return el;
}

const ctxStub = makeCtx();
const elements = {};
const storage = new Map();

const canvasEl = makeEl("c");
canvasEl.getContext = () => ctxStub;

const documentStub = {
  getElementById(id) {
    if (id === "c") return canvasEl;
    if (!elements[id]) elements[id] = makeEl(id);
    return elements[id];
  },
  createElement: () => makeEl("dyn"),
  addEventListener() {},
  removeEventListener() {},
  fullscreenElement: null,
  exitFullscreen() {},
  hidden: false,
  body: makeEl("body"),
  documentElement: makeEl("html"),
};

const winListeners = {};
const windowStub = {
  innerWidth: 800,
  innerHeight: 600,
  devicePixelRatio: 2,
  location: { search: "", hostname: "localhost", origin: "http://localhost", href: "http://localhost/" },
  addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
  removeEventListener() {},
  matchMedia: undefined,
  localStorage: undefined,
  prompt: () => null,
  alert: () => {},
  confirm: () => true,
  AudioContext: undefined,
  webkitAudioContext: undefined,
  requestAnimationFrame: () => 0,
  cancelAnimationFrame() {},
  chrome: undefined,
  supabase: undefined,
  GD_SUPABASE_CONFIG: undefined,
  __freeze: true,
};

global.window = windowStub;
global.document = documentStub;
global.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
};
try { Object.defineProperty(globalThis, "navigator", { value: { userAgent: "test" }, configurable: true }); } catch (e) {}
global.performance = { now: () => Date.now() };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};

const coarse = process.argv.includes("--coarse");
global.matchMedia = (q) => ({
  matches: coarse ? String(q).includes("coarse") : false,
  media: q,
  addEventListener() {}, addListener() {},
});
windowStub.matchMedia = global.matchMedia;

const code =
  fs.readFileSync("demonic-saw.js", "utf8") +
  "\n" +
  fs.readFileSync("game.js", "utf8");
const hook = `
;globalThis.__G = {
  setWH(w, h) { W = w; H = h; groundY = Math.floor(H * GROUND_RATIO); },
  draw() { drawMenu(); },
  setScreen(s) { menuScreen = s; menuAnimScreen = ""; menuAnimStart = 0; },
  get screen() { return menuScreen; },
  get btns() { return menuBtns; },
  get editorLevels() { return editorLevels; },
  get levels() { return levels; },
  editorGeom() { return editorToolGeom(); },
  editorBar() { return editorBarH(); },
  editorTop() { return editorTopH(); },
  headerButtons() { return editorHeaderButtons(); },
  landscape() { return landscapePhone(); },
};`;
eval(code + hook);

const G = globalThis.__G;

const SIZES = [
  [390, 844, "portrait phone"],
  [360, 640, "small portrait phone"],
  [768, 1024, "portrait tablet"],
  [844, 390, "landscape phone"],
  [932, 430, "large landscape phone"],
  [740, 360, "small landscape phone"],
  [667, 375, "iPhone SE landscape"],
  [1194, 834, "landscape tablet"],
  [1440, 900, "desktop"],
  [900, 500, "short desktop window"],
];
const SCREENS = ["main", "levels", "leaderboard", "settings", "account", "community"];

let failures = 0;
function overlap(a, b) {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 1 && oy > 1 ? { ox, oy } : null;
}

for (const [w, h, label] of SIZES) {
  G.setWH(w, h);
  for (const screen of SCREENS) {
    G.setScreen(screen);
    G.draw();
    const btns = G.btns;
    const problems = [];
    for (const b of btns) {
      if (b.x < -1 || b.y < -1 || b.x + b.w > w + 1 || b.y + b.h > h + 1)
        problems.push(`btn act=${b.act} out of bounds (${b.x.toFixed(0)},${b.y.toFixed(0)} ${b.w.toFixed(0)}x${b.h.toFixed(0)})`);
    }
    for (let i = 0; i < btns.length; i++)
      for (let j = i + 1; j < btns.length; j++) {
        const o = overlap(btns[i], btns[j]);
        if (o) problems.push(`btn act=${btns[i].act} overlaps act=${btns[j].act} by ${o.ox.toFixed(0)}x${o.oy.toFixed(0)}`);
      }
    const tiny = btns.filter((b) => b.w < 30 || b.h < 26);
    for (const b of tiny) problems.push(`btn act=${b.act} tiny ${b.w.toFixed(0)}x${b.h.toFixed(0)}`);
    if (problems.length) {
      failures++;
      console.log(`FAIL ${label} ${w}x${h} [${screen}] landscape=${G.landscape()}`);
      problems.forEach((p) => console.log("   " + p));
    }
  }
}

// Editor geometry sanity across sizes
for (const [w, h, label] of SIZES) {
  G.setWH(w, h);
  const g = G.editorGeom();
  const top = h - 6 - g.rows * (g.h + g.gap);
  const bar = G.editorBar();
  const topH = G.editorTop();
  const hdr = G.headerButtons();
  const probs = [];
  if (top < topH) probs.push(`tools top ${top.toFixed(0)} < header ${topH}`);
  if (h - bar > h) probs.push("bar overflow");
  // header buttons may visually overflow the translucent bar; check they stay on screen
  for (const b of hdr)
    if (b.y < 0 || b.y + b.h > h + 1) probs.push(`header btn ${b.id} off screen`);
  // single row check: tools shouldn't exceed width
  const rightEdge = g.pad + g.cols * g.w + (g.cols - 1) * g.gap;
  if (rightEdge > w + 1) probs.push(`tools overflow width ${rightEdge.toFixed(0)} > ${w}`);
  if (g.w < 30) probs.push(`tool width tiny ${g.w}`);
  if (probs.length) {
    failures++;
    console.log(`FAIL editor ${label} ${w}x${h} landscape=${G.landscape()} geom=${JSON.stringify(g)} bar=${bar} top=${topH}`);
    probs.forEach((p) => console.log("   " + p));
  } else {
    console.log(`ok   editor ${label} ${w}x${h} landscape=${G.landscape()} tools=${g.cols}x${g.rows} ${g.w}x${g.h} bar=${bar} top=${topH}`);
  }
}

console.log(failures ? `\n${failures} FAILURES` : "\nALL PASS");
process.exit(failures ? 1 : 0);
