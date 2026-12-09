// Headless layout checker: loads game.js with DOM stubs and verifies
// menu button hitboxes never overlap or leave the screen.
"use strict";
const fs = require("fs");
const ctxCalls = {};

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
      if (p === "moveTo" || p === "lineTo" || p === "arc") {
        return () => { ctxCalls[p] = (ctxCalls[p] || 0) + 1; };
      }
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
    focus() {}, click() {}, showModal() {}, close() {}, reset() {},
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
  fs.readFileSync("replay-format.js", "utf8") +
  "\n" +
  fs.readFileSync("demonic-saw.js", "utf8") +
  "\n" +
  fs.readFileSync("game.js", "utf8");
const hook = `
;globalThis.__G = {
  setWH(w, h) {
    W = viewportWidth = w;
    H = viewportHeight = h;
    screenScale = 1;
    groundY = Math.floor(H * GROUND_RATIO);
  },
  resizeTo(w, h) {
    window.innerWidth = w;
    window.innerHeight = h;
    resize();
    return { width: W, height: H, groundY, scale: screenScale };
  },
  worldPoint(x, y) { return worldPoint(x, y); },
  draw() { drawMenu(); },
  setScreen(s) { menuScreen = s; menuAnimScreen = ""; menuAnimStart = 0; },
  get screen() { return menuScreen; },
  get btns() { return menuBtns; },
  get editorLevels() { return editorLevels; },
  get levels() { return levels; },
  get gameState() { return gameState; },
  builtLevelNames() { return makeLevels().map((level) => level.name); },
  setOAuthClient(client) { supabaseClient = client; },
  setAuthUser(user) { authUser = user; },
  signInWithGoogle() { return signInWithGoogle(); },
  signInWithPasskey(token) { return signInWithPasskey(token); },
  openPasskeyAuth() { openPasskeyAuth(); },
  openEmailAuth(mode) { openEmailAuth(mode); },
  setDiscordActivity(value) { window.location.search = value ? "?frame_id=test" : ""; },
  setMenuSelection(value) { menuSel = value; },
  accountMenuActions() { return accountMenuActions(); },
  runAccountMenuAction(actionId) { runAccountMenuAction(actionId); },
  menuAction() { menuAction(); },
  gameplayZoom() { return landscapeGameplayZoom(); },
  isCoarsePointer() { return coarsePointer; },
  startLevel(index) { startLevel(index); },
  drawCosmeticTest(style) {
    gameState = "playing";
    P.x = 100;
    P.y = 100;
    P.isShip = style === "kunai";
    P.dead = false;
    P.rot = 0;
    P.sizeScale = 1;
    cameraX = 0;
    playerShipData = style === "kunai" ? { style: "kunai", color: "#c7e4ff" } : null;
    playerTrailData = style === "shuriken" ? { style: "shuriken", color: "#a66bff" } : null;
    trail = Array.from({ length: 6 }, (_, index) => ({
      x: 90 - index * 10,
      y: 120,
      life: 0.9 - index * 0.1,
      rot: 0,
      ship: style === "kunai",
    }));
    const before = { ...ctxCalls };
    drawPlayer();
    return {
      arcs: (ctxCalls.arc || 0) - (before.arc || 0),
      lines: (ctxCalls.lineTo || 0) - (before.lineTo || 0),
    };
  },
  setMenuPointer(point) { menuPointer = point; },
  pointerOver(x, y, w, h) { return isMenuPointerOver(x, y, w, h); },
  captureReplayTest({ practice, editor, jump, accelerate, brake }) {
    currentLevelIdx = 0;
    practiceMode = practice;
    editorTesting = editor;
    inputHeld = jump;
    for (const key of Object.keys(heldKeys)) delete heldKeys[key];
    if (accelerate) heldKeys.ArrowRight = true;
    if (brake) heldKeys.ArrowLeft = true;
    beginRankedReplay();
    recordRankedReplayFrame();
    const result = finishRankedReplay();
    practiceMode = false;
    editorTesting = false;
    inputHeld = false;
    for (const key of Object.keys(heldKeys)) delete heldKeys[key];
    return result;
  },
  editorGeom() { return editorToolGeom(); },
  editorBar() { return editorBarH(); },
  editorTop() { return editorTopH(); },
  headerButtons() { return editorHeaderButtons(); },
  landscape() { return landscapePhone(); },
};`;
eval(code + hook);

