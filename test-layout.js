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
    appendChild() {}, removeChild() {}, replaceChildren() {}, addEventListener() {}, removeEventListener() {},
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
  menuClickAt(x, y) { menuClickAt(x, y); },
  setScreen(s) { menuScreen = s; menuAnimScreen = ""; menuAnimStart = 0; },
  get screen() { return menuScreen; },
  get btns() { return menuBtns; },
  get editorLevels() { return editorLevels; },
  get levels() { return levels; },
  get gameState() { return gameState; },
  builtLevelNames() { return makeLevels().map((level) => level.name); },
  builtLevelDetails() {
    return makeLevels().map((level) => ({
      name: level.name,
      category: levelCategoryOf(level),
      speedScale: level.speedScale || 1,
      groundY,
      maxJumpHeight: (JUMP_VEL * JUMP_VEL) / (2 * GRAVITY),
      playerSize: PS,
      coins: level.obs
        .filter((obstacle) => obstacle.type === "coin")
        .map(({ id, x, y }) => ({ id, x, y })),
      platforms: level.obs
        .filter((obstacle) => obstacle.type === "plat")
        .map(({ x, y, w }) => ({ x, y, w })),
      coinCount: level.obs.filter((obstacle) => obstacle.type === "coin").length,
      obstacleTypes: Array.from(new Set(level.obs.map((obstacle) => obstacle.type))),
      speedZones: level.obs.filter((obstacle) => obstacle.type === "speedP").length,
    }));
  },
  levelMovementTest(levelIndex) {
    levelData = makeLevels()[levelIndex];
    gameState = "playing";
    raceMode = false;
    P.x = 250;
    P.y = groundY - PS;
    P.speed = BASE_SPEED;
    P.grounded = true;
    P.dead = false;
    P.done = false;
    inputHeld = false;
    _inputWasDown = false;
    update();
    gameState = "menu";
    return P.x - 250;
  },
  levelMenuEntries() {
    return levelMenuEntries().map(({ level, levelIndex, customIndex }) => ({
      name: level.name,
      category: levelCategoryOf(level),
      levelIndex,
      customIndex,
    }));
  },
  setLevelCategory(category) { setLevelCategory(category); },
  raceBotPace() { return { ...RACE_BOT_PACE }; },
  setOAuthClient(client) { supabaseClient = client; },
  setAuthUser(user) { authUser = user; },
  setAuthAvailability(config, library) {
    window.GD_SUPABASE_CONFIG = config;
    window.supabase = library;
    supabaseClient = null;
  },
  supabaseUnavailableMessage() { return supabaseUnavailableMessage(); },
  accountMessage() { return accountMessage; },
  signInWithGoogle() { return signInWithGoogle(); },
  signInWithPasskey(token) { return signInWithPasskey(token); },
  openPasskeyAuth() { openPasskeyAuth(); },
  openEmailAuth(mode) { openEmailAuth(mode); },
  setDiscordActivity(value) { window.location.search = value ? "?frame_id=test" : ""; },
  setMenuSelection(value) { menuSel = value; },
  accountMenuActions() { return accountMenuActions(); },
  runAccountMenuAction(actionId) { runAccountMenuAction(actionId); },
  menuAction() { menuAction(); },
  normalizeRaceCode(value) { return normalizeRaceCode(value); },
  connectRaceRoom(code, host, levelIndex) { return connectRaceRoom(code, host, levelIndex); },
  startRaceFromLobby() { return startRaceFromLobby(); },
  leaveRaceRoom() { return leaveRaceRoom(); },
  raceState() { return { active: raceMode, startAt: raceStartAtMs, level: raceLevelIndex, host: raceIsHost, players: racePlayers.size, winner: raceWinnerId, winnerName: raceWinnerName }; },
  raceBotState() {
    return {
      startAt: raceBotStartAtMs,
      count: raceBots.length,
      bots: raceBots.map(({ userId, name, progress, done, dead, respawnFrames, penaltyMs, x, startX, y, speed, paceScale, isShip, deaths, jumps, collisions, lastJumpX, lastJumpTargetX }) => ({
        userId,
        name,
        progress,
        done,
        dead,
        respawnFrames,
        penaltyMs,
        x,
        startX,
        y,
        speed,
        paceScale,
        isShip,
        deaths,
        jumps,
        collisions,
        lastJumpX,
        lastJumpTargetX,
      })),
    };
  },
  startSoloBotRace() { startSoloBotRace(); },
  setRaceBotTestLevel(obstacles, length) { levelData = { len: length, obs: obstacles }; },
  advanceRaceBots(timestamp) { updateRaceBots(timestamp); },
  racePowerState() {
    return {
      cosmetics: racePowerCosmetics().map((power) => power.cosmeticId),
      slowUntil: raceEnemySlowUntilMs,
      cooldowns: Object.fromEntries(racePowerCooldowns),
      pending: Array.from(racePowerPending),
      effect: racePowerFx && racePowerFx.type,
      controls: RACE_POWER_DEFINITIONS.map(({ category, keyLabel }) => ({ category, keyLabel })),
    };
  },
  setRaceCosmetic(kind) {
    const kinds = Array.isArray(kind) ? kind : [kind];
    const matches = (id, alias) => kinds.includes(id) || kinds.includes(alias);
    playerShipItem = matches("ship_kunai", "kunai") ? "ship_kunai" : null;
    playerShipData = playerShipItem ? { style: "kunai", color: "#ff643d" } : null;
    playerTrailItem = matches("trail_shuriken", "shuriken") ? "trail_shuriken" : null;
    playerTrailData = playerTrailItem ? { style: "shuriken", color: "#ff643d" } : null;
    const gradientIds = [
      ["gradient_sunset", "sunset"],
      ["gradient_aurora", "aurora"],
      ["gradient_deep_space", "deep_space"],
      ["gradient_toxic_bloom", "toxic"],
      ["gradient_candy_neon", "candy"],
    ];
    const effectIds = [
      "effect_pulse",
      "effect_spark",
      "effect_crimson_pulse",
      "effect_violet_spark",
      "effect_mint_spark",
      "effect_power_surge",
    ];
    const selectedGradient = gradientIds.find(([id, alias]) => matches(id, alias));
    playerGradientItem = selectedGradient ? selectedGradient[0] : null;
    playerGradientData = playerGradientItem
      ? { from: "#20f5ad", to: "#738cff" }
      : null;
    playerEffectItem = effectIds.find((id) => kinds.includes(id)) || null;
    playerEffectData = playerEffectItem ? { style: "pulse", color: "#44ddff" } : null;
  },
  activateRacePower(id) { return activateRacePower(id); },
  markRaceStarted() { raceStartAtMs = 0; raceStartedAtMs = Date.now(); gameState = "playing"; P.dead = false; P.done = false; },
  setRacePlayerPosition(x, y) { P.x = x; P.y = y; },
  drawRacePowerEffect() { drawRacePowerEffect(); },
  setRaceClient(client, user) { supabaseClient = client; authUser = user; },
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
  drawPowerCosmeticTest(active) {
    gameState = "playing";
    P.x = 100;
    P.y = 100;
    P.isShip = false;
    P.dead = false;
    P.rot = 0;
    P.sizeScale = 1;
    P.sizeFrames = active ? 60 : 0;
    P.gravityFrames = 0;
    P.slowTimeFrames = 0;
    P.momentumFrames = 0;
    P.extraJumps = 0;
    cameraX = 0;
    playerEffectData = { style: "power", color: "#ff8b38" };
    trail = [];
    const before = ctxCalls.arc || 0;
    drawPlayer();
    return (ctxCalls.arc || 0) - before;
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
const amateurLevels = G.builtLevelDetails().filter((level) => level.category === "amateur");
if (
  amateurLevels.length !== 6 ||
  amateurLevels.some((level) =>
    level.obstacleTypes.includes("gap") ||
    level.obstacleTypes.includes("shipP") ||
    level.speedZones > 0 ||
    level.speedScale >= 1 ||
    level.coinCount !== 3
  )
) {
  console.log(`FAIL Amateur category contains six gentle levels without gaps, ship sections, or speed boosts: ${JSON.stringify(amateurLevels)}`);
  process.exitCode = 1;
} else console.log("ok Amateur category includes six gentle, steady-speed beginner levels");
const levelDetails = G.builtLevelDetails();
const hardIndex = levelDetails.findIndex((level) => level.category === "hard");
const midLevels = levelDetails.filter((level) => level.category === "mid");
const amateurIndex = levelDetails.findIndex((level) => level.category === "amateur");
const hardDistance = G.levelMovementTest(hardIndex);
const amateurDistance = G.levelMovementTest(amateurIndex);
if (Math.abs(amateurDistance / hardDistance - 0.78) > 0.001) {
  console.log("FAIL Amateur levels reduce the player's movement speed");
  process.exitCode = 1;
} else console.log("ok Amateur levels run 22% slower than Hard levels");
const distinctiveAmateurLevels = [
  ["Bounce Garden", "pad"],
  ["Cloud Steps", "plat"],
  ["Glow Trail", "orb"],
].every(([name, obstacle]) =>
  amateurLevels.some((level) => level.name === name && level.obstacleTypes.includes(obstacle))
);
if (!distinctiveAmateurLevels) {
  console.log(`FAIL new Amateur levels offer varied mechanics: ${JSON.stringify(amateurLevels)}`);
  process.exitCode = 1;
} else console.log("ok new Amateur levels add bounce pads, platforms, and orbs");
const platformCoinCases = [
  ["Cloud Steps", 1],
  ["Glow Trail", 2],
];
const platformCoinsAccessible = platformCoinCases.every(([levelName, coinId]) => {
  const level = amateurLevels.find((entry) => entry.name === levelName);
  if (!level) return false;
  const coin = level.coins.find((entry) => entry.id === coinId);
  if (!coin) return false;
  return level.platforms.some((platform) =>
    coin.x >= platform.x - level.playerSize / 2 &&
    coin.x <= platform.x + platform.w + level.playerSize / 2 &&
    level.groundY - platform.y <= level.maxJumpHeight - 10 &&
    Math.abs(coin.y - (platform.y - level.playerSize / 2)) < 34
  );
});
if (!platformCoinsAccessible) {
  console.log("FAIL Cloud Steps and Glow Trail platform coins are reachable by a normal jump");
  process.exitCode = 1;
} else console.log("ok Cloud Steps and Glow Trail platform coins are reachable by a normal jump");
if (
  midLevels.length !== 2 ||
  !midLevels.some((level) => level.name === "Neon Pulse") ||
  !midLevels.some((level) => level.name === "Rebound")
) {
  console.log(`FAIL Mid category contains the intended moderate built-in levels: ${JSON.stringify(midLevels)}`);
  process.exitCode = 1;
} else console.log("ok Mid category contains Neon Pulse and Rebound");
G.setLevelCategory("amateur");
const amateurEntries = G.levelMenuEntries();
if (amateurEntries.length !== amateurLevels.length || amateurEntries.some((entry) => entry.category !== "amateur")) {
  console.log("FAIL Amateur level selector filters to the beginner category");
  process.exitCode = 1;
} else console.log("ok Amateur level selector filters to beginner levels");
G.setLevelCategory("mid");
const midEntries = G.levelMenuEntries();
if (
  midEntries.length !== midLevels.length ||
  midEntries.some((entry) => entry.category !== "mid")
) {
  console.log("FAIL Mid level selector filters to the moderate category");
  process.exitCode = 1;
} else console.log("ok Mid level selector filters to moderate levels");
G.setScreen("levels");
G.draw();
const hardTab = G.btns.find((button) => button.act === 96);
const midTab = G.btns.find((button) => button.act === 94);
const amateurTab = G.btns.find((button) => button.act === 95);
if (!hardTab || !midTab || !amateurTab) {
  console.log("FAIL Hard, Mid, and Amateur level category tabs are visible");
  process.exitCode = 1;
} else {
  G.menuClickAt(midTab.x + midTab.w / 2, midTab.y + midTab.h / 2);
  if (G.levelMenuEntries().some((entry) => entry.category !== "mid")) {
    console.log("FAIL Mid category excludes levels from other categories");
    process.exitCode = 1;
  } else {
    G.draw();
    const refreshedHardTab = G.btns.find((button) => button.act === 96);
    G.menuClickAt(refreshedHardTab.x + refreshedHardTab.w / 2, refreshedHardTab.y + refreshedHardTab.h / 2);
    if (G.levelMenuEntries().some((entry) => entry.category !== "hard")) {
      console.log("FAIL Hard category excludes Mid and Amateur levels");
      process.exitCode = 1;
    } else {
      G.draw();
      const refreshedAmateurTab = G.btns.find((button) => button.act === 95);
      G.menuClickAt(refreshedAmateurTab.x + refreshedAmateurTab.w / 2, refreshedAmateurTab.y + refreshedAmateurTab.h / 2);
      if (G.levelMenuEntries().some((entry) => entry.category !== "amateur")) {
        console.log("FAIL Amateur category excludes Mid and Hard levels");
        process.exitCode = 1;
      } else console.log("ok Hard, Mid, and Amateur categories switch independently");
    }
  }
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

G.setAuthAvailability(
  { url: "https://project.supabase.co", anonKey: "publishable-test-key" },
  null
);
G.openEmailAuth("uuid");
if (!G.accountMessage().includes("Supabase library did not load")) {
  failures++;
  console.log("FAIL UUID login identifies an unloaded Supabase library");
} else console.log("ok UUID login reports the actual Supabase library issue");
G.setAuthAvailability(null, null);
if (!G.supabaseUnavailableMessage().includes("supabase-config.js")) {
  failures++;
  console.log("FAIL UUID login reports when Supabase configuration is missing");
} else console.log("ok UUID login distinguishes missing configuration");
const previousProtocol = window.location.protocol;
window.location.protocol = "file:";
if (!G.supabaseUnavailableMessage().includes("local HTTP server")) {
  failures++;
  console.log("FAIL UUID login explains that file URLs cannot initialize Supabase");
} else console.log("ok UUID login explains the local-file restriction");
window.location.protocol = previousProtocol;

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
const inactivePowerArcs = G.drawPowerCosmeticTest(false);
const activePowerArcs = G.drawPowerCosmeticTest(true);
if (activePowerArcs <= inactivePowerArcs + 5) {
  failures++;
  console.log("FAIL Power Surge cosmetic activates its aura only during a power-up");
} else console.log("ok Power Surge cosmetic activates its aura during a power-up");

if (
  G.normalizeRaceCode("ND-ABCD23") !== "ABCD23" ||
  G.normalizeRaceCode("abc01i") !== ""
) {
  failures++;
  console.log("FAIL race room codes normalize and reject ambiguous characters");
} else console.log("ok race room codes normalize and reject ambiguous characters");

const raceModal = document.getElementById("race-modal");
raceModal.hidden = true;
G.setScreen("main");
G.setMenuSelection(7);
G.menuAction();
if (
  raceModal.hidden ||
  document.getElementById("race-setup").hidden ||
  !document.getElementById("race-status").textContent.includes("Race solo against bots") ||
  !document.getElementById("race-create").disabled
) {
  failures++;
  console.log("FAIL race lobby offers solo bots without an account and gates online play");
} else {
  console.log("ok race lobby offers solo bots without an account and gates online play");
}
raceModal.hidden = true;

(async () => {
  document.getElementById("race-level").value = "0";
  document.getElementById("race-bot-count").value = "2";
  document.getElementById("race-bot-difficulty").value = "medium";
  G.startSoloBotRace();
  const soloRace = G.raceState();
  const soloBots = G.raceBotState();
  if (!soloRace.active || soloRace.level !== 0 || soloBots.count !== 2 || soloBots.startAt <= Date.now()) {
    failures++;
    console.log(`FAIL solo race starts with selected bots ${JSON.stringify({ soloRace, soloBots })}`);
  } else console.log("ok solo race starts with the selected CPU opponents");
  G.setRaceCosmetic("kunai");
  G.markRaceStarted();
  if (!(await G.activateRacePower("kunai_throw")) || G.raceBotState().bots[0].penaltyMs <= 0) {
    failures++;
    console.log("FAIL solo race power slows a CPU opponent");
  } else console.log("ok solo race powers can target CPU opponents");
  G.advanceRaceBots(soloBots.startAt + 120000);
  const completedBots = G.raceBotState();
  const botWinner = completedBots.bots.find((bot) => bot.userId === G.raceState().winner);
  if (
    completedBots.bots.some((bot) => !bot.done || bot.progress !== 100) ||
    !botWinner
  ) {
    failures++;
    console.log("FAIL CPU racers finish and announce the bot winner");
  } else console.log("ok CPU racers finish and announce the bot winner");
  let obstacleAwareBotsPass = true;
  const botPace = G.raceBotPace();
  if (!(botPace.easy < botPace.medium && botPace.medium < botPace.hard && botPace.hard >= 0.99)) {
    failures++;
    console.log(`FAIL CPU settings do not progress from Easy to Medium to near-accurate Hard: ${JSON.stringify(botPace)}`);
  } else console.log("ok CPU difficulties have clearly separated Easy, Medium, and near-accurate Hard pacing");
  const builtLevelDetails = G.builtLevelDetails();
  for (let levelIndex = 0; levelIndex < builtLevelDetails.length; levelIndex++) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      document.getElementById("race-level").value = String(levelIndex);
      document.getElementById("race-bot-count").value = "3";
      document.getElementById("race-bot-difficulty").value = difficulty;
      G.startSoloBotRace();
      const bots = G.raceBotState();
      if (bots.bots.some((bot) => bot.paceScale !== botPace[difficulty])) {
        failures++;
        console.log(`FAIL ${difficulty} CPU pace is inconsistent on level ${levelIndex + 1}`);
      }
      if (builtLevelDetails[levelIndex].name === "Demonic-Saw") continue;
      G.advanceRaceBots(bots.startAt + 120000);
      const results = G.raceBotState().bots;
      if (results.some((bot) => bot.deaths === 0 && (!bot.done || bot.jumps < 1))) {
        obstacleAwareBotsPass = false;
        const summary = results.map(({ userId, done, deaths, jumps, collisions }) => ({
          userId, done, deaths, jumps, lastCollision: collisions[collisions.length - 1],
        }));
        console.log(`FAIL obstacle-aware CPU race on level ${levelIndex + 1} (${difficulty}) ${JSON.stringify(summary)}`);
      }
    }
  }
  if (!obstacleAwareBotsPass) failures++;
  else console.log("ok clean CPU runs finish Hard, Mid, and Amateur levels");
  const demonicSawIndex = builtLevelDetails.findIndex((level) => level.name === "Demonic-Saw");
  if (demonicSawIndex >= 0) {
    document.getElementById("race-level").value = String(demonicSawIndex);
    document.getElementById("race-bot-count").value = "1";
    document.getElementById("race-bot-difficulty").value = "easy";
    G.startSoloBotRace();
    const demonicRace = G.raceBotState();
    const initialBot = demonicRace.bots[0];
    let simulatedAt = demonicRace.startAt;
    let crashedBot = null;
    for (let frame = 0; frame < 1400; frame++) {
      simulatedAt += 1000 / 60;
      G.advanceRaceBots(simulatedAt);
      const bot = G.raceBotState().bots[0];
      if (bot.dead) {
        crashedBot = bot;
        break;
      }
    }
    let restartedBot = crashedBot;
    for (let frame = 0; frame < 70 && restartedBot && restartedBot.dead; frame++) {
      simulatedAt += 1000 / 60;
      G.advanceRaceBots(simulatedAt);
      restartedBot = G.raceBotState().bots[0];
    }
    if (
      !crashedBot ||
      !restartedBot ||
      restartedBot.dead ||
      restartedBot.x !== initialBot.startX ||
      restartedBot.progress !== 0 ||
      restartedBot.jumps !== 0 ||
      restartedBot.speed !== initialBot.speed ||
      restartedBot.deaths !== 1
    ) {
      failures++;
      console.log(`FAIL Easy Demonic-Saw bot fully restarts after its first collision ${JSON.stringify({
        crashedBot,
        restartedBot,
        startX: initialBot.startX,
      })}`);
    } else console.log("ok Easy Demonic-Saw bot fully restarts after its first collision");
  }
  const wallX = 700;
  document.getElementById("race-level").value = "0";
  document.getElementById("race-bot-count").value = "1";
  document.getElementById("race-bot-difficulty").value = "medium";
  G.startSoloBotRace();
  G.setRaceBotTestLevel([
    { type: "speedP", x: 450, spd: "fast" },
    { type: "block", x: wallX, y: 40, w: 64, h: 1000 },
  ], 1200);
  G.markRaceStarted();
  const initialBot = G.raceBotState().bots[0];
  const collisionStartAt = G.raceBotState().startAt;
  let simulatedAt = collisionStartAt;
  let crashedBot = null;
  let finalCollisionBot = null;
  for (let frame = 0; frame < 140; frame++) {
    simulatedAt += 1000 / 60;
    G.advanceRaceBots(simulatedAt);
    const bot = G.raceBotState().bots[0];
    finalCollisionBot = bot;
    if (bot.dead) {
      crashedBot = bot;
      break;
    }
  }
  if (
    !crashedBot ||
    crashedBot.deaths !== 1 ||
    crashedBot.respawnFrames <= 0 ||
    crashedBot.x >= wallX ||
    crashedBot.speed <= initialBot.speed ||
    crashedBot.collisions[crashedBot.collisions.length - 1].x !== wallX
  ) {
    failures++;
    console.log(`FAIL CPU racer visibly crashes and stops at a solid obstacle ${JSON.stringify(crashedBot || finalCollisionBot)}`);
  } else {
    const crashX = crashedBot.x;
    for (let frame = 0; frame < 5; frame++) {
      simulatedAt += 1000 / 60;
      G.advanceRaceBots(simulatedAt);
    }
    const stoppedBot = G.raceBotState().bots[0];
    let recoveredBot = stoppedBot;
    for (let frame = 0; frame < 70 && recoveredBot.dead; frame++) {
      simulatedAt += 1000 / 60;
      G.advanceRaceBots(simulatedAt);
      recoveredBot = G.raceBotState().bots[0];
    }
    if (
      !stoppedBot.dead ||
      stoppedBot.x !== crashX ||
      recoveredBot.dead ||
      recoveredBot.x !== initialBot.startX ||
      recoveredBot.progress !== 0 ||
      recoveredBot.jumps !== 0 ||
      recoveredBot.speed !== initialBot.speed ||
      recoveredBot.isShip ||
      recoveredBot.deaths !== 1
    ) {
      failures++;
      console.log(`FAIL CPU racer pauses visibly, then fully restarts ${JSON.stringify({ stoppedBot, recoveredBot, initialBot })}`);
    } else console.log("ok CPU racer pauses visibly on collision, then fully restarts at the start");
  }
  document.getElementById("race-bot-count").value = "2";
  G.startSoloBotRace();
  await G.leaveRaceRoom();

  const raceMessages = [];
  let raceHostPowerCosmetics = ["ship_kunai"];
  const raceChannel = {
    handlers: {},
    on(_type, filter, callback) {
      this.handlers[filter.event] = callback;
      return this;
    },
    subscribe(callback) {
      callback("SUBSCRIBED");
      return this;
    },
    track() {
      return Promise.resolve("ok");
    },
    presenceState() {
      return {
        "race-host": [{ name: "Host", host: true, levelIndex: 1, powerCosmetics: raceHostPowerCosmetics }],
        "race-guest": [{ name: "Guest", host: false, powerCosmetics: ["gradient_aurora"] }],
      };
    },
    send(message) {
      raceMessages.push(message);
      return Promise.resolve("ok");
    },
  };
  const powerCosmeticIds = [
    "ship_kunai",
    "trail_shuriken",
    "gradient_sunset",
    "gradient_aurora",
    "gradient_deep_space",
    "gradient_toxic_bloom",
    "gradient_candy_neon",
    "effect_pulse",
    "effect_spark",
    "effect_crimson_pulse",
    "effect_violet_spark",
    "effect_mint_spark",
    "effect_power_surge",
  ];
  for (const cosmeticId of powerCosmeticIds) {
    G.setRaceCosmetic(cosmeticId);
    if (!G.racePowerState().cosmetics.includes(cosmeticId)) {
      failures++;
      console.log(`FAIL ${cosmeticId} unlocks its themed race power`);
    }
  }
  if (!failures) console.log("ok all shop cosmetics unlock their themed race powers");
  const controlCategories = new Map();
  for (const control of G.racePowerState().controls) {
    const categories = controlCategories.get(control.keyLabel) || new Set();
    categories.add(control.category);
    controlCategories.set(control.keyLabel, categories);
  }
  if (Array.from(controlCategories.values()).some((categories) => categories.size > 1)) {
    failures++;
    console.log("FAIL race power keyboard controls are shared across cosmetic categories");
  } else console.log("ok race power keyboard controls are distinct by cosmetic category");

  G.setRaceCosmetic("none");
  if (G.racePowerState().cosmetics.length) {
    failures++;
    console.log("FAIL race power stays locked without an eligible equipped cosmetic");
  } else console.log("ok race power stays locked without an eligible equipped cosmetic");
  G.setRaceCosmetic("aurora");
  if (!G.racePowerState().cosmetics.includes("gradient_aurora")) {
    failures++;
    console.log("FAIL Aurora Gradient unlocks the race power");
  } else console.log("ok Aurora Gradient unlocks the race power");
  G.setRaceCosmetic("shuriken");
  if (!G.racePowerState().cosmetics.includes("trail_shuriken")) {
    failures++;
    console.log("FAIL Shuriken Trail unlocks its own race power");
  } else console.log("ok Shuriken Trail unlocks its own race power");
  G.setRaceCosmetic("toxic");
  if (!G.racePowerState().cosmetics.includes("gradient_toxic_bloom")) {
    failures++;
    console.log("FAIL Toxic Bloom unlocks its own race power");
  } else console.log("ok Toxic Bloom unlocks its own race power");
  G.setRaceCosmetic("kunai");
  G.setRaceClient({
    channel: () => raceChannel,
    removeChannel: () => Promise.resolve("ok"),
  }, { id: "race-host", user_metadata: { name: "Host" } });
  try {
    await G.connectRaceRoom("ABCD23", true, 1);
    await G.startRaceFromLobby();
    const start = raceMessages.find((message) => message.event === "race_start");
    const state = G.raceState();
    if (!start || start.payload.startInMs !== 5000 || start.payload.botCount !== 2 || !state.active || state.level !== 1 || state.startAt <= Date.now()) {
      failures++;
      console.log(`FAIL multiplayer race room broadcasts a synchronized start ${JSON.stringify({ start, state })}`);
    } else console.log("ok multiplayer race room broadcasts a synchronized start");
    const powerCountBefore = raceMessages.filter((message) => message.event === "race_power").length;
    if (await G.activateRacePower("kunai_throw")) {
      failures++;
      console.log("FAIL race power remains unavailable during the countdown");
    } else console.log("ok race power remains unavailable during the countdown");
    G.markRaceStarted();
    G.setRaceCosmetic(["kunai", "shuriken", "toxic", "aurora"]);
    const powerSent = await G.activateRacePower("kunai_throw");
    const powerMessage = raceMessages.find((message) => message.event === "race_power");
    const kunaiEffect = G.racePowerState().effect;
    const independentPowerSent = await G.activateRacePower("shuriken_barrage");
    const cooldownBlocked = await G.activateRacePower("kunai_throw");
    const independentCooldownBlocked = await G.activateRacePower("shuriken_barrage");
    if (
      !powerSent ||
      !powerMessage ||
      powerMessage.payload.cosmeticId !== "ship_kunai" ||
      powerMessage.payload.power !== "kunai_throw" ||
      kunaiEffect !== "kunai_throw" ||
      raceMessages.filter((message) => message.event === "race_power").length !== powerCountBefore + 2 ||
      !independentPowerSent ||
      cooldownBlocked ||
      independentCooldownBlocked ||
      Math.abs((G.racePowerState().cooldowns.shuriken_barrage - G.racePowerState().cooldowns.kunai_throw) + 3000) > 1000
    ) {
      failures++;
      console.log("FAIL equipped cosmetic powers have independent cooldowns");
    } else console.log("ok equipped cosmetic powers have independent cooldowns");
    await G.leaveRaceRoom();
    if (G.raceState().active) {
      failures++;
      console.log("FAIL leaving a race room clears multiplayer state");
    } else console.log("ok leaving a race room clears multiplayer state");

    G.setRaceClient({
      channel: () => raceChannel,
      removeChannel: () => Promise.resolve("ok"),
    }, { id: "race-guest", user_metadata: { name: "Guest" } });
    raceHostPowerCosmetics = ["ship_kunai", "trail_shuriken"];
    await G.connectRaceRoom("ABCD23", false, 0);
    await raceChannel.handlers.race_start({
      payload: { hostId: "spoofed-host", levelIndex: 1, startInMs: 1000 },
    });
    if (G.raceState().active) {
      failures++;
      console.log("FAIL race clients reject starts from a non-host");
    } else console.log("ok race clients reject starts from a non-host");
    await raceChannel.handlers.race_start({
      payload: { hostId: "race-host", levelIndex: 1, startInMs: 1000, botCount: 99 },
    });
    if (G.raceState().active) {
      failures++;
      console.log("FAIL race clients reject invalid CPU racer settings");
    } else console.log("ok race clients reject invalid CPU racer settings");
    await raceChannel.handlers.race_start({
      payload: {
        hostId: "race-host",
        levelIndex: 1,
        startInMs: 1000,
        botCount: 2,
        botDifficulty: "hard",
      },
    });
    if (
      !G.raceState().active ||
      G.raceState().level !== 1 ||
      G.raceState().startAt <= Date.now() ||
      G.raceBotState().count !== 2
    ) {
      failures++;
      console.log("FAIL joined race clients sync the host's CPU racer settings");
    } else console.log("ok joined race clients sync the host's CPU racer settings");
    G.markRaceStarted();
    await raceChannel.handlers.race_power({
      payload: { userId: "race-host", power: "kunai_throw", cosmeticId: "ship_kunai", x: 620, y: 120 },
    });
    const slowedUntil = G.racePowerState().slowUntil;
    await raceChannel.handlers.race_power({
      payload: { userId: "race-host", power: "aurora_flash", cosmeticId: "gradient_aurora", x: 620, y: 120 },
    });
    if (slowedUntil <= Date.now() || G.racePowerState().slowUntil !== slowedUntil) {
      failures++;
      console.log("FAIL race clients reject powers that do not match sender's equipped cosmetic");
    } else if (G.racePowerState().effect !== "kunai_throw") {
      failures++;
      console.log("FAIL Kunai hit uses its own projectile effect");
    } else console.log("ok race clients show a Kunai hit and reject mismatched cosmetic powers");
    await raceChannel.handlers.race_power({
      payload: {
        userId: "race-host",
        power: "shuriken_barrage",
        cosmeticId: "trail_shuriken",
        targetBotId: "race-bot-1",
        x: 620,
        y: 120,
      },
    });
    if (G.raceBotState().bots[0].penaltyMs <= 0) {
      failures++;
      console.log("FAIL online race powers apply to synchronized CPU opponents");
    } else console.log("ok online race powers apply to synchronized CPU opponents");
    await G.leaveRaceRoom();
    raceHostPowerCosmetics = powerCosmeticIds;
    await G.connectRaceRoom("ABCD23", false, 0);
    await raceChannel.handlers.race_start({
      payload: { hostId: "race-host", levelIndex: 1, startInMs: 1000 },
    });
    G.markRaceStarted();
    G.setRacePlayerPosition(640, 140);
    const powerSpecs = [
      ["ship_kunai", "kunai_throw"],
      ["trail_shuriken", "shuriken_barrage"],
      ["gradient_sunset", "sunset_flare"],
      ["gradient_aurora", "aurora_flash"],
      ["gradient_deep_space", "gravity_well"],
      ["gradient_toxic_bloom", "toxic_bloom"],
      ["gradient_candy_neon", "candy_rush"],
      ["effect_pulse", "pulse_wave"],
      ["effect_spark", "spark_burst"],
      ["effect_crimson_pulse", "crimson_shockwave"],
      ["effect_violet_spark", "violet_comet"],
      ["effect_mint_spark", "mint_burst"],
      ["effect_power_surge", "power_surge"],
    ];
    for (const [cosmeticId, power] of powerSpecs) {
      await raceChannel.handlers.race_power({
        payload: { userId: "race-host", power, cosmeticId, x: 620, y: 120 },
      });
      if (G.racePowerState().effect !== power) {
        failures++;
        console.log(`FAIL ${power} uses its own cosmetic power effect`);
      } else {
        try {
          G.drawRacePowerEffect();
          console.log(`ok ${power} uses its own cosmetic power effect`);
        } catch (error) {
          failures++;
          console.log(`FAIL ${power} effect rendering: ${error.message}`);
        }
      }
    }
    await G.leaveRaceRoom();
  } catch (error) {
    failures++;
    console.log(`FAIL multiplayer race room flow: ${error.message}`);
  }
  console.log(failures ? `\n${failures} FAILURES` : "\nALL PASS");
  process.exit(failures ? 1 : 0);
})();
