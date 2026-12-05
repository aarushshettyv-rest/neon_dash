"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "../..");
const REPLAY_FORMAT = fs.readFileSync(path.join(ROOT, "replay-format.js"), "utf8");
const DEMONIC_LEVEL = fs.readFileSync(path.join(ROOT, "demonic-saw.js"), "utf8");
const GAME = fs.readFileSync(path.join(ROOT, "game.js"), "utf8");

function makeCanvasContext() {
  const gradient = { addColorStop() {} };
  const target = { canvas: null };
  return new Proxy(target, {
    get(object, property) {
      if (property === "createLinearGradient" ||
          property === "createRadialGradient" ||
          property === "createPattern") return () => gradient;
      if (property === "measureText") return () => ({ width: 60 });
      if (property === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
      if (property === "canvas") return object.canvas;
      if (property in object) return object[property];
      return () => {};
    },
    set(object, property, value) {
      object[property] = value;
      return true;
    },
  });
}

function createHeadlessGame() {
  const ctx = makeCanvasContext();
  const elements = new Map();
  const storage = new Map();
  const canvas = makeElement("c", ctx);
  const windowListeners = {};

  const window = {
    innerWidth: 800,
    innerHeight: 720,
    devicePixelRatio: 1,
    location: {
      search: "",
      hostname: "localhost",
      origin: "http://localhost",
      href: "http://localhost/",
    },
    addEventListener(type, handler) {
      (windowListeners[type] = windowListeners[type] || []).push(handler);
    },
    removeEventListener() {},
    matchMedia: undefined,
    localStorage: createStorage(storage),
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
  canvas.getContext = () => ctx;
  ctx.canvas = canvas;

  const document = {
    getElementById(id) {
      if (id === "c") return canvas;
      if (!elements.has(id)) elements.set(id, makeElement(id, ctx));
      return elements.get(id);
    },
    createElement: () => makeElement("dynamic", ctx),
    addEventListener() {},
    removeEventListener() {},
    fullscreenElement: null,
    exitFullscreen() {},
    hidden: false,
    body: makeElement("body", ctx),
    documentElement: makeElement("html", ctx),
  };

  const sandbox = {
    window,
    document,
    navigator: { userAgent: "NeonDash replay verifier" },
    localStorage: window.localStorage,
    performance: { now: () => Date.now() },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    console,
    Math,
    Date,
    URL,
    URLSearchParams,
    Uint8Array,
    Uint8ClampedArray,
  };
  const context = vm.createContext(sandbox, { name: "neon-dash-replay-simulator" });
  const hook = `
    ;globalThis.__NDReplaySimulator = {
      verify(levelIndex, replay) {
        const format = window.NDReplayFormat;
        if (!format || !format.isValid(replay) ||
            !Number.isInteger(levelIndex) || levelIndex < 0) return null;
        levels = makeLevels();
        if (levelIndex >= levels.length) return null;
        currentLevelIdx = levelIndex;
        levelData = levels[levelIndex];
        practiceMode = false;
        editorTesting = false;
        inputHeld = replay.initialJumpHeld;
        _inputWasDown = inputHeld;
        for (const key of Object.keys(heldKeys)) delete heldKeys[key];
        momentumControl = null;
        rankedReplayRecorder = null;
        lastRankedReplay = null;
        checkpoints = [];
        coinsGot[currentLevelIdx] = {};
        simTime = 0;
        useSimTime = true;
        levelTimer = 0;
        resetPlayer(false);
        beginGhostRun();
        gameState = "playing";

        let consumed = 0;
        let terminated = false;
        for (const [mask, count] of replay.runs) {
          for (let i = 0; i < count; i++) {
            if (P.dead || P.done) {
              terminated = true;
              break;
            }
            inputHeld = (mask & format.JUMP) !== 0;
            heldKeys.ArrowRight = (mask & format.ACCELERATE) !== 0;
            heldKeys.ArrowLeft = (mask & format.BRAKE) !== 0;
            simTime += FRAME_MS;
            update();
            consumed++;
          }
          if (P.dead || P.done) {
            terminated = true;
            break;
          }
        }
        const complete = P.done;
        const died = P.dead;
        const coinCount = Object.keys(coinsGot[currentLevelIdx]).length;
        const result = {
          valid: terminated && consumed === replay.frames,
          completed: complete,
          died,
          frames: consumed,
          percent: complete ? 100 : getProgress(),
          coins: coinCount,
        };
        useSimTime = false;
        return result;
      },
    };`;
  vm.runInContext(
    REPLAY_FORMAT + "\n" + DEMONIC_LEVEL + "\n" + GAME + hook,
    context,
    { timeout: 5000, filename: "neon-dash-replay-bundle.js" }
  );
  return context.__NDReplaySimulator;
}

function makeElement(id, ctx) {
  return {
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
    appendChild() {},
    removeChild() {},
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    getAttribute: () => null,
    removeAttribute() {},
    querySelector: () => makeElement("query", ctx),
    querySelectorAll: () => [],
    getContext: () => ctx,
    focus() {},
    click() {},
    showModal() {},
    close() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  };
}

function createStorage(storage) {
  return {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
    clear: () => storage.clear(),
  };
}

let simulator;
function verifyReplay(levelIndex, replay) {
  if (!simulator) simulator = createHeadlessGame();
  return simulator.verify(levelIndex, replay);
}

module.exports = { verifyReplay };