const G = globalThis.__G;
if (!G.builtLevelNames().includes("Demonic-Saw")) {
  console.log("FAIL Demonic-Saw is missing from built-in levels");
  process.exitCode = 1;
} else {
  console.log("ok Demonic-Saw is included in built-in levels");
}

const googleOAuthCalls = [];
let passkeySignInCalls = 0;
let passkeyCaptchaToken = "";
G.setOAuthClient({
  auth: {
    signInWithOAuth(options) {
      googleOAuthCalls.push(options);
      return Promise.resolve({ error: null });
    },
    async signInWithPasskey(credentials) {
      passkeySignInCalls += 1;
      passkeyCaptchaToken = credentials.options.captchaToken;
      return { error: null };
    },
  },
});
G.signInWithGoogle();
if (
  googleOAuthCalls.length !== 1 ||
  googleOAuthCalls[0].provider !== "google" ||
  googleOAuthCalls[0].options.redirectTo !== "http://localhost"
) {
  console.log("FAIL Google sign-in starts Supabase OAuth with the current origin");
  process.exitCode = 1;
} else {
  console.log("ok Google sign-in starts Supabase OAuth with the current origin");
}
G.signInWithPasskey("test-captcha-token");
if (passkeySignInCalls !== 1 || passkeyCaptchaToken !== "test-captcha-token") {
  console.log("FAIL passkey sign-in does not pass hCaptcha to Supabase Auth");
  process.exitCode = 1;
} else {
  console.log("ok passkey sign-in passes hCaptcha to Supabase Auth");
}
let passkeyCaptchaOptions = null;
windowStub.GD_SUPABASE_CONFIG = { captchaSiteKey: "test-site-key" };
windowStub.hcaptcha = {
  render(_container, options) {
    passkeyCaptchaOptions = options;
    return 7;
  },
  reset() {},
};
G.openPasskeyAuth();
if (
  !elements["auth-email"].hidden ||
  !elements["auth-password"].hidden ||
  elements["auth-email"].required ||
  elements["auth-password"].required ||
  !passkeyCaptchaOptions
) {
  console.log("FAIL passkey sign-in does not show CAPTCHA-only prompt");
  process.exitCode = 1;
} else {
  passkeyCaptchaOptions.callback("verified-test-token");
  if (elements["auth-submit"].disabled) {
    console.log("FAIL successful CAPTCHA does not enable passkey continuation");
    process.exitCode = 1;
  } else {
    console.log("ok passkey sign-in requires an hCaptcha challenge");
  }
}
G.openEmailAuth("signin");
if (
  elements["auth-email"].hidden ||
  elements["auth-password"].hidden ||
  !elements["auth-email"].required ||
  !elements["auth-password"].required
) {
  console.log("FAIL email sign-in fields were not restored after passkey prompt");
  process.exitCode = 1;
}

G.setDiscordActivity(true);
const activityActions = G.accountMenuActions().map((action) => action.id);
if (
  activityActions.includes("discord-signin") ||
  activityActions.includes("google-signin") ||
  !activityActions.includes("uuid-signin")
) {
  console.log("FAIL Discord Activity account menu exposes unavailable OAuth or omits UUID sign-in");
  process.exitCode = 1;
} else {
  console.log("ok Discord Activity account menu uses UUID sign-in instead of OAuth");
}
G.setScreen("account");
G.draw();
if (G.btns.length !== activityActions.length || G.btns.some((button, index) => button.act !== index)) {
  console.log("FAIL Discord Activity account menu button indices do not match actions");
  process.exitCode = 1;
}
G.setMenuSelection(activityActions.indexOf("uuid-signin"));
G.menuAction();
if (
  elements["auth-modal"].hidden ||
  elements["auth-email"].type !== "text" ||
  elements["auth-identifier-label"].textContent !== "Account UUID" ||
  elements["auth-hint"].textContent.indexOf("password") === -1
) {
  console.log("FAIL UUID sign-in form does not request UUID and existing password");
  process.exitCode = 1;
} else {
  console.log("ok UUID sign-in requires the account password");
}
G.setDiscordActivity(false);
const browserActions = G.accountMenuActions().map((action) => action.id);
if (
  !browserActions.includes("discord-signin") ||
  !browserActions.includes("google-signin") ||
  !browserActions.includes("passkey-signin")
) {
  console.log("FAIL provider sign-in options disappeared from regular browser");
  process.exitCode = 1;
} else {
  console.log("ok OAuth options remain available outside Discord Activity");
}
G.setAuthUser({ id: "00000000-0000-0000-0000-000000000001" });
const signedBrowserActions = G.accountMenuActions().map((action) => action.id);
if (!signedBrowserActions.includes("copy-uuid") || !signedBrowserActions.includes("delete-account")) {
  console.log("FAIL signed-in account menu omits account management actions");
  process.exitCode = 1;
} else {
  console.log("ok signed-in account menu exposes account UUID");
}
G.setDiscordActivity(true);
const signedActivityActions = G.accountMenuActions().map((action) => action.id);
if (
  signedActivityActions.includes("uuid-signin") ||
  signedActivityActions.includes("discord-signin") ||
  signedActivityActions.includes("delete-account") ||
  !signedActivityActions.includes("copy-uuid")
) {
  console.log("FAIL signed-in Activity account actions are inconsistent");
  process.exitCode = 1;
} else {
  console.log("ok signed-in Discord Activity can retrieve account UUID");
}
G.setAuthUser(null);
G.setDiscordActivity(false);

G.setScreen("main");
G.setMenuPointer({ x: 100, y: 100 });
if (!G.pointerOver(50, 50, 100, 100)) {
  console.log("FAIL canvas menu pointer hover hit test");
  process.exitCode = 1;
} else {
  console.log("ok canvas menu hover hit testing");
}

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

let failures = 0;
const captured = G.captureReplayTest({
  practice: false,
  editor: false,
  jump: true,
  accelerate: true,
  brake: true,
});
if (
  !captured ||
  !windowStub.NDReplayFormat.isValid(captured) ||
  captured.initialJumpHeld !== true ||
  captured.frames !== 1 ||
  captured.runs[0][0] !== 7
) {
  console.log("FAIL ranked replay captures per-frame inputs");
  failures++;
} else console.log("ok ranked replay captures per-frame inputs");

for (const mode of [
  { practice: true, editor: false },
  { practice: false, editor: true },
]) {
  const excluded = G.captureReplayTest({
    ...mode,
    jump: true,
    accelerate: false,
    brake: false,
  });
  if (excluded !== null) {
    console.log("FAIL practice/editor run excluded from ranked replay");
    failures++;
    break;
  }
}
if (failures === 0) console.log("ok practice/editor runs excluded from ranked replay");

for (const [w, h, label] of SIZES) {
  const viewport = G.resizeTo(w, h);
  const point = G.worldPoint(100 * viewport.scale, 200 * viewport.scale);
  if (viewport.height !== 720 || viewport.groundY !== 561 ||
      Math.abs(point.x - 100) > 0.001 || Math.abs(point.y - 200) > 0.001) {
    console.log(`FAIL ${label} fixed world geometry`);
    failures++;
  } else console.log(`ok fixed world ${label} ${w}x${h}`);
}

const SCREENS = ["main", "levels", "leaderboard", "settings", "account", "community"];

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

G.resizeTo(844, 390);
if (G.isCoarsePointer() && G.gameplayZoom() <= 1) {
  failures++;
  console.log("FAIL mobile landscape gameplay is not zoomed in");
} else if (G.isCoarsePointer()) {
  console.log("ok mobile landscape gameplay zoom");
} else if (G.gameplayZoom() !== 1) {
  failures++;
  console.log("FAIL gameplay zoom changed on non-touch landscape");
}
G.resizeTo(1440, 900);
if (G.gameplayZoom() !== 1) {
  failures++;
  console.log("FAIL gameplay zoom changed outside mobile landscape");
}

G.startLevel(1);
if (G.gameState !== "playing") {
  failures++;
  console.log("FAIL built-in levels remain accessible without completing earlier levels");
} else {
  console.log("ok built-in levels remain accessible without completing earlier levels");
}

const kunaiDraw = G.drawCosmeticTest("kunai");
if (kunaiDraw.arcs < 1 || kunaiDraw.lines < 6) {
  failures++;
  console.log("FAIL Kunai ship cosmetic renders its blade and handle");
} else console.log("ok Kunai ship cosmetic renders its blade and handle");
const shurikenDraw = G.drawCosmeticTest("shuriken");
if (shurikenDraw.lines < 14) {
  failures++;
  console.log("FAIL Shuriken trail cosmetic renders spinning trail shapes");
} else console.log("ok Shuriken trail cosmetic renders spinning trail shapes");

console.log(failures ? `\n${failures} FAILURES` : "\nALL PASS");
process.exit(failures ? 1 : 0);
