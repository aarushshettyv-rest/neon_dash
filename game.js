"use strict";

// ============================================================
// GEOMETRY DASH — Complete Canvas Game
// ============================================================

const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");

// -------------------- Screen --------------------
let W, H, groundY;
let viewportWidth = 0;
let viewportHeight = 0;
let screenScale = 1;
const WORLD_HEIGHT = 720; // Shared simulation space, scaled to each device viewport.
const GROUND_RATIO = 0.78;
const CEIL_Y = 40;
const ED_GRID = 30;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  viewportWidth = window.innerWidth;
  viewportHeight = Math.max(1, window.innerHeight);
  screenScale = viewportHeight / WORLD_HEIGHT;
  W = viewportWidth / screenScale;
  H = WORLD_HEIGHT;
  canvas.width = Math.round(viewportWidth * dpr);
  canvas.height = Math.round(viewportHeight * dpr);
  canvas.style.width = viewportWidth + "px";
  canvas.style.height = viewportHeight + "px";
  ctx.setTransform(dpr * screenScale, 0, 0, dpr * screenScale, 0, 0);
  groundY = Math.floor(H * GROUND_RATIO);
}
resize();

function worldPoint(clientX, clientY) {
  return { x: clientX / screenScale, y: clientY / screenScale };
}

const coarsePointer =
  typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

function landscapePhone() {
  return coarsePointer && viewportWidth > viewportHeight && viewportHeight < 560;
}

function landscapeGameplayZoom() {
  return landscapePhone() ? 1.1 : 1;
}

// -------------------- Constants --------------------
const PS = 38; // player size

function camAnchor() {
  return Math.min(250, Math.max(110, Math.round(W * 0.32)));
}
const GRAVITY = 0.95;
const JUMP_VEL = -13;
const SHIP_GRAV = 0.78;
const SHIP_FLY = -0.96;
const BASE_SPEED = 6.2;
const SPEEDS = { slow: 4.2, normal: 6.2, fast: 9, veryfast: 11.5 };
const PAD_JUMP = -17.5;
const ORB_JUMP = -14;
const POWER_PORTAL_FRAMES = 720; // 12s at 60 Hz
const SPIKE_W = 36;
const SPIKE_H = 30;
const COL_SHRINK = 8; // collision forgiveness pixels
const FRAME_MS = 1000 / 60;
const BPM = 140;

let simTime = 0;
let useSimTime = false;
function now() {
  return useSimTime
    ? simTime
    : (typeof performance !== "undefined" && performance.now
        ? performance.now()
        : Date.now());
}

// -------------------- State --------------------
let gameState = "menu"; // menu | playing | paused | dead | complete | editor
let menuScreen = "main"; // main | levels | settings | account | community | leaderboard
let lbLevelIdx = 0;
let lbRows = null; // null = not loaded / unavailable
let lbOwn = null; // signed-in player's rank/score on current tab
let lbLoading = false;
let lbError = "";
const lbSubmitAt = {};
let editorTesting = false;
let menuSel = 0;
let menuAnimStart = 0;
let menuAnimScreen = "";
let levelMenuScroll = 0;
let levelCategory = "hard";
let practiceMode = false;
let muted = false;

let currentLevelIdx = 0;
let levelData = null;
let attemptNum = 0;
let deathNum = 0;
let levelTimer = 0;
let levelFinishTime = 0;
let cameraX = 0;

let particles = [];
let checkpoints = [];
let lastCpX = 0;
let recentPlayerStates = [];
let deathCheckpointCandidate = null;
let coyoteFrames = 0;

// Attempt flash
let attemptFlashAlpha = 0;
let attemptFlashText = "";

// Background
let bgPulse = 0;

// Screen shake
let shakeX = 0, shakeY = 0, shakeIntensity = 0;

// Player trail
let trail = [];

// -------------------- Persistence --------------------
let bestProg = {};
let totalAttempts = {};
let coinsGot = {};
let bestGhosts = {};
const GHOST_SAMPLE_FRAMES = 3;
const MAX_GHOST_POINTS = 6000;
const GHOST_STORAGE_KEY = "gd_ghosts";
let activeGhostKey = null;
let ghostFrame = 0;
let runGhostPoints = [];
let ghostRunGroundY = 0;
let clipGhostData = null;
let clipGhost = null;
let clipGhostFrame = 0;
let clipSpectate = false;
let clipFinished = false;
let lastRunClip = null;
let winShareBtn = null;
let winShareMsg = "";
let winShareMsgT = 0;
let rankedReplayRecorder = null;
let lastRankedReplay = null;
const AUDIO_VOLUME_STEPS = [0, 0.25, 0.5, 0.75, 1];
let ghostReplayVisible = true;
let hapticsEnabled = true;
let musicVolume = 0.75;
let sfxVolume = 0.75;
let supabaseClient = null;
let authUser = null;
let cloudSaveTimer = null;
let accountMessage = "Supabase is not configured";
let raceChannel = null;
let raceRoomCode = "";
let raceIsHost = false;
let raceMode = false;
let raceHostId = "";
let raceLevelIndex = 0;
let raceStartAtMs = 0;
let raceStartedAtMs = 0;
let raceLastStateAtMs = 0;
let raceWinnerId = "";
let raceWinnerName = "";
let raceLocalFinishedAtMs = 0;
let raceHostMissing = false;
let racePreviousPracticeMode = false;
let racePracticeModeCaptured = false;
const racePlayers = new Map();
const RACE_BOT_NAMES = ["Nova", "Byte", "Pulse"];
const RACE_BOT_PACE = { easy: 0.72, medium: 0.88, hard: 1 };
const RACE_BOT_STEP_MS = 1000 / 60;
let raceBots = [];
let raceBotStartAtMs = 0;
let raceRoomBotCount = 1;
let raceRoomBotDifficulty = "medium";
const RACE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RACE_SLOW_TIME_SCALE = 0.65;
let raceEnemySlowUntilMs = 0;
const racePowerCooldowns = new Map();
const racePowerPending = new Set();
let racePowerMessage = "";
let racePowerMessageUntilMs = 0;
let racePowerFx = null;
const RACE_POWER_DEFINITIONS = [
  {
    cosmeticId: "ship_kunai",
    id: "kunai_throw",
    name: "Kunai Throw",
    category: "ship",
    effect: "kunai",
    key: "KeyQ",
    keyLabel: "Q",
    color: "#ff643d",
    cooldownMs: 10000,
    slowDurationMs: 2400,
    effectDurationMs: 420,
  },
  {
    cosmeticId: "trail_shuriken",
    id: "shuriken_barrage",
    name: "Shuriken Storm",
    category: "trail",
    effect: "shuriken",
    key: "KeyE",
    keyLabel: "E",
    color: "#ff643d",
    cooldownMs: 7000,
    slowDurationMs: 1700,
    effectDurationMs: 560,
  },
  {
    cosmeticId: "gradient_toxic_bloom",
    id: "toxic_bloom",
    name: "Toxic Bloom",
    category: "gradient",
    effect: "toxic",
    key: "KeyT",
    keyLabel: "T",
    color: "#9cff57",
    cooldownMs: 14000,
    slowDurationMs: 3200,
    effectDurationMs: 1100,
  },
  {
    cosmeticId: "gradient_aurora",
    id: "aurora_flash",
    name: "Aurora Flash",
    category: "gradient",
    effect: "aurora",
    key: "KeyT",
    keyLabel: "T",
    color: "#6bf5ff",
    cooldownMs: 11000,
    slowDurationMs: 2500,
    effectDurationMs: 900,
  },
  {
    cosmeticId: "gradient_sunset",
    id: "sunset_flare",
    name: "Sunset Flare",
    category: "gradient",
    effect: "flare",
    key: "KeyT",
    keyLabel: "T",
    color: "#ff914d",
    cooldownMs: 12000,
    slowDurationMs: 2400,
    effectDurationMs: 950,
  },
  {
    cosmeticId: "gradient_deep_space",
    id: "gravity_well",
    name: "Gravity Well",
    category: "gradient",
    effect: "gravity",
    key: "KeyT",
    keyLabel: "T",
    color: "#9b6bff",
    cooldownMs: 15000,
    slowDurationMs: 3400,
    effectDurationMs: 1200,
  },
  {
    cosmeticId: "gradient_candy_neon",
    id: "candy_rush",
    name: "Candy Rush",
    category: "gradient",
    effect: "candy",
    key: "KeyT",
    keyLabel: "T",
    color: "#ff70cf",
    cooldownMs: 9000,
    slowDurationMs: 1900,
    effectDurationMs: 800,
  },
  {
    cosmeticId: "effect_pulse",
    id: "pulse_wave",
    name: "Pulse Wave",
    category: "effect",
    effect: "pulse",
    key: "KeyG",
    keyLabel: "G",
    color: "#44ddff",
    cooldownMs: 8000,
    slowDurationMs: 1800,
    effectDurationMs: 700,
  },
  {
    cosmeticId: "effect_crimson_pulse",
    id: "crimson_shockwave",
    name: "Crimson Shockwave",
    category: "effect",
    effect: "pulse",
    key: "KeyG",
    keyLabel: "G",
    color: "#ff4f6d",
    cooldownMs: 10000,
    slowDurationMs: 2600,
    effectDurationMs: 850,
  },
  {
    cosmeticId: "effect_spark",
    id: "spark_burst",
    name: "Spark Burst",
    category: "effect",
    effect: "spark",
    key: "KeyG",
    keyLabel: "G",
    color: "#ffd43b",
    cooldownMs: 7500,
    slowDurationMs: 1700,
    effectDurationMs: 700,
  },
  {
    cosmeticId: "effect_violet_spark",
    id: "violet_comet",
    name: "Violet Comet",
    category: "effect",
    effect: "comet",
    key: "KeyG",
    keyLabel: "G",
    color: "#b58aff",
    cooldownMs: 10500,
    slowDurationMs: 2300,
    effectDurationMs: 850,
  },
  {
    cosmeticId: "effect_mint_spark",
    id: "mint_burst",
    name: "Mint Burst",
    category: "effect",
    effect: "spark",
    key: "KeyG",
    keyLabel: "G",
    color: "#62ffd2",
    cooldownMs: 8500,
    slowDurationMs: 2000,
    effectDurationMs: 750,
  },
  {
    cosmeticId: "effect_power_surge",
    id: "power_surge",
    name: "Power Surge",
    category: "effect",
    effect: "surge",
    key: "KeyG",
    keyLabel: "G",
    color: "#ff8b38",
    cooldownMs: 12000,
    slowDurationMs: 2600,
    effectDurationMs: 950,
  },
];

function apiUrl(path) {
  const config = window.GD_SUPABASE_CONFIG;
  const base = config && typeof config.apiBaseUrl === "string" ? config.apiBaseUrl.trim() : "";
  if (!base) return path;
  return `${base.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}
let authFormMode = "signin";
let authCaptchaWidgetId = null;
let authCaptchaToken = "";
let authCaptchaWaitTimer = null;
const PLAYER_SKINS = [
  { id: "cube", label: "Cube" },
  { id: "diamond", label: "Diamond" },
  { id: "circle", label: "Circle" },
];
const PLAYER_COLORS = [
  { label: "Cyan", value: "#00E5FF" },
  { label: "Pink", value: "#FF4FA3" },
  { label: "Gold", value: "#FFD43B" },
  { label: "Violet", value: "#A66BFF" },
  { label: "Green", value: "#39E98A" },
  { label: "Orange", value: "#FF813A" },
];
const NINJA_COSMETIC_ACCENT = "#ff643d";
let playerName = "Player";
let playerSkin = "cube";
let playerColor = "#00E5FF";
let playerGradientItem = null;
let playerEffectItem = null;
let playerShipItem = null;
let playerTrailItem = null;
let playerGradientData = null;
let playerEffectData = null;
let playerShipData = null;
let playerTrailData = null;
let settingsMessage = "";
let settingsMessageT = 0;
function normalizeVolume(value, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return AUDIO_VOLUME_STEPS.reduce(
    (closest, step) =>
      Math.abs(step - value) < Math.abs(closest - value) ? step : closest,
    AUDIO_VOLUME_STEPS[0]
  );
}

function saveGameSettings() {
  applyAudioSettings();
  try {
    localStorage.setItem(
      "gd_settings",
      JSON.stringify({ ghostReplayVisible, hapticsEnabled, musicVolume, sfxVolume })
    );
    return true;
  } catch (e) {
    return false;
  }
}

try {
  const settings = JSON.parse(localStorage.getItem("gd_settings") || "{}");
  if (typeof settings.ghostReplayVisible === "boolean") {
    ghostReplayVisible = settings.ghostReplayVisible;
  }
  if (typeof settings.hapticsEnabled === "boolean") {
    hapticsEnabled = settings.hapticsEnabled;
  }
  musicVolume = normalizeVolume(settings.musicVolume, musicVolume);
  sfxVolume = normalizeVolume(settings.sfxVolume, sfxVolume);
} catch (e) {}

try {
  const s = JSON.parse(localStorage.getItem("gd_save2") || "{}");
  bestProg = s.bp || {};
  totalAttempts = s.ta || {};
  coinsGot = s.coins || {};
} catch (e) {}
try {
  const profile = JSON.parse(localStorage.getItem("gd_profile") || "{}");
  if (typeof profile.name === "string" && profile.name.trim()) {
    playerName = profile.name.trim().slice(0, 18);
  }
  if (PLAYER_SKINS.some((skin) => skin.id === profile.skin)) playerSkin = profile.skin;
  if (typeof profile.color === "string" && /^#[0-9a-f]{6}$/i.test(profile.color)) {
    playerColor = profile.color.toUpperCase();
  }
  if (typeof profile.gradientItem === "string") playerGradientItem = profile.gradientItem;
  if (typeof profile.effectItem === "string") playerEffectItem = profile.effectItem;
  if (typeof profile.shipItem === "string") playerShipItem = profile.shipItem;
  if (typeof profile.trailItem === "string") playerTrailItem = profile.trailItem;
} catch (e) {}
try {
  const ghosts = JSON.parse(localStorage.getItem("gd_ghosts") || "{}");
  if (ghosts && typeof ghosts === "object" && !Array.isArray(ghosts)) {
    for (const [key, ghost] of Object.entries(ghosts)) {
      if (isValidGhost(ghost)) bestGhosts[key] = ghost;
    }
  }
} catch (e) {}

function savePlayerProfile() {
  try {
    localStorage.setItem(
      "gd_profile",
      JSON.stringify({
        name: playerName,
        skin: playerSkin,
        color: playerColor,
        gradientItem: playerGradientItem,
        effectItem: playerEffectItem,
        shipItem: playerShipItem,
        trailItem: playerTrailItem,
      })
    );
    queueCloudSave();
    return true;
  } catch (e) {
    return false;
  }
}

function showSettingsMessage(message, saved) {
  settingsMessage = saved ? message : "Changed, but couldn't save settings";
  settingsMessageT = 90;
}

function changePlayerName() {
  const name = window.prompt("Username (up to 18 characters):", playerName);
  if (name === null) return;
  const trimmedName = name.trim();
  if (!trimmedName) {
    showSettingsMessage("Username cannot be empty", true);
    return;
  }
  playerName = trimmedName.slice(0, 18);
  showSettingsMessage("Username updated", savePlayerProfile());
}

function changePlayerColor(value) {
  playerColor = value;
  showSettingsMessage("Color updated", savePlayerProfile());
}
function save() {
  try {
    localStorage.setItem(
      "gd_save2",
      JSON.stringify({ bp: bestProg, ta: totalAttempts, coins: coinsGot })
    );
    queueCloudSave();
  } catch (e) {}
}

function showAccountMessage(message) {
  accountMessage = message;
}

function raceElement(id) {
  return document.getElementById(id);
}

function setRaceStatus(message) {
  const status = raceElement("race-status");
  if (status) status.textContent = message;
}

function racePlayerName() {
  const metadata = authUser && authUser.user_metadata;
  const name = metadata && (metadata.display_name || metadata.name);
  return String(name || playerName || "Player").slice(0, 24);
}

function raceLocalPlayerId() {
  return authUser && authUser.id ? authUser.id : "local-race-player";
}

function normalizeRaceBotSettings(count, difficulty) {
  const botCount = Number(count);
  const normalizedDifficulty = difficulty === "normal" ? "medium" : difficulty;
  if (
    !Number.isInteger(botCount) ||
    botCount < 0 ||
    botCount > RACE_BOT_NAMES.length ||
    !Object.prototype.hasOwnProperty.call(RACE_BOT_PACE, normalizedDifficulty)
  ) return null;
  return { count: botCount, difficulty: normalizedDifficulty };
}

function selectedRaceBotSettings() {
  const count = raceElement("race-bot-count");
  const difficulty = raceElement("race-bot-difficulty");
  return normalizeRaceBotSettings(
    count && count.value !== "" ? count.value : raceRoomBotCount,
    difficulty && difficulty.value ? difficulty.value : raceRoomBotDifficulty
  );
}

function createRaceBots(settings, startAtMs) {
  raceBotStartAtMs = settings.count ? startAtMs : 0;
  const paceScale = RACE_BOT_PACE[settings.difficulty];
  const levelSpeedScale = (levels[raceLevelIndex] && levels[raceLevelIndex].speedScale) || 1;
  raceBots = RACE_BOT_NAMES.slice(0, settings.count).map((name, index) => ({
    userId: `race-bot-${index + 1}`,
    name,
    isBot: true,
    x: 250 - PS * (index + 1),
    startX: 250 - PS * (index + 1),
    y: groundY - PS,
    startY: groundY - PS,
    vy: 0,
    baseSpeed: BASE_SPEED * levelSpeedScale,
    startBaseSpeed: BASE_SPEED * levelSpeedScale,
    speed: BASE_SPEED * levelSpeedScale * paceScale,
    startSpeed: BASE_SPEED * levelSpeedScale * paceScale,
    paceScale,
    gravityScale: 1,
    sizeScale: 1,
    isShip: false,
    grounded: true,
    progress: 0,
    done: false,
    dead: false,
    penaltyMs: 0,
    deaths: 0,
    finishedAtMs: 0,
    jumps: 0,
    airJumpCooldown: 0,
    nextJumpScale: 0,
    lastJumpX: 0,
    lastJumpTargetX: 0,
    collisions: [],
    respawnFrames: 0,
    slowFrames: 0,
    lastSafeX: 250 - PS * (index + 1),
    lastUpdateMs: startAtMs,
    hitObstacles: new Set(),
  }));
}

function raceBotSize(bot) {
  return PS * bot.sizeScale;
}

function raceBotJumpScale(bot, obstacle) {
  let scale = Math.min(1.35, Math.max(1.12, BASE_SPEED / bot.speed * 1.1));
  if (
    obstacle &&
    obstacle.type === "gap" &&
    obstacle.w >= 160 &&
    !levelData.obs.some((o) => o.type === "orb" && o.x >= obstacle.x && o.x <= obstacle.x + 90)
  ) {
    scale = Math.max(scale, 1.2);
  }
  return scale;
}

function raceBotSelectJump(bot, obstacle) {
  bot.lastJumpX = Math.round(bot.x);
  bot.lastJumpTargetX = Math.round(obstacle.x);
  bot.nextJumpScale = raceBotJumpScale(bot, obstacle);
  return true;
}

function raceBotGapAt(wx) {
  if (!levelData) return null;
  for (const o of levelData.obs) {
    if (o.type === "gap" && wx > o.x && wx < o.x + o.w) return o;
  }
  return null;
}

function raceBotOverlapsGround(bot, wx) {
  return !raceBotGapAt(wx);
}

function raceBotJumpLead(bot, obstacle) {
  const size = raceBotSize(bot);
  const jumpScale = raceBotJumpScale(bot, obstacle);
  const airtimeDistance = (2 * Math.abs(JUMP_VEL) * jumpScale / (GRAVITY * bot.gravityScale)) * bot.speed;
  if (obstacle.type === "gap") {
    const orb = levelData.obs.find(
      (o) => o.type === "orb" && o.x >= obstacle.x && o.x <= obstacle.x + 90
    );
    if (orb) {
      return Math.max(0, bot.speed * 20 - (orb.x - obstacle.x) - size);
    }
    return Math.max(0, airtimeDistance - obstacle.w - size / 2 - 20);
  }
  return Math.min(bot.speed * 12, Math.max(bot.speed * 8, airtimeDistance * 0.28));
}

function raceBotShouldJump(bot) {
  if (!bot.grounded || bot.isShip || !levelData) return false;
  const size = raceBotSize(bot);
  const threats = levelData.obs
    .filter((o) => {
      if (o.type !== "gap" && o.type !== "spike" && o.type !== "block" && o.type !== "saw" && o.type !== "mover") {
        return false;
      }
      const width = o.type === "gap" ? o.w : o.type === "block" || o.type === "mover" ? o.w : o.type === "saw" ? (o.r || 18) * 2 : SPIKE_W;
      const distance = o.x - (bot.x + size);
      if (distance < -width || distance > bot.speed * 24) return false;
      if (o.type === "spike") {
        const surfaceY = o.surfY || groundY;
        if (surfaceY < bot.y + size - 2 || surfaceY > bot.y + size + 8) return false;
      } else if (o.type === "block" || o.type === "mover") {
        const top = o.type === "mover" ? o.y : o.y;
        const height = o.h;
        if (bot.y + size <= top + 2 || bot.y >= top + height - 2) return false;
        const jumpVelocity = Math.abs(JUMP_VEL * raceBotJumpScale(bot, o));
        const jumpHeight = (jumpVelocity * jumpVelocity) / (2 * GRAVITY * bot.gravityScale);
        if (groundY - top > jumpHeight + size) return false;
      } else if (o.type === "saw") {
        if (groundY - (o.y + (o.r || 18)) > size * 2) return false;
      }
      return true;
    })
    .sort((a, b) => a.x - b.x);
  const next = threats[0];
  if (!next) return false;
  const gap = threats.find((o) => o.type === "gap");
  if (gap) {
    const gapDistance = gap.x - (bot.x + size);
    if (gapDistance <= raceBotJumpLead(bot, gap)) {
      return raceBotSelectJump(bot, gap);
    }
  }
  const distance = next.x - (bot.x + size);
  if (distance > raceBotJumpLead(bot, next)) return false;
  return raceBotSelectJump(bot, next);
}

function raceBotShipTargetY(bot) {
  const probeX = bot.x + bot.speed * 3 + raceBotSize(bot) / 2;
  const walls = levelData.obs
    .filter((o) =>
      o.type === "block" &&
      o.x <= probeX + 8 &&
      o.x + o.w >= probeX - 8
    );
  const wallX = walls.length ? Math.min(...walls.map((o) => o.x)) : null;
  if (wallX !== null) {
    const gate = levelData.obs.filter(
      (o) => o.type === "block" && Math.abs(o.x - wallX) < 2
    );
    const topEnd = Math.max(
      CEIL_Y,
      ...gate.filter((o) => o.y <= (CEIL_Y + groundY) / 2).map((o) => o.y + o.h)
    );
    const bottomStart = Math.min(
      groundY,
      ...gate.filter((o) => o.y > (CEIL_Y + groundY) / 2).map((o) => o.y)
    );
    if (bottomStart - topEnd > raceBotSize(bot) + 10) {
      return (topEnd + bottomStart) / 2;
    }
  }
  return (CEIL_Y + groundY) / 2;
}

function raceBotActivateObjects(bot) {
  const size = raceBotSize(bot);
  for (let i = 0; i < levelData.obs.length; i++) {
    const o = levelData.obs[i];
    if (Math.abs(o.x - bot.x) > size + 30) continue;
    if (o.type === "speedP" && !bot.hitObstacles.has(i)) {
      const levelSpeedScale = (levels[raceLevelIndex] && levels[raceLevelIndex].speedScale) || 1;
      bot.baseSpeed = (SPEEDS[o.spd] || BASE_SPEED) * levelSpeedScale;
      bot.speed = bot.baseSpeed * bot.paceScale;
      bot.hitObstacles.add(i);
    } else if (o.type === "shipP" && !bot.isShip && !bot.hitObstacles.has(i)) {
      bot.isShip = true;
      bot.speed = bot.baseSpeed * bot.paceScale;
      bot.vy = -6.6;
      bot.grounded = false;
      bot.hitObstacles.add(i);
    } else if (o.type === "cubeP" && bot.isShip && !bot.hitObstacles.has(i)) {
      bot.isShip = false;
      bot.speed = bot.baseSpeed * bot.paceScale;
      bot.grounded = false;
      bot.vy = Math.min(bot.vy, 2);
      bot.hitObstacles.add(i);
    } else if (
      (o.type === "lowGravP" || o.type === "highGravP" || o.type === "sizeSmallP" ||
        o.type === "sizeBigP" || o.type === "bounceP" || o.type === "doubleJumpP") &&
      !bot.hitObstacles.has(i)
    ) {
      if (o.type === "lowGravP") bot.gravityScale = 0.55;
      else if (o.type === "highGravP") bot.gravityScale = 1.65;
      else if (o.type === "sizeSmallP") bot.sizeScale = 0.65;
      else if (o.type === "sizeBigP") bot.sizeScale = 1.3;
      else if (o.type === "bounceP") {
        bot.vy = bot.isShip ? -6.6 : -17.5;
        bot.grounded = false;
      }
      bot.hitObstacles.add(i);
    } else if (o.type === "pad" && !bot.hitObstacles.has(i)) {
      if (bot.x + size > o.x && bot.x < o.x + 40 && bot.y + size >= groundY - 16) {
        bot.vy = PAD_JUMP;
        bot.grounded = false;
        bot.hitObstacles.add(i);
      }
    } else if (o.type === "orb" && !bot.hitObstacles.has(i)) {
      if (
        bot.x + size > o.x - 22 &&
        bot.x < o.x + 22 &&
        bot.y + size > o.y - 22 &&
        bot.y < o.y + 22
      ) {
        bot.vy = ORB_JUMP;
        bot.grounded = false;
        bot.hitObstacles.add(i);
      }
    }
  }
}

function raceBotCollides(bot, timeMs) {
  const size = raceBotSize(bot);
  const shrink = COL_SHRINK;
  const points = [
    [bot.x + shrink, bot.y + shrink],
    [bot.x + size - shrink, bot.y + shrink],
    [bot.x + shrink, bot.y + size - shrink],
    [bot.x + size - shrink, bot.y + size - shrink],
    [bot.x + size / 2, bot.y + size / 2],
  ];
  for (const o of levelData.obs) {
    if (o.type === "spike" || o.type === "spikeD") {
      const surfaceY = o.type === "spike" ? o.surfY || groundY : o.surfY || CEIL_Y;
      const triY = o.type === "spike" ? surfaceY - SPIKE_H : surfaceY + SPIKE_H;
      if (points.some(([x, y]) =>
        ptInTri(
          x, y,
          o.x, surfaceY,
          o.x + SPIKE_W, surfaceY,
          o.x + SPIKE_W / 2, triY
        )
      )) return o;
    } else if (
      (o.type === "block" || o.type === "plat") &&
      bot.x + size > o.x &&
      bot.x < o.x + o.w &&
      bot.y + size > o.y + 2 &&
      bot.y < o.y + o.h - 2
    ) {
      return o;
    } else if (o.type === "saw") {
      const sy = o.y + (o.my ? Math.sin((timeMs / 1000) * (o.ms || 0.5) * Math.PI * 2) * o.my : 0);
      if (Math.hypot(bot.x + size / 2 - o.x, bot.y + size / 2 - sy) < (o.r || 18) + size * 0.26) {
        return o;
      }
    } else if (o.type === "mover") {
      const my = o.y + Math.sin((timeMs / 1000) * o.ms) * o.my;
      if (
        bot.x + 5 + size - 10 > o.x &&
        bot.x + 5 < o.x + o.w &&
        bot.y + 5 + size - 10 > my &&
        bot.y + 5 < my + o.h
      ) return o;
    }
  }
  const gap = raceBotGapAt(bot.x + size / 2);
  return gap && bot.y + size > groundY ? gap : null;
}

function raceBotWouldCollideSoon(bot, timeMs) {
  const future = { ...bot, hitObstacles: bot.hitObstacles };
  for (let frame = 1; frame <= 10; frame++) {
    future.x += future.speed;
    const previousY = future.y;
    future.vy += GRAVITY * future.gravityScale;
    future.y += future.vy;
    let landed = false;
    const size = raceBotSize(future);
    for (const o of levelData.obs) {
      if (o.type !== "plat" && o.type !== "block") continue;
      if (future.x + size <= o.x || future.x >= o.x + o.w) continue;
      if (
        future.vy >= 0 &&
        previousY + size <= o.y + 2 &&
        future.y + size >= o.y &&
        future.y + size <= o.y + o.h + future.vy + 2
      ) {
        future.y = o.y - size;
        future.vy = 0;
        landed = true;
      }
    }
    if (raceBotOverlapsGround(future, future.x + size / 2) && future.y + size >= groundY) {
      future.y = groundY - size;
      future.vy = 0;
      landed = true;
    }
    const collision = raceBotCollides(future, timeMs + frame * RACE_BOT_STEP_MS);
    if (collision) return collision;
    if (landed) return null;
  }
  return null;
}

function resetRaceBot(bot) {
  bot.x = bot.startX;
  bot.y = bot.startY;
  bot.vy = 0;
  bot.baseSpeed = bot.startBaseSpeed;
  bot.speed = bot.startSpeed;
  bot.gravityScale = 1;
  bot.sizeScale = 1;
  bot.isShip = false;
  bot.grounded = true;
  bot.progress = 0;
  bot.done = false;
  bot.dead = false;
  bot.finishedAtMs = 0;
  bot.jumps = 0;
  bot.airJumpCooldown = 0;
  bot.nextJumpScale = 0;
  bot.lastJumpX = 0;
  bot.lastJumpTargetX = 0;
  bot.respawnFrames = 0;
  bot.slowFrames = 0;
  bot.lastSafeX = bot.startX;
  bot.hitObstacles.clear();
}

function stepRaceBot(bot, timeMs) {
  if (bot.done) return;
  if (bot.respawnFrames > 0) {
    bot.respawnFrames--;
    if (bot.respawnFrames === 0) resetRaceBot(bot);
    return;
  }
  if (bot.slowFrames > 0) {
    bot.slowFrames--;
    return;
  }
  if (bot.airJumpCooldown > 0) bot.airJumpCooldown--;

  const size = raceBotSize(bot);
  bot.speed = Math.max(bot.speed, 3);
  bot.x += bot.speed;
  if (raceBotShouldJump(bot)) {
    const jumpScale = bot.nextJumpScale || raceBotJumpScale(bot);
    bot.nextJumpScale = 0;
    bot.vy = JUMP_VEL * jumpScale;
    bot.grounded = false;
    bot.airJumpCooldown = 8;
    bot.jumps++;
  } else if (!bot.grounded && !bot.isShip && bot.airJumpCooldown === 0 && bot.vy >= 0) {
    const imminentCollision = raceBotWouldCollideSoon(bot, timeMs);
    if (imminentCollision && imminentCollision.type !== "spikeD") {
      bot.vy = JUMP_VEL * raceBotJumpScale(bot);
      bot.airJumpCooldown = 8;
      bot.jumps++;
    }
  }

  if (bot.isShip) {
    const centerY = bot.y + size / 2;
    const targetY = raceBotShipTargetY(bot);
    bot.vy += (centerY > targetY ? SHIP_FLY : SHIP_GRAV) * bot.gravityScale;
    bot.vy = Math.max(-6.6, Math.min(6.6, bot.vy));
    bot.y += bot.vy;
    bot.y = Math.max(CEIL_Y + 2, Math.min(groundY - size - 2, bot.y));
  } else {
    const previousY = bot.y;
    bot.vy += GRAVITY * bot.gravityScale;
    bot.y += bot.vy;
    let onPlatform = false;
    for (const o of levelData.obs) {
      if (o.type !== "plat" && o.type !== "block") continue;
      if (bot.x + size <= o.x || bot.x >= o.x + o.w) continue;
      if (
        bot.vy >= 0 &&
        previousY + size <= o.y + 2 &&
        bot.y + size >= o.y &&
        bot.y + size <= o.y + o.h + bot.vy + 2
      ) {
        bot.y = o.y - size;
        bot.vy = 0;
        bot.grounded = true;
        bot.airJumpCooldown = 0;
        onPlatform = true;
      } else if (bot.vy < 0 && bot.y <= o.y + o.h && bot.y >= o.y - 2) {
        bot.vy = 1;
        bot.y = o.y + o.h;
      }
    }
    if (raceBotOverlapsGround(bot, bot.x + size / 2) && bot.y + size >= groundY) {
      bot.y = groundY - size;
      bot.vy = 0;
      bot.grounded = true;
      bot.airJumpCooldown = 0;
    } else if (!onPlatform) {
      bot.grounded = false;
    }
  }

  raceBotActivateObjects(bot);
  const collision = raceBotCollides(bot, timeMs);
  if (collision) {
    bot.deaths++;
    bot.collisions.push({
      type: collision.type,
      x: Math.round(collision.x),
      botX: Math.round(bot.x),
      y: Math.round(bot.y),
      vy: Math.round(bot.vy * 100) / 100,
      grounded: bot.grounded,
      lastJumpX: bot.lastJumpX,
      lastJumpTargetX: bot.lastJumpTargetX,
    });
    if (bot.collisions.length > 6) bot.collisions.shift();
    bot.penaltyMs += 900;
    bot.respawnFrames = Math.ceil(900 / RACE_BOT_STEP_MS);
    bot.dead = true;
    bot.vy = 0;
    return;
  }
  bot.lastSafeX = bot.x;

  const finish = levelData.obs.find((o) => o.type === "finish");
  if (finish && bot.x + size > finish.x - 10) {
    bot.done = true;
    bot.progress = 100;
    bot.finishedAtMs = timeMs;
    if (!raceWinnerId) {
      raceWinnerId = bot.userId;
      raceWinnerName = bot.name;
    }
  } else {
    const pathLength = Math.max(100, (levelData.len || 1000) - 550);
    bot.progress = Math.max(0, Math.min(99, ((bot.x - 250) / pathLength) * 100));
  }
}

function updateRaceBots(timestamp = Date.now()) {
  if (!raceMode || !raceBots.length || !raceBotStartAtMs || timestamp < raceBotStartAtMs) return;
  const lastUpdate = Math.min(...raceBots.map((bot) => bot.lastUpdateMs));
  const frames = Math.min(10000, Math.floor((timestamp - lastUpdate) / RACE_BOT_STEP_MS));
  for (let frame = 0; frame < frames; frame++) {
    const timeMs = lastUpdate + (frame + 1) * RACE_BOT_STEP_MS;
    for (const bot of raceBots) stepRaceBot(bot, timeMs);
  }
  const nextUpdate = lastUpdate + frames * RACE_BOT_STEP_MS;
  for (const bot of raceBots) {
    bot.lastUpdateMs = nextUpdate;
  }
}

function raceOpponents() {
  const localUserId = authUser && authUser.id;
  return [
    ...Array.from(racePlayers.values()).filter((player) => player.userId !== localUserId),
    ...raceBots,
  ];
}

function createRaceCode() {
  const bytes = new Uint8Array(6);
  if (window.crypto && typeof window.crypto.getRandomValues === "function") {
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => RACE_CODE_ALPHABET[byte % RACE_CODE_ALPHABET.length]).join("");
  }
  return Array.from({ length: 6 }, () =>
    RACE_CODE_ALPHABET[Math.floor(Math.random() * RACE_CODE_ALPHABET.length)]
  ).join("");
}

function updateRacePresence() {
  if (!raceChannel) return;
  const state = raceChannel.presenceState();
  racePlayers.clear();
  for (const [userId, entries] of Object.entries(state)) {
    const entry = Array.isArray(entries) ? entries[entries.length - 1] : null;
    if (!entry || typeof userId !== "string") continue;
    racePlayers.set(userId, {
      userId,
      name: String(entry.name || "Player").slice(0, 24),
      host: entry.host === true,
      powerCosmetics: Array.isArray(entry.powerCosmetics)
        ? entry.powerCosmetics.filter((id) => Boolean(racePowerForCosmetic(id)))
        : racePowerForCosmetic(entry.powerCosmetic)
          ? [entry.powerCosmetic]
          : [],
    });
    if (entry.host === true && entry.botCount !== undefined) {
      const botSettings = normalizeRaceBotSettings(entry.botCount, entry.botDifficulty || "medium");
      if (botSettings) {
        raceRoomBotCount = botSettings.count;
        raceRoomBotDifficulty = botSettings.difficulty;
      }
    }
    if (
      entry.host === true &&
      userId !== (authUser && authUser.id) &&
      Number.isInteger(entry.levelIndex) &&
      entry.levelIndex >= 0 &&
      entry.levelIndex < levels.length
    ) {
      raceHostId = userId;
      raceLevelIndex = entry.levelIndex;
    }
  }
  raceHostMissing = Boolean(raceHostId && !raceIsHost && !racePlayers.has(raceHostId));
  renderRacePlayers();
}

function renderRacePlayers() {
  const list = raceElement("race-players");
  if (!list) return;
  list.replaceChildren();
  for (const [userId, player] of racePlayers) {
    const item = document.createElement("li");
    const powerNames = player.powerCosmetics
      .map((id) => racePowerForCosmetic(id))
      .filter(Boolean)
      .map((definition) => definition.name);
    const power = powerNames.length ? ` · ${powerNames.join(", ")}` : "";
    item.textContent = `${player.name}${player.host ? " (host)" : ""}${userId === (authUser && authUser.id) ? " (you)" : ""}${power}`;
    list.appendChild(item);
  }
  for (let index = 0; index < raceRoomBotCount; index++) {
    const item = document.createElement("li");
    item.textContent = `${RACE_BOT_NAMES[index]} (CPU · ${raceRoomBotDifficulty})`;
    list.appendChild(item);
  }
  const start = raceElement("race-start");
  if (start) {
    start.hidden = !raceIsHost;
    start.disabled = racePlayers.size < 2 && raceRoomBotCount < 1;
  }
  const waiting = raceElement("race-waiting");
  if (waiting) {
    waiting.textContent = raceHostMissing
      ? "The host disconnected. Leave and create a new room."
      : raceIsHost
      ? racePlayers.size < 2
        ? raceRoomBotCount
          ? `Ready to race with ${raceRoomBotCount} CPU opponent${raceRoomBotCount === 1 ? "" : "s"}, or wait for online players.`
          : "Share the code and wait for at least one other player."
        : "Everyone is ready. Start when your opponent is ready."
      : `Waiting for the host to start on ${levels[raceLevelIndex] ? levels[raceLevelIndex].name : "the selected level"}.`;
  }
}

function showRaceRoom() {
  const setup = raceElement("race-setup");
  const panel = raceElement("race-room-panel");
  const close = raceElement("race-close");
  const leaveButtonEl = raceElement("race-leave");
  const code = raceElement("race-room-code");
  if (setup) setup.hidden = true;
  if (panel) panel.hidden = false;
  if (close) close.hidden = true;
  if (leaveButtonEl) leaveButtonEl.hidden = false;
  if (code) code.textContent = `ND-${raceRoomCode}`;
  renderRacePlayers();
}

async function connectRaceRoom(code, isHost, levelIndex) {
  if (!supabaseClient || !authUser) {
    setRaceStatus("Sign in to an account before creating or joining a race.");
    return;
  }
  if (raceChannel) await leaveRaceRoom();
  raceRoomCode = code;
  raceIsHost = isHost;
  raceHostId = isHost ? authUser.id : "";
  raceLevelIndex = levelIndex;
  if (!isHost) {
    raceRoomBotCount = 0;
    raceRoomBotDifficulty = "medium";
  }
  racePlayers.clear();
  raceBots = [];
  raceBotStartAtMs = 0;
  raceWinnerId = "";
  raceWinnerName = "";
  raceLocalFinishedAtMs = 0;
  raceHostMissing = false;
  raceEnemySlowUntilMs = 0;
  racePowerCooldowns.clear();
  racePowerPending.clear();
  racePowerMessage = "";
  racePowerMessageUntilMs = 0;
  racePowerFx = null;
  setRaceStatus("Connecting to race room…");

  const channel = supabaseClient.channel(`race:${code}`, {
    config: { presence: { key: authUser.id } },
  });
  raceChannel = channel;
  channel
    .on("presence", { event: "sync" }, () => updateRacePresence())
    .on("broadcast", { event: "race_join" }, async ({ payload }) => {
      if (!raceIsHost || !raceChannel || !payload || payload.userId === authUser.id) return;
      await raceChannel.send({
        type: "broadcast",
        event: "race_room",
        payload: {
          hostId: raceHostId,
          levelIndex: raceLevelIndex,
          botCount: raceRoomBotCount,
          botDifficulty: raceRoomBotDifficulty,
        },
      });
    })
    .on("broadcast", { event: "race_room" }, ({ payload }) => {
      if (!payload || typeof payload.hostId !== "string" || !Number.isInteger(payload.levelIndex)) return;
      if (payload.levelIndex < 0 || payload.levelIndex >= levels.length) return;
      if (payload.botCount !== undefined) {
        const botSettings = normalizeRaceBotSettings(
          payload.botCount,
          payload.botDifficulty || "medium"
        );
        if (!botSettings) return;
        raceRoomBotCount = botSettings.count;
        raceRoomBotDifficulty = botSettings.difficulty;
      }
      raceHostId = payload.hostId;
      raceLevelIndex = payload.levelIndex;
      renderRacePlayers();
    })
    .on("broadcast", { event: "race_start" }, ({ payload }) => {
      const botSettings = normalizeRaceBotSettings(
        payload && payload.botCount !== undefined ? payload.botCount : 0,
        payload && payload.botDifficulty ? payload.botDifficulty : "medium"
      );
      if (
        !payload ||
        payload.hostId !== raceHostId ||
        !Number.isInteger(payload.levelIndex) ||
        payload.levelIndex < 0 ||
        payload.levelIndex >= levels.length ||
        !Number.isFinite(payload.startInMs) ||
        payload.startInMs < 1000 ||
        payload.startInMs > 10000 ||
        !botSettings
      ) return;
      startMultiplayerRace(payload.levelIndex, Date.now() + payload.startInMs, botSettings);
    })
    .on("broadcast", { event: "race_state" }, ({ payload }) => {
      if (
        !payload ||
        typeof payload.userId !== "string" ||
        payload.userId === (authUser && authUser.id) ||
        !racePlayers.has(payload.userId) ||
        !Number.isFinite(payload.x) ||
        !Number.isFinite(payload.y) ||
        !Number.isFinite(payload.progress)
      ) return;
      const player = racePlayers.get(payload.userId);
      player.x = payload.x;
      player.y = payload.y;
      player.progress = Math.max(0, Math.min(100, payload.progress));
      player.dead = payload.dead === true;
      player.done = payload.done === true;
      player.isShip = payload.isShip === true;
      if (Number.isInteger(payload.deaths)) player.deaths = payload.deaths;
      if (player.done && !player.finishedAtMs) {
        player.finishedAtMs =
          Number.isFinite(payload.finishedAtMs) && payload.finishedAtMs > 0
            ? payload.finishedAtMs
            : Date.now();
      }
      if (player.done && !raceWinnerId) {
        raceWinnerId = payload.userId;
        raceWinnerName = player.name;
      }
    })
    .on("broadcast", { event: "race_power" }, ({ payload }) => {
      if (
        !raceMode ||
        !raceStartedAtMs ||
        !payload ||
        typeof payload.userId !== "string" ||
        payload.userId === (authUser && authUser.id)
      ) return;
      const player = racePlayers.get(payload.userId);
      const power = racePowerForCosmetic(payload.cosmeticId);
      const botTargetId = typeof payload.targetBotId === "string" ? payload.targetBotId : "";
      const botTarget = botTargetId
        ? raceBots.find((bot) => bot.userId === botTargetId && !bot.done)
        : null;
      if (
        !player ||
        !power ||
        payload.power !== power.id ||
        !Number.isFinite(payload.x) ||
        !Number.isFinite(payload.y) ||
        (botTargetId && !botTarget) ||
        !player.powerCosmetics.includes(payload.cosmeticId) ||
        (player.lastPowerAt && player.lastPowerAt[power.id] &&
          Date.now() - player.lastPowerAt[power.id] < power.cooldownMs)
      ) return;
      if (!player.lastPowerAt) player.lastPowerAt = {};
      player.lastPowerAt[power.id] = Date.now();
      if (botTarget) {
        botTarget.penaltyMs += power.slowDurationMs;
        botTarget.slowFrames += Math.ceil(power.slowDurationMs / RACE_BOT_STEP_MS);
        racePowerMessage = `${player.name} slowed ${botTarget.name}!`;
      } else {
        raceEnemySlowUntilMs = Math.max(raceEnemySlowUntilMs, Date.now() + power.slowDurationMs);
        racePowerMessage = power.id === "toxic_bloom"
          ? `${player.name}'s Toxic Bloom poisoned you!`
          : power.id === "aurora_flash"
            ? `${player.name}'s aurora dazzled you!`
            : power.id === "gravity_well"
              ? `${player.name}'s Gravity Well pulled you in!`
              : `${player.name}'s ${power.name} hit!`;
      }
      racePowerMessageUntilMs = Date.now() + power.slowDurationMs;
      racePowerFx = {
        type: power.id,
        fromX: payload.x,
        fromY: payload.y,
        toX: botTarget ? botTarget.x : undefined,
        toY: botTarget ? botTarget.y : undefined,
        startedAt: Date.now(),
        duration: power.effectDurationMs,
      };
    });
  try {
    await new Promise((resolve, reject) => {
      channel.subscribe((status, error) => {
        if (status === "SUBSCRIBED") resolve();
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          reject(error || new Error(`Race channel ${status.toLowerCase()}`));
        }
      });
    });
    if (raceChannel !== channel) return;
    const trackStatus = await channel.track({
      name: racePlayerName(),
      host: isHost,
      levelIndex: isHost ? levelIndex : null,
      botCount: isHost ? raceRoomBotCount : 0,
      botDifficulty: isHost ? raceRoomBotDifficulty : "medium",
      powerCosmetics: racePowerCosmetics(),
      joinedAt: Date.now(),
    });
    if (trackStatus !== "ok") throw new Error(`Presence tracking failed (${trackStatus})`);
    updateRacePresence();
    showRaceRoom();
    setRaceStatus(isHost ? "Race room created. Share the code with your opponent." : "Joined race room.");
    if (!isHost) {
      const status = await channel.send({
        type: "broadcast",
        event: "race_join",
        payload: { userId: authUser.id },
      });
      if (status !== "ok") setRaceStatus(`Could not announce race-room entry (${status}).`);
    } else {
      const status = await channel.send({
        type: "broadcast",
        event: "race_room",
        payload: {
          hostId: authUser.id,
          levelIndex,
          botCount: raceRoomBotCount,
          botDifficulty: raceRoomBotDifficulty,
        },
      });
      if (status !== "ok") setRaceStatus(`Could not announce race-room details (${status}).`);
    }
  } catch (error) {
    if (raceChannel === channel) await leaveRaceRoom();
    setRaceStatus(`Could not connect to race room: ${error.message}`);
  }
}

async function leaveRaceRoom() {
  const channel = raceChannel;
  raceChannel = null;
  raceRoomCode = "";
  raceIsHost = false;
  raceHostId = "";
  raceMode = false;
  raceStartAtMs = 0;
  raceStartedAtMs = 0;
  raceWinnerId = "";
  raceWinnerName = "";
  raceLocalFinishedAtMs = 0;
  raceHostMissing = false;
  raceEnemySlowUntilMs = 0;
  raceBots = [];
  raceBotStartAtMs = 0;
  racePowerCooldowns.clear();
  racePowerPending.clear();
  racePowerMessage = "";
  racePowerMessageUntilMs = 0;
  racePowerFx = null;
  if (racePracticeModeCaptured) {
    practiceMode = racePreviousPracticeMode;
    racePreviousPracticeMode = false;
    racePracticeModeCaptured = false;
  }
  racePlayers.clear();
  if (channel && supabaseClient) {
    const status = await supabaseClient.removeChannel(channel);
    if (status !== "ok") console.warn("[race] Could not leave race room:", status);
  }
}

function startMultiplayerRace(levelIndex, startAt, botSettings = { count: 0, difficulty: "medium" }) {
  const validatedBotSettings = normalizeRaceBotSettings(botSettings.count, botSettings.difficulty);
  if (!validatedBotSettings) return;
  raceLevelIndex = levelIndex;
  raceMode = true;
  raceWinnerId = "";
  raceWinnerName = "";
  raceLocalFinishedAtMs = 0;
  raceStartAtMs = startAt;
  raceStartedAtMs = 0;
  createRaceBots(validatedBotSettings, startAt);
  racePreviousPracticeMode = practiceMode;
  racePracticeModeCaptured = true;
  const modal = raceElement("race-modal");
  if (modal) modal.hidden = true;
  practiceMode = false;
  startLevel(levelIndex);
}

function startSoloBotRace() {
  const levelSelect = raceElement("race-level");
  const levelIndex = Number(levelSelect && levelSelect.value);
  const botSettings = selectedRaceBotSettings();
  if (!Number.isInteger(levelIndex) || levelIndex < 0 || levelIndex >= levels.length) {
    setRaceStatus("Choose a valid built-in level.");
    return;
  }
  if (!botSettings || botSettings.count < 1) {
    setRaceStatus("Choose at least one CPU racer.");
    return;
  }
  raceRoomBotCount = botSettings.count;
  raceRoomBotDifficulty = botSettings.difficulty;
  raceChannel = null;
  raceIsHost = false;
  raceHostId = "";
  raceRoomCode = "";
  startMultiplayerRace(levelIndex, Date.now() + 5000, botSettings);
}

async function startRaceFromLobby() {
  if (!raceChannel || !raceIsHost || (racePlayers.size < 2 && raceRoomBotCount < 1)) return;
  const botSettings = normalizeRaceBotSettings(raceRoomBotCount, raceRoomBotDifficulty);
  if (!botSettings) return;
  const payload = {
    hostId: raceHostId,
    levelIndex: raceLevelIndex,
    startInMs: 5000,
    botCount: botSettings.count,
    botDifficulty: botSettings.difficulty,
  };
  const status = await raceChannel.send({
    type: "broadcast",
    event: "race_start",
    payload,
  });
  if (status !== "ok") {
    setRaceStatus(`Could not broadcast race start (${status}).`);
    return;
  }
  startMultiplayerRace(payload.levelIndex, Date.now() + payload.startInMs, botSettings);
}

function normalizeRaceCode(value) {
  const code = String(value || "").trim().toUpperCase().replace(/^ND-/, "");
  return /^[A-HJ-NP-Z2-9]{6}$/.test(code) ? code : "";
}

function racePowerForCosmetic(cosmeticId) {
  return RACE_POWER_DEFINITIONS.find((power) => power.cosmeticId === cosmeticId) || null;
}

function racePowerForId(powerId) {
  return RACE_POWER_DEFINITIONS.find((power) => power.id === powerId) || null;
}

function racePowerCosmetics() {
  const equipped = new Set();
  if (playerShipItem === "ship_kunai" && playerShipData && playerShipData.style === "kunai") {
    equipped.add("ship_kunai");
  }
  if (
    playerTrailItem === "trail_shuriken" &&
    playerTrailData &&
    playerTrailData.style === "shuriken"
  ) equipped.add("trail_shuriken");
  if (
    RACE_POWER_DEFINITIONS.some(
      (power) => power.category === "gradient" && power.cosmeticId === playerGradientItem
    ) &&
    playerGradientData
  ) equipped.add(playerGradientItem);
  if (
    RACE_POWER_DEFINITIONS.some(
      (power) => power.category === "effect" && power.cosmeticId === playerEffectItem
    ) &&
    playerEffectData
  ) equipped.add(playerEffectItem);
  return RACE_POWER_DEFINITIONS.filter((power) => equipped.has(power.cosmeticId));
}

function racePowerButtonRect(index) {
  const w = Math.min(196, W - 24);
  return { x: W - w - 12, y: H - 108 - index * 46, w, h: 40 };
}

async function activateRacePower(powerId) {
  const power = racePowerCosmetics().find((item) => item.id === powerId);
  const soloBotRace = raceMode && !raceChannel && raceBots.length > 0;
  const opponents = raceOpponents();
  const remoteTarget = Array.from(racePlayers.values()).find(
    (player) => player.userId !== (authUser && authUser.id)
  );
  const botTarget = remoteTarget
    ? null
    : raceBots
        .filter((bot) => !bot.done)
        .sort((a, b) => b.progress - a.progress)[0] || null;
  if (
    !raceMode ||
    (!raceChannel && !soloBotRace) ||
    (raceChannel && !authUser) ||
    !power ||
    gameState !== "playing" ||
    P.dead ||
    P.done ||
    !raceStartedAtMs ||
    Date.now() < raceStartAtMs ||
    opponents.length < 1 ||
    racePowerPending.has(power.id) ||
    Date.now() < (racePowerCooldowns.get(power.id) || 0)
  ) return false;

  racePowerPending.add(power.id);
  try {
    if (raceChannel) {
      const status = await raceChannel.send({
        type: "broadcast",
        event: "race_power",
        payload: {
          userId: authUser.id,
          power: power.id,
          cosmeticId: power.cosmeticId,
          x: P.x,
          y: P.y,
          targetBotId: botTarget ? botTarget.userId : "",
        },
      });
      if (status !== "ok") {
        racePowerMessage = `Power failed (${status})`;
        racePowerMessageUntilMs = Date.now() + 2200;
        return false;
      }
    } else if (!botTarget) {
      return false;
    }
    if (botTarget) {
      botTarget.penaltyMs += power.slowDurationMs;
      botTarget.slowFrames += Math.ceil(power.slowDurationMs / RACE_BOT_STEP_MS);
    }
    racePowerCooldowns.set(power.id, Date.now() + power.cooldownMs);
    racePowerMessage = `${power.name} activated!`;
    racePowerMessageUntilMs = Date.now() + 1800;
    racePowerFx = {
      type: power.id,
      fromX: P.x,
      fromY: P.y,
      toX: botTarget && Number.isFinite(botTarget.x)
        ? botTarget.x
        : remoteTarget && Number.isFinite(remoteTarget.x)
          ? remoteTarget.x
          : P.x + W * 0.6,
      toY: botTarget && Number.isFinite(botTarget.y)
        ? botTarget.y
        : remoteTarget && Number.isFinite(remoteTarget.y)
          ? remoteTarget.y
          : P.y,
      startedAt: Date.now(),
      duration: power.effectDurationMs,
    };
    return true;
  } catch (error) {
    racePowerMessage = `Power failed: ${error.message}`;
    racePowerMessageUntilMs = Date.now() + 2200;
    return false;
  } finally {
    racePowerPending.delete(power.id);
  }
}

function openRaceLobby() {
  const modal = raceElement("race-modal");
  const levelSelect = raceElement("race-level");
  if (!modal || !levelSelect) return;
  levelSelect.replaceChildren();
  const standardLevels = document.createElement("optgroup");
  const midLevels = document.createElement("optgroup");
  const amateurLevels = document.createElement("optgroup");
  standardLevels.label = "Hard";
  midLevels.label = "Mid";
  amateurLevels.label = "Amateur · Beginner friendly";
  levels.forEach((level, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = level.name;
    const category = levelCategoryOf(level);
    (category === "amateur" ? amateurLevels : category === "mid" ? midLevels : standardLevels)
      .appendChild(option);
  });
  levelSelect.appendChild(standardLevels);
  levelSelect.appendChild(midLevels);
  levelSelect.appendChild(amateurLevels);
  const setup = raceElement("race-setup");
  const panel = raceElement("race-room-panel");
  const close = raceElement("race-close");
  const leaveButtonEl = raceElement("race-leave");
  const signedIn = Boolean(authUser && supabaseClient);
  if (setup) setup.hidden = false;
  if (panel) panel.hidden = true;
  if (close) close.hidden = false;
  if (leaveButtonEl) leaveButtonEl.hidden = true;
  for (const id of ["race-create", "race-join", "race-code-input"]) {
    const control = raceElement(id);
    if (control) control.disabled = !signedIn;
  }
  setRaceStatus(
    signedIn
      ? "Race solo against bots, or create a room and invite another player."
      : "Race solo against bots now. Sign in to create or join online rooms."
  );
  modal.hidden = false;

  raceElement("race-vs-bots").onclick = () => startSoloBotRace();
  raceElement("race-create").onclick = () => {
    const selected = Number(levelSelect.value);
    if (!Number.isInteger(selected) || selected < 0 || selected >= levels.length) {
      setRaceStatus("Choose a valid built-in level.");
      return;
    }
    const botSettings = selectedRaceBotSettings();
    if (!botSettings) {
      setRaceStatus("Choose valid CPU racer settings.");
      return;
    }
    raceRoomBotCount = botSettings.count;
    raceRoomBotDifficulty = botSettings.difficulty;
    connectRaceRoom(createRaceCode(), true, selected);
  };
  raceElement("race-join").onclick = () => {
    const input = raceElement("race-code-input");
    const code = normalizeRaceCode(input && input.value);
    if (!code) {
      setRaceStatus("Enter the six-character room code.");
      return;
    }
    connectRaceRoom(code, false, 0);
  };
  raceElement("race-start").onclick = () => startRaceFromLobby();
  raceElement("race-copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(`ND-${raceRoomCode}`);
      setRaceStatus("Room code copied.");
    } catch (error) {
      setRaceStatus(`Could not copy the room code: ${error.message}`);
    }
  };
  raceElement("race-share").onclick = async () => {
    const url = `${window.location.origin}${window.location.pathname}?race=${raceRoomCode}`;
    const text = "Join my Neon Dash race!";
    if (navigator.share) {
      try {
        await navigator.share({ title: "Neon Dash race", text, url });
        setRaceStatus("Invite shared.");
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setRaceStatus("Invite link copied — send it to your friend.");
    } catch (error) {
      setRaceStatus(`Could not share the invite: ${error.message}`);
    }
  };
  const leaveRoom = async () => {
    await leaveRaceRoom();
    modal.hidden = true;
    const setupPanel = raceElement("race-setup");
    const roomPanel = raceElement("race-room-panel");
    const closeButton = raceElement("race-close");
    const leaveButton = raceElement("race-leave");
    if (setupPanel) setupPanel.hidden = false;
    if (roomPanel) roomPanel.hidden = true;
    if (closeButton) closeButton.hidden = false;
    if (leaveButton) leaveButton.hidden = true;
    setRaceStatus("");
  };
  raceElement("race-close").onclick = leaveRoom;
  raceElement("race-leave").onclick = leaveRoom;
}

function sendRaceState() {
  if (!raceMode || !raceChannel || !authUser) return;
  const timestamp = Date.now();
  if (timestamp - raceLastStateAtMs < 150) return;
  raceLastStateAtMs = timestamp;
  const payload = {
    userId: authUser.id,
    x: P.x,
    y: P.y,
    progress: getProgress(),
    dead: P.dead,
    done: P.done,
    isShip: P.isShip,
    deaths: deathNum,
    finishedAtMs: P.done && raceStartedAtMs ? raceLocalFinishedAtMs || Date.now() : 0,
  };
  raceChannel
    .send({ type: "broadcast", event: "race_state", payload })
    .then((status) => {
      if (status !== "ok") console.warn("[race] Could not send player state:", status);
    })
    .catch((error) => console.warn("[race] Could not send player state:", error.message));
}

function raceStandings() {
  const rows = [];
  const localUserId = authUser && authUser.id;
  for (const player of racePlayers.values()) {
    if (player.userId === localUserId) continue;
    rows.push({
      name: player.name,
      done: player.done === true,
      finishedAtMs: player.finishedAtMs || 0,
      progress: player.progress || 0,
      deaths: Number.isInteger(player.deaths) ? player.deaths : 0,
      isBot: false,
    });
  }
  for (const bot of raceBots) {
    rows.push({
      name: bot.name + " (CPU)",
      done: bot.done === true,
      finishedAtMs: bot.finishedAtMs || 0,
      progress: bot.progress || 0,
      deaths: bot.deaths || 0,
      isBot: true,
    });
  }
  rows.push({
    name: racePlayerName() + " (you)",
    done: P.done === true,
    finishedAtMs: raceLocalFinishedAtMs || 0,
    progress: getProgress(),
    deaths: deathNum,
    isBot: false,
    isLocal: true,
  });
  rows.sort((a, b) => {
    if (a.done !== b.done) return a.done ? -1 : 1;
    if (a.done && b.done) return (a.finishedAtMs || Infinity) - (b.finishedAtMs || Infinity);
    return (b.progress || 0) - (a.progress || 0);
  });
  return rows;
}

function drawRaceResults() {
  if (!raceMode || !raceWinnerId || !raceStartedAtMs) return;
  const rows = raceStandings();
  const rowH = 20;
  const panelW = Math.min(340, W - 40);
  const panelH = 34 + rows.length * rowH + 8;
  const px = W / 2 - panelW / 2;
  const py = Math.min(96, H * 0.16);

  ctx.save();
  ctx.fillStyle = "rgba(8, 8, 20, 0.78)";
  ctx.strokeStyle = "rgba(120, 220, 255, 0.45)";
  ctx.lineWidth = 1.5;
  rRect(px, py, panelW, panelH, 10);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = "#9be8ff";
  ctx.fillText("RACE RESULTS", W / 2, py + 20);

  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  rows.forEach((row, i) => {
    const ry = py + 38 + i * rowH;
    const medal = i === 0 ? "#ffd43b" : i === 1 ? "#c0c8d8" : i === 2 ? "#e8a06a" : "rgba(255,255,255,0.55)";
    let result;
    if (row.done && row.finishedAtMs > raceStartedAtMs) {
      result = ((row.finishedAtMs - raceStartedAtMs) / 1000).toFixed(1) + "s";
    } else {
      result = Math.round(row.progress || 0) + "%";
    }
    ctx.textAlign = "left";
    ctx.fillStyle = medal;
    ctx.fillText(`${i + 1}.`, px + 14, ry);
    ctx.fillStyle = row.isLocal ? "#7dffb2" : "#e8ecff";
    ctx.fillText(row.name, px + 34, ry, panelW * 0.45);
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillText(result, px + panelW - 78, ry);
    ctx.fillStyle = row.deaths > 0 ? "#ff8f8f" : "rgba(255,255,255,0.35)";
    ctx.fillText("✕" + row.deaths, px + panelW - 14, ry);
  });
  ctx.restore();
}

function drawRaceOpponents() {
  if (!raceMode) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.font = "bold 12px system-ui, sans-serif";
  for (const player of raceOpponents()) {
    if (
      !Number.isFinite(player.x) ||
      !Number.isFinite(player.y) ||
      player.dead
    ) continue;
    const x = player.x - cameraX;
    if (x < -PS || x > W + PS) continue;
    ctx.globalAlpha = 0.55;
    ctx.shadowColor = player.isBot ? "#ff66cc" : "#44ddff";
    ctx.shadowBlur = 14;
    ctx.fillStyle = player.isBot ? "#ff66cc" : "#44ddff";
    ctx.fillRect(x, player.y, PS, PS);
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff";
    ctx.fillText(player.name, x + PS / 2, player.y - 8);
  }
  ctx.restore();
}

function drawRacePowerEffect() {
  if (!racePowerFx) return;
  const elapsed = Date.now() - racePowerFx.startedAt;
  const progress = elapsed / racePowerFx.duration;
  if (progress >= 1) {
    racePowerFx = null;
    return;
  }
  const power = racePowerForId(racePowerFx.type);
  if (!power) {
    racePowerFx = null;
    return;
  }
  ctx.save();
  const toX = (Number.isFinite(racePowerFx.toX) ? racePowerFx.toX : P.x) - cameraX + PS / 2;
  const toY = (Number.isFinite(racePowerFx.toY) ? racePowerFx.toY : P.y) + PS / 2;
  if (power.effect === "kunai") {
    const fromX = racePowerFx.fromX - cameraX + PS / 2;
    const fromY = racePowerFx.fromY + PS / 2;
    const x = fromX + (toX - fromX) * progress;
    const y = fromY + (toY - fromY) * progress;
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(toY - fromY, toX - fromX));
    ctx.globalAlpha = Math.min(1, (1 - progress) * 2.4);
    drawKunaiShip(ctx, PS * 0.9, NINJA_COSMETIC_ACCENT);
  } else if (power.effect === "shuriken") {
    const fromX = racePowerFx.fromX - cameraX + PS / 2;
    const fromY = racePowerFx.fromY + PS / 2;
    const angle = Math.atan2(toY - fromY, toX - fromX);
    for (let shard = 0; shard < 3; shard++) {
      const delay = shard * 0.19;
      const shardProgress = Math.max(0, Math.min(1, (progress - delay) / (1 - delay)));
      const x = fromX + (toX - fromX) * shardProgress;
      const y = fromY + (toY - fromY) * shardProgress;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle + elapsed * 0.015 + shard * 0.7);
      ctx.globalAlpha = shardProgress === 0 && progress < delay
        ? 0
        : Math.min(1, (1 - shardProgress) * 2.2);
      drawShurikenTrail(ctx, PS * 0.52, "#ff643d", elapsed * 0.02 + shard);
      ctx.restore();
    }
  } else if (power.effect === "toxic") {
    const radius = 34 + progress * Math.max(W, H) * 0.3;
    const glow = ctx.createRadialGradient(toX, toY, 8, toX, toY, radius);
    glow.addColorStop(0, "rgba(156, 255, 87, 0.72)");
    glow.addColorStop(0.55, "rgba(86, 220, 54, 0.34)");
    glow.addColorStop(1, "rgba(86, 220, 54, 0)");
    ctx.globalAlpha = Math.sin(progress * Math.PI) * 0.9;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(toX, toY, radius, 0, Math.PI * 2);
    ctx.fill();
    for (let spore = 0; spore < 7; spore++) {
      const angle = spore * (Math.PI * 2 / 7) + elapsed * 0.002;
      const orbit = 12 + progress * 50 + Math.sin(elapsed * 0.01 + spore) * 8;
      ctx.globalAlpha = (1 - progress) * 0.85;
      ctx.fillStyle = spore % 2 ? "#d4ff4f" : "#59f36d";
      ctx.beginPath();
      ctx.arc(toX + Math.cos(angle) * orbit, toY + Math.sin(angle) * orbit, 4 + (spore % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (power.effect === "aurora") {
    const alpha = Math.sin(progress * Math.PI) * 0.42;
    const glow = ctx.createLinearGradient(0, 0, W, H);
    glow.addColorStop(0, "#35ffbc");
    glow.addColorStop(0.35, "#61c9ff");
    glow.addColorStop(0.68, "#a87bff");
    glow.addColorStop(1, "#ff77ca");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    const radius = 30 + progress * Math.max(W, H) * 0.42;
    ctx.globalAlpha = (1 - progress) * 0.9;
    ctx.strokeStyle = "#b8fff0";
    ctx.lineWidth = Math.max(2, 14 * (1 - progress));
    ctx.shadowColor = "#6bf5ff";
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(toX, toY, radius, 0, Math.PI * 2);
    ctx.stroke();
  } else if (power.effect === "gravity") {
    const radius = 28 + progress * Math.max(W, H) * 0.26;
    const gradient = ctx.createRadialGradient(toX, toY, 2, toX, toY, radius);
    gradient.addColorStop(0, "rgba(10, 5, 28, 0.92)");
    gradient.addColorStop(0.35, colorAlpha(power.color, 0.72));
    gradient.addColorStop(1, colorAlpha(power.color, 0));
    ctx.globalAlpha = Math.sin(progress * Math.PI) * 0.9;
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(toX, toY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#e3d6ff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(toX, toY, radius * 0.72, radius * 0.32, elapsed * 0.003, 0, Math.PI * 2);
    ctx.stroke();
  } else if (power.effect === "spark" || power.effect === "comet") {
    for (let spark = 0; spark < 8; spark++) {
      const angle = spark * (Math.PI * 2 / 8) + elapsed * 0.002;
      const distance = 14 + progress * Math.max(W, H) * 0.2;
      const x = toX + Math.cos(angle) * distance;
      const y = toY + Math.sin(angle) * distance;
      const size = (power.effect === "comet" ? 7 : 4) * (1 - progress);
      ctx.globalAlpha = (1 - progress) * 0.95;
      ctx.strokeStyle = spark % 2 ? "#fff6b0" : power.color;
      ctx.lineWidth = power.effect === "comet" ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(x - size, y);
      ctx.lineTo(x + size, y);
      ctx.moveTo(x, y - size);
      ctx.lineTo(x, y + size);
      ctx.stroke();
    }
  } else {
    const radius = 24 + progress * Math.max(W, H) * 0.34;
    const rings = power.effect === "pulse" ? 3 : 2;
    for (let ring = 0; ring < rings; ring++) {
      const ringProgress = Math.max(0, Math.min(1, progress + ring * 0.16));
      ctx.globalAlpha = (1 - ringProgress) * 0.82;
      ctx.strokeStyle = ring === 1 ? "#fff" : power.color;
      ctx.lineWidth = Math.max(2, 8 * (1 - ringProgress));
      ctx.shadowColor = power.color;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(toX, toY, radius * ringProgress, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (power.effect === "flare" || power.effect === "surge" || power.effect === "candy") {
      ctx.globalAlpha = Math.sin(progress * Math.PI) * (power.effect === "flare" ? 0.28 : 0.22);
      const flash = ctx.createLinearGradient(0, 0, W, H);
      flash.addColorStop(0, colorAlpha(power.color, 0.12));
      flash.addColorStop(0.5, colorAlpha(power.color, 0.76));
      flash.addColorStop(1, colorAlpha(power.color, 0.12));
      ctx.fillStyle = flash;
      ctx.fillRect(0, 0, W, H);
    }
  }
  ctx.restore();
}

function drawRaceHUD() {
  if (!raceMode) return;
  const remaining = raceStartAtMs ? Math.max(0, raceStartAtMs - Date.now()) : 0;
  if (raceStartAtMs && remaining <= 0) {
    raceStartAtMs = 0;
    raceStartedAtMs = Date.now();
  }
  ctx.save();
  ctx.textAlign = "left";
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.fillStyle = "rgba(8, 8, 17, 0.72)";
  rRect(12, 12, Math.min(220, W - 24), 42, 8);
  ctx.fill();
  ctx.fillStyle = "#44ddff";
  const elapsed = raceStartedAtMs ? `${((Date.now() - raceStartedAtMs) / 1000).toFixed(1)}s` : "Waiting";
  ctx.fillText(`RACE  ${elapsed}`, 24, 30);
  const opponents = raceOpponents()
    .sort((a, b) => (b.progress || 0) - (a.progress || 0));
  const leader = opponents[0];
  if (leader) {
    ctx.fillStyle = "#fff";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText(`${leader.name}: ${Math.round(leader.progress || 0)}%`, 24, 47);
  }
  if (remaining > 0) {
    ctx.textAlign = "center";
    ctx.font = `bold ${Math.min(96, H * 0.18)}px system-ui, sans-serif`;
    ctx.fillStyle = "#fff";
    ctx.shadowColor = "#44ddff";
    ctx.shadowBlur = 22;
    ctx.fillText(String(Math.max(1, Math.ceil(remaining / 1000))), W / 2, H * 0.42);
  } else if (raceWinnerId) {
    const winner = raceWinnerId === raceLocalPlayerId() ? "You" : raceWinnerName;
    ctx.textAlign = "center";
    ctx.font = "bold 18px system-ui, sans-serif";
    ctx.fillStyle = "#ffe79a";
    ctx.fillText(`${winner} finished first`, W / 2, 78);
  } else if (raceHostMissing || (raceChannel && racePlayers.size <= 1 && !raceBots.length)) {
    ctx.textAlign = "center";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillStyle = "#ffe79a";
    ctx.fillText(raceHostMissing ? "Host disconnected" : "Opponent disconnected", W / 2, 78);
  }

  const powers = racePowerCosmetics();
  const displayedPowers = powers.length ? powers : [null];
  displayedPowers.forEach((power, index) => {
    const powerButton = racePowerButtonRect(index);
    const cooldownSeconds = power
      ? Math.ceil(Math.max(0, (racePowerCooldowns.get(power.id) || 0) - Date.now()) / 1000)
      : 0;
    const enabled =
      Boolean(power) &&
      raceOpponents().length > 0 &&
      cooldownSeconds === 0 &&
      !racePowerPending.has(power.id) &&
      gameState === "playing" &&
      raceStartedAtMs > 0;
    ctx.globalAlpha = power ? 1 : 0.72;
    ctx.fillStyle = enabled ? colorAlpha(power.color, 0.24) : "rgba(255,255,255,0.07)";
    ctx.strokeStyle = enabled ? power.color : "rgba(255,255,255,0.24)";
    ctx.lineWidth = 1.5;
    rRect(powerButton.x, powerButton.y, powerButton.w, powerButton.h, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = enabled ? "#fff" : "rgba(255,255,255,0.62)";
    ctx.textAlign = "center";
    ctx.font = "bold 11px system-ui, sans-serif";
    const label = !power
      ? "POWER LOCKED"
      : racePowerPending.has(power.id)
        ? `${power.name.toUpperCase()}…`
        : cooldownSeconds > 0
          ? `${power.name.toUpperCase()}  ${cooldownSeconds}s`
          : `${power.name.toUpperCase()}  [${power.keyLabel}]`;
    ctx.fillText(label, powerButton.x + powerButton.w / 2, powerButton.y + 25);
    ctx.globalAlpha = 1;
  });
  const slowRemaining = Math.max(0, raceEnemySlowUntilMs - Date.now());
  if (slowRemaining > 0) {
    ctx.fillStyle = "#ffb5e5";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`SLOWED  ${(slowRemaining / 1000).toFixed(1)}s`, W / 2, H * 0.58);
  } else if (racePowerMessage && Date.now() < racePowerMessageUntilMs) {
    ctx.fillStyle = "#ffb5e5";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(racePowerMessage, W / 2, H * 0.58);
  } else if (!powers.length) {
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    const button = racePowerButtonRect(0);
    ctx.fillText("Equip a power cosmetic", button.x + button.w / 2, button.y - 6);
  }
  ctx.restore();
}

function makeCloudSnapshot() {
  return {
    version: 1,
    game: { bestProgress: bestProg, totalAttempts, coins: coinsGot },
    profile: { name: playerName, skin: playerSkin, color: playerColor },
    editor: { levels: editorLevels },
  };
}

function mergeCloudSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return;
  const game = snapshot.game && typeof snapshot.game === "object" ? snapshot.game : {};
  const mergeMaxValues = (localValues, cloudValues) => {
    const merged = {};
    if (cloudValues && typeof cloudValues === "object") Object.assign(merged, cloudValues);
    if (localValues && typeof localValues === "object") {
      for (const [key, value] of Object.entries(localValues)) {
        const cloudValue = Number(merged[key]);
        const localValue = Number(value);
        if (Number.isFinite(localValue)) {
          merged[key] = Number.isFinite(cloudValue) ? Math.max(cloudValue, localValue) : localValue;
        }
      }
    }
    return merged;
  };
  bestProg = mergeMaxValues(bestProg, game.bestProgress);
  totalAttempts = mergeMaxValues(totalAttempts, game.totalAttempts);

  const cloudCoins = game.coins && typeof game.coins === "object" ? game.coins : {};
  const mergedCoins = { ...cloudCoins };
  for (const [levelId, coins] of Object.entries(coinsGot)) {
    mergedCoins[levelId] = { ...(cloudCoins[levelId] || {}), ...(coins || {}) };
  }
  coinsGot = mergedCoins;

  const profile = snapshot.profile && typeof snapshot.profile === "object" ? snapshot.profile : {};
  if (typeof profile.name === "string" && profile.name.trim()) {
    playerName = profile.name.trim().slice(0, 18);
  }
  if (PLAYER_SKINS.some((skin) => skin.id === profile.skin)) playerSkin = profile.skin;
  if (typeof profile.color === "string" && /^#[0-9a-f]{6}$/i.test(profile.color)) {
    playerColor = profile.color.toUpperCase();
  }

  const cloudLevels = Array.isArray(snapshot.editor && snapshot.editor.levels)
    ? snapshot.editor.levels
    : [];
  const mergedLevels = [];
  const addLevelIfMissing = (level) => {
    if (!level || typeof level.name !== "string" || !Array.isArray(level.objs)) return;
    const alreadyPresent = mergedLevels.some(
      (saved) =>
        saved.name === level.name && JSON.stringify(saved.objs) === JSON.stringify(level.objs)
    );
    if (!alreadyPresent) mergedLevels.push(level);
  };
  for (const level of cloudLevels) {
    addLevelIfMissing(level);
  }
  for (const level of editorLevels) addLevelIfMissing(level);
  editorLevels = mergedLevels;

  save();
  savePlayerProfile();
  persistEditorStore();
}

async function uploadCloudSave() {
  if (!supabaseClient || !authUser) return;
  const userId = authUser.id;
  try {
    const { error } = await supabaseClient.rpc("save_player_snapshot", {
      p_save_data: makeCloudSnapshot(),
    });
    if (authUser && authUser.id === userId) {
      showAccountMessage(error ? `Cloud save failed: ${error.message}` : "Cloud save synced");
    }
  } catch (error) {
    if (authUser && authUser.id === userId) {
      showAccountMessage(`Cloud save failed: ${error.message}`);
    }
  }
}

function queueCloudSave() {
  if (!supabaseClient || !authUser) return;
  if (cloudSaveTimer !== null) clearTimeout(cloudSaveTimer);
  cloudSaveTimer = setTimeout(() => {
    cloudSaveTimer = null;
    uploadCloudSave();
  }, 800);
}

async function loadCloudSave(userId) {
  if (!supabaseClient || !authUser || authUser.id !== userId) return;
  let result;
  try {
    result = await supabaseClient
      .from("player_saves")
      .select("save_data")
      .eq("user_id", userId)
      .maybeSingle();
  } catch (error) {
    showAccountMessage(`Cloud save failed: ${error.message}`);
    return;
  }
  const { data, error } = result;
  if (!authUser || authUser.id !== userId) return;
  if (error) {
    showAccountMessage(`Cloud save failed: ${error.message}`);
    return;
  }
  if (data && data.save_data) {
    mergeCloudSnapshot(data.save_data);
    showAccountMessage("Cloud save synced");
  } else {
    showAccountMessage("Uploading this device's save");
  }
  queueCloudSave();
}

function handleAuthSession(session) {
  const nextUser = session && session.user ? session.user : null;
  if ((authUser && authUser.id) === (nextUser && nextUser.id)) {
    authUser = nextUser;
    return;
  }
  authUser = nextUser;
  if (authUser) {
    showAccountMessage("Loading cloud save");
    const userId = authUser.id;
    loadCloudSave(userId).then(() => {
      if (authUser && authUser.id === userId && window.NDCommunity) {
        window.NDCommunity.syncProfile().catch((error) => {
          console.warn("[profile] Could not sync server profile:", error.message);
        });
      }
    }).catch((error) => {
      if (authUser && authUser.id === userId) {
        showAccountMessage(`Cloud save failed: ${error.message}`);
      }
    });
  } else {
    if (cloudSaveTimer !== null) clearTimeout(cloudSaveTimer);
    cloudSaveTimer = null;
    showAccountMessage("Signed out");
  }
}

function closeAuthDialog() {
  const modal = document.getElementById("auth-modal");
  if (modal) modal.hidden = true;
  const identifierLabel = document.getElementById("auth-identifier-label");
  const identifier = document.getElementById("auth-email");
  const passwordLabel = document.getElementById("auth-password-label");
  const password = document.getElementById("auth-password");
  if (identifierLabel) identifierLabel.hidden = false;
  if (identifier) {
    identifier.hidden = false;
    identifier.required = true;
  }
  if (passwordLabel) passwordLabel.hidden = false;
  if (password) {
    password.hidden = false;
    password.required = true;
  }
  resetAuthCaptcha();
}

function resetAuthCaptcha() {
  authCaptchaToken = "";
  const submit = document.getElementById("auth-submit");
  if (submit) submit.disabled = true;
  if (authCaptchaWidgetId !== null && window.hcaptcha) {
    try {
      window.hcaptcha.reset(authCaptchaWidgetId);
    } catch (error) {
      console.warn("[auth] Could not reset hCaptcha:", error);
    }
  }
}

function configureAuthCaptcha() {
  const error = document.getElementById("auth-error");
  const submit = document.getElementById("auth-submit");
  const config = window.GD_SUPABASE_CONFIG;
  const siteKey = config && typeof config.captchaSiteKey === "string"
    ? config.captchaSiteKey.trim()
    : "";
  if (!siteKey) {
    submit.disabled = true;
    error.textContent = "Add your public hCaptcha site key to supabase-config.js.";
    return;
  }
  if (!window.hcaptcha || typeof window.hcaptcha.render !== "function") {
    submit.disabled = true;
    error.textContent = "Loading hCaptcha…";
    window.addEventListener("hcaptcha-ready", configureAuthCaptcha, { once: true });
    if (authCaptchaWaitTimer !== null) clearTimeout(authCaptchaWaitTimer);
    authCaptchaWaitTimer = setTimeout(() => {
      authCaptchaWaitTimer = null;
      if (!window.hcaptcha || typeof window.hcaptcha.render !== "function") {
        error.textContent = "hCaptcha did not load. Check your connection and refresh.";
      }
    }, 10000);
    return;
  }
  if (authCaptchaWaitTimer !== null) {
    clearTimeout(authCaptchaWaitTimer);
    authCaptchaWaitTimer = null;
  }
  authCaptchaToken = "";
  submit.disabled = true;
  try {
    if (authCaptchaWidgetId === null) {
      authCaptchaWidgetId = window.hcaptcha.render("auth-captcha", {
        sitekey: siteKey,
        size: window.innerWidth < 400 ? "compact" : "normal",
        callback: (token) => {
          authCaptchaToken = token;
          submit.disabled = !token;
          error.textContent = "";
        },
        "expired-callback": () => {
          authCaptchaToken = "";
          submit.disabled = true;
          error.textContent = "Verification expired. Complete hCaptcha again.";
        },
        "error-callback": () => {
          authCaptchaToken = "";
          submit.disabled = true;
          error.textContent = "hCaptcha failed to load. Check your connection and retry.";
        },
      });
    } else {
      window.hcaptcha.reset(authCaptchaWidgetId);
    }
    error.textContent = "";
  } catch (captchaError) {
    submit.disabled = true;
    error.textContent = "Could not start hCaptcha. Check the site key and allowed domains.";
    console.error("[auth] hCaptcha setup failed:", captchaError);
  }
}

function supabaseUnavailableMessage() {
  if (window.location && window.location.protocol === "file:") {
    return "Open Neon Dash from its hosted URL or a local HTTP server; file URLs cannot sign in.";
  }
  const config = window.GD_SUPABASE_CONFIG;
  if (!config || !config.url || !config.anonKey) {
    return "Supabase config did not load. Check supabase-config.js and reload.";
  }
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    return "Supabase library did not load. Check your connection and reload.";
  }
  if (accountMessage.startsWith("Supabase setup failed:")) return accountMessage;
  return "Supabase is unavailable. Reload the page; check the browser console if this continues.";
}

function openEmailAuth(mode) {
  if (!supabaseClient) {
    showAccountMessage(supabaseUnavailableMessage());
    return;
  }
  const modal = document.getElementById("auth-modal");
  const form = document.getElementById("auth-form");
  const title = document.getElementById("auth-title");
  const submit = document.getElementById("auth-submit");
  const identifierLabel = document.getElementById("auth-identifier-label");
  const identifier = document.getElementById("auth-email");
  const passwordLabel = document.getElementById("auth-password-label");
  const password = document.getElementById("auth-password");
  const error = document.getElementById("auth-error");
  const hint = document.getElementById("auth-hint");
  if (!modal || !form || !title || !submit || !identifierLabel || !identifier || !password || !error || !hint) {
    showAccountMessage("Email sign-in form is unavailable");
    return;
  }
  authFormMode = mode;
  identifierLabel.hidden = false;
  identifier.hidden = false;
  identifier.required = true;
  if (passwordLabel) passwordLabel.hidden = false;
  password.hidden = false;
  password.required = true;
  const uuidMode = mode === "uuid";
  title.textContent = mode === "signup" ? "Create account" : uuidMode ? "Sign in with UUID" : "Sign in";
  submit.textContent = mode === "signup" ? "Sign up" : "Sign in";
  identifierLabel.textContent = uuidMode ? "Account UUID" : "Email";
  identifier.type = uuidMode ? "text" : "email";
  identifier.autocomplete = uuidMode ? "username" : "email";
  identifier.inputMode = uuidMode ? "text" : "email";
  identifier.maxLength = uuidMode ? 36 : 254;
  if (uuidMode) {
    identifier.pattern = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
    identifier.placeholder = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx";
  } else {
    identifier.removeAttribute("pattern");
    identifier.placeholder = "";
  }
  password.autocomplete = mode === "signup" ? "new-password" : "current-password";
  hint.textContent = uuidMode
    ? "Enter your Neon Dash account UUID and the password for that account."
    : "";
  error.textContent = "";
  form.reset();
  modal.hidden = false;
  configureAuthCaptcha();
  identifier.focus();
}

function openPasskeyAuth() {
  if (!supabaseClient || isDiscordActivityContext()) {
    showAccountMessage(
      isDiscordActivityContext() ? "Passkey sign-in is unavailable here" : supabaseUnavailableMessage()
    );
    return;
  }
  const modal = document.getElementById("auth-modal");
  const form = document.getElementById("auth-form");
  const title = document.getElementById("auth-title");
  const submit = document.getElementById("auth-submit");
  const identifierLabel = document.getElementById("auth-identifier-label");
  const identifier = document.getElementById("auth-email");
  const passwordLabel = document.getElementById("auth-password-label");
  const password = document.getElementById("auth-password");
  const error = document.getElementById("auth-error");
  const hint = document.getElementById("auth-hint");
  if (!modal || !form || !title || !submit || !identifierLabel || !identifier || !password || !error || !hint) {
    showAccountMessage("Passkey sign-in form is unavailable");
    return;
  }

  authFormMode = "passkey";
  title.textContent = "Sign in with passkey";
  submit.textContent = "Continue with passkey";
  identifierLabel.hidden = true;
  identifier.hidden = true;
  identifier.required = false;
  if (passwordLabel) passwordLabel.hidden = true;
  password.hidden = true;
  password.required = false;
  hint.textContent = "Complete hCaptcha, then continue with your passkey.";
  error.textContent = "";
  form.reset();
  modal.hidden = false;
  configureAuthCaptcha();
}

async function submitEmailAuth(event) {
  event.preventDefault();
  if (!supabaseClient) {
    const errorEl = document.getElementById("auth-error");
    if (errorEl) errorEl.textContent = supabaseUnavailableMessage();
    return;
  }
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const errorEl = document.getElementById("auth-error");
  const submit = document.getElementById("auth-submit");
  const captchaToken = authCaptchaToken;
  if (!captchaToken) {
    errorEl.textContent = "Complete the hCaptcha challenge before continuing.";
    return;
  }
  submit.disabled = true;
  if (authFormMode === "passkey") {
    try {
      await signInWithPasskey(captchaToken);
      closeAuthDialog();
      showAccountMessage("Signed in with passkey");
    } catch (error) {
      resetAuthCaptcha();
      errorEl.textContent = `Passkey sign-in failed: ${error.message || "Authentication request failed"}`;
    }
    return;
  }
  errorEl.textContent = "";
  let result;
  try {
    if (authFormMode === "uuid") {
      const response = await fetch(apiUrl("/api/uuid-login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: email, password, captchaToken }),
      });
      const session = await response.json();
      if (!response.ok) throw new Error(session.error || "UUID sign-in failed");
      result = await supabaseClient.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      });
    } else {
      result = authFormMode === "signup"
        ? await supabaseClient.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: window.location.origin, captchaToken },
          })
        : await supabaseClient.auth.signInWithPassword({
            email,
            password,
            options: { captchaToken },
          });
    }
  } catch (error) {
    resetAuthCaptcha();
    errorEl.textContent = error.message || "Authentication request failed";
    return;
  }
  resetAuthCaptcha();
  if (result.error) {
    errorEl.textContent = result.error.message;
    return;
  }
  closeAuthDialog();
  showAccountMessage(
    authFormMode === "signup" && !result.data.session
      ? "Check your email to confirm your account"
      : "Signed in"
  );
}

async function signInWithOAuthProvider(provider, providerName) {
  if (!supabaseClient) {
    showAccountMessage(supabaseUnavailableMessage());
    return;
  }
  try {
    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    });
    if (error) showAccountMessage(`${providerName} sign-in failed: ${error.message}`);
  } catch (error) {
    showAccountMessage(`${providerName} sign-in failed: ${error.message}`);
  }
}

function signInWithGoogle() {
  return signInWithOAuthProvider("google", "Google");
}

function signInWithDiscord() {
  return signInWithOAuthProvider("discord", "Discord");
}

async function signInWithPasskey(captchaToken) {
  if (!supabaseClient || isDiscordActivityContext()) {
    throw new Error("Passkey sign-in is unavailable here");
  }
  if (typeof captchaToken !== "string" || !captchaToken) {
    throw new Error("Complete hCaptcha before continuing.");
  }
  const { error } = await supabaseClient.auth.signInWithPasskey({
    options: { captchaToken },
  });
  if (error) throw error;
}

async function shareRunClip() {
  winShareMsgT = Date.now();
  if (!supabaseClient) {
    winShareMsg = "Sign in is not required, but the backend is unavailable";
    return;
  }
  if (!lastRunClip || !lastRunClip.ghost || lastRunClip.ghost.points.length < 2) {
    winShareMsg = "No run data to share";
    return;
  }
  winShareMsg = "Uploading…";
  try {
    const { data, error } = await supabaseClient
      .from("clips")
      .insert({
        level_key: String(lastRunClip.levelIdx),
        name: String(lastRunClip.name || "Player").slice(0, 40),
        ghost: lastRunClip.ghost,
      })
      .select("id")
      .single();
    if (error) throw error;
    const url = `${window.location.origin}${window.location.pathname}?clip=${data.id}`;
    try {
      await navigator.clipboard.writeText(url);
      winShareMsg = "Run link copied!";
    } catch (e) {
      winShareMsg = `Share link: ${url}`;
    }
  } catch (e) {
    winShareMsg = `Share failed: ${e.message || "unknown error"}`;
  }
}

async function loadClipGhost(clipId) {
  if (!supabaseClient || !/^[0-9a-f-]{36}$/i.test(clipId)) return;
  try {
    const { data, error } = await supabaseClient
      .from("clips")
      .select("level_key,name,ghost")
      .eq("id", clipId)
      .maybeSingle();
    if (error || !data || !data.ghost) return;
    const ghost = data.ghost;
    if (!isValidGhost(ghost)) return;
    const levelIdx = Number(data.level_key);
    if (!Number.isInteger(levelIdx) || levelIdx < 0 || levelIdx >= levels.length) return;
    clipGhostData = { levelIdx, ghost };
    accountMessage = `Loaded shared run on ${data.name || "this level"}`;
    if (gameState === "menu") startLevel(levelIdx);
  } catch (e) {}
}

let pushSubscriptionState = "unknown";

function supabaseConfig() {
  return (window.GD_SUPABASE_CONFIG && typeof window.GD_SUPABASE_CONFIG === "object")
    ? window.GD_SUPABASE_CONFIG
    : null;
}

function pushSupported() {
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    supabaseConfig() &&
    typeof supabaseConfig().vapidPublicKey === "string" &&
    supabaseConfig().vapidPublicKey.length > 0
  );
}

async function getPushSubscription() {
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch (e) {
    return null;
  }
}

async function refreshPushState() {
  if (!pushSupported()) {
    pushSubscriptionState = "unsupported";
    return pushSubscriptionState;
  }
  if (Notification.permission === "denied") {
    pushSubscriptionState = "denied";
    return pushSubscriptionState;
  }
  const sub = await getPushSubscription();
  pushSubscriptionState = sub ? "on" : Notification.permission === "granted" ? "granted-off" : "off";
  return pushSubscriptionState;
}

function urlB64ToUint8Array(base64) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function togglePushNotifications() {
  if (!pushSupported()) {
    showAccountMessage("Push notifications are not supported in this browser.");
    return;
  }
  const sub = await getPushSubscription();
  if (sub) {
    try {
      await sub.unsubscribe();
      if (supabaseClient) {
        await supabaseClient.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      }
      showAccountMessage("Push notifications turned off.");
    } catch (e) {
      showAccountMessage("Could not turn off notifications.");
    }
    await refreshPushState();
    return;
  }
  if (Notification.permission === "denied") {
    showAccountMessage("Notifications are blocked. Enable them in your browser settings.");
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    showAccountMessage("Notification permission was not granted.");
    await refreshPushState();
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const newSub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlB64ToUint8Array(supabaseConfig().vapidPublicKey),
    });
    const json = newSub.toJSON();
    const { error } = await supabaseClient.from("push_subscriptions").upsert({
      user_id: authUser.id,
      endpoint: newSub.endpoint,
      keys: json.keys,
    }, { onConflict: "endpoint" });
    if (error) throw error;
    showAccountMessage("Push notifications turned on.");
  } catch (e) {
    showAccountMessage(`Could not enable notifications: ${e.message || "unknown error"}`);
  }
  await refreshPushState();
}

function copyAccountUuid() {
  if (!authUser || typeof authUser.id !== "string") {
    showAccountMessage("Sign in to view your account UUID");
    return;
  }
  const id = authUser.id;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    navigator.clipboard.writeText(id).then(
      () => showAccountMessage("Account UUID copied"),
      () => window.prompt("Your Neon Dash account UUID:", id)
    );
  } else {
    window.prompt("Your Neon Dash account UUID:", id);
  }
}

async function signOutFromAccount() {
  if (!supabaseClient || !authUser) {
    showAccountMessage(authUser ? "Supabase is unavailable" : "You are not signed in");
    return;
  }
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) showAccountMessage(`Sign-out failed: ${error.message}`);
  } catch (error) {
    showAccountMessage(`Sign-out failed: ${error.message}`);
  }
}

async function deleteAccount() {
  if (!supabaseClient || !authUser) {
    showAccountMessage("Sign in before deleting your account");
    return;
  }
  if (!window.confirm("Permanently delete your Neon Dash account and its cloud data? This cannot be undone. Sign in again within the last 10 minutes first. Offline progress on this device will remain.")) {
    return;
  }
  if (window.prompt('Type DELETE to confirm account deletion:') !== "DELETE") {
    showAccountMessage("Account deletion cancelled");
    return;
  }

  try {
    const { data, error: sessionError } = await supabaseClient.auth.getSession();
    if (sessionError) throw sessionError;
    const accessToken = data && data.session && data.session.access_token;
    if (!accessToken) throw new Error("Your session expired. Sign in again and retry.");

    const response = await fetch(apiUrl("/api/delete-account"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ confirmation: "DELETE" }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || "Account deletion failed.");
    }

    const { error: signOutError } = await supabaseClient.auth.signOut({ scope: "local" });
    handleAuthSession(null);
    if (signOutError) {
      showAccountMessage("Account deleted, but this device could not clear the session. Reload the page.");
      return;
    }
    showAccountMessage("Account deleted. Offline progress on this device was kept.");
  } catch (error) {
    showAccountMessage(`Account deletion failed: ${error.message}`);
  }
}

function initializeSupabase() {
  const modal = document.getElementById("auth-modal");
  const form = document.getElementById("auth-form");
  const cancel = document.getElementById("auth-cancel");
  if (form) form.addEventListener("submit", submitEmailAuth);
  if (cancel) cancel.addEventListener("click", closeAuthDialog);
  if (modal) {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeAuthDialog();
    });
  }

  const config = window.GD_SUPABASE_CONFIG;
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    showAccountMessage("Supabase library did not load");
    return;
  }
  if (!config || !config.url || !config.anonKey) {
    showAccountMessage("Set your Supabase URL and public key in supabase-config.js");
    return;
  }
  try {
    supabaseClient = window.supabase.createClient(config.url, config.anonKey, {
      auth: { experimental: { passkey: true } },
    });
    if (window.NDCommunity) {
      window.NDCommunity.configure({
        client: supabaseClient,
        getUser: () => authUser,
        isDiscordActivity: isDiscordActivityContext(),
        getEditor: () => ({ name: edName, objs: edObjs }),
        loadHostedLevel: (level) => {
          const validTypes = new Set(
            ED_TOOLS.filter((tool) => tool.id !== "erase" && tool.id !== "pan")
              .map((tool) => tool.id)
          );
          if (
            !level ||
            typeof level.name !== "string" ||
            !Array.isArray(level.objs) ||
            level.objs.length > 10000 ||
            level.objs.some((object) =>
              !object ||
              !validTypes.has(object.type) ||
              !Number.isSafeInteger(object.gx) ||
              object.gx < 0 ||
              object.gx > 50000 ||
              !Number.isSafeInteger(object.gy) ||
              object.gy < 0 ||
              object.gy > 100
            )
          ) return false;
          edObjs = level.objs.map(({ type, gx, gy }) => ({ type, gx, gy }));
          edName = level.name.trim().slice(0, 40) || "Community Level";
          edSlot = null;
          edUndoStack = [];
          cameraX = 0;
          persistEditorStore();
          openEditor();
          return true;
        },
        applyProfile: (profile, catalog) => {
          if (!profile || typeof profile !== "object") return;
          if (typeof profile.username === "string") playerName = profile.username.slice(0, 18);
          if (PLAYER_SKINS.some((skin) => skin.id === profile.skin)) playerSkin = profile.skin;
          if (typeof profile.base_color === "string" && /^#[0-9a-f]{6}$/i.test(profile.base_color)) {
            playerColor = profile.base_color.toUpperCase();
          }
          playerGradientItem = typeof profile.gradient_item === "string" ? profile.gradient_item : null;
          playerEffectItem = typeof profile.effect_item === "string" ? profile.effect_item : null;
          playerShipItem = typeof profile.ship_item === "string" ? profile.ship_item : null;
          playerTrailItem = typeof profile.trail_item === "string" ? profile.trail_item : null;
          const gradient = (catalog || []).find(
            (item) => item.item_id === playerGradientItem && item.item_type === "gradient"
          );
          const effect = (catalog || []).find(
            (item) => item.item_id === playerEffectItem && item.item_type === "effect"
          );
          const ship = (catalog || []).find(
            (item) => item.item_id === playerShipItem && item.item_type === "ship"
          );
          const playerTrail = (catalog || []).find(
            (item) => item.item_id === playerTrailItem && item.item_type === "trail"
          );
          playerGradientData =
            gradient && gradient.item_data &&
            /^#[0-9a-f]{6}$/i.test(gradient.item_data.from || "") &&
            /^#[0-9a-f]{6}$/i.test(gradient.item_data.to || "")
              ? gradient.item_data
              : null;
          playerEffectData =
            effect && effect.item_data &&
            /^#[0-9a-f]{6}$/i.test(effect.item_data.color || "")
              ? effect.item_data
              : null;
          playerShipData =
            ship && ship.item_data && ship.item_data.style === "kunai" &&
            /^#[0-9a-f]{6}$/i.test(ship.item_data.color || "")
              ? ship.item_data
              : null;
          playerTrailData =
            playerTrail && playerTrail.item_data && playerTrail.item_data.style === "shuriken" &&
            /^#[0-9a-f]{6}$/i.test(playerTrail.item_data.color || "")
              ? playerTrail.item_data
              : null;
          savePlayerProfile();
        },
        openSignIn: () => {
          if (!authUser) {
            window.NDCommunity.close();
            menuScreen = "account";
            menuSel = 1;
          }
        },
      });
    }
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => handleAuthSession(session), 0);
    });
    const sharedPlayerId = new URLSearchParams(window.location.search).get("player");
    if (
      window.NDCommunity &&
      sharedPlayerId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sharedPlayerId)
    ) {
      window.NDCommunity.open("profile", sharedPlayerId);
    }
    const urlParams = new URLSearchParams(window.location.search);
    const clipId = urlParams.get("clip");
    const communityPage = urlParams.get("community");
    if (clipId || communityPage) {
      window.history.replaceState(null, "", window.location.pathname);
      if (clipId) loadClipGhost(clipId);
      if (
        communityPage &&
        window.NDCommunity &&
        typeof window.NDCommunity.open === "function"
      ) {
        window.NDCommunity.open(communityPage);
      }
    }
  } catch (error) {
    showAccountMessage(`Supabase setup failed: ${error.message}`);
  }
}

// -------------------- Discord Activity --------------------
const DISCORD_CLIENT_ID = "1573705934876839967";
const DISCORD_SDK_URL = "./discord-sdk.mjs";
let discordSdk = null;
let discordReady = false;
let discordState = "off"; // off | loading | ready | error
let discordErrorMsg = "";
let discordAuthed = false;
let discordAuthError = "";
let discordPresenceError = "";
let discordPresenceOk = false;
let discordPresenceStored = "";
let discordSessionStart = Date.now();
let lastDiscordPresenceKey = "";

function isDiscordActivityContext() {
  try {
    if (new URLSearchParams(window.location.search).has("frame_id")) return true;
    const h = window.location.hostname;
    return (
      h === "discordsays.com" ||
      h.endsWith(".discordsays.com") ||
      h === "discord.com" ||
      h.endsWith(".discord.com")
    );
  } catch (e) {
    return false;
  }
}

async function initDiscordActivity() {
  if (!isDiscordActivityContext()) return;
  discordState = "loading";
  try {
    const mod = await import(DISCORD_SDK_URL);
    const DiscordSDK = mod.DiscordSDK || mod.default || mod;
    discordSdk = new DiscordSDK(DISCORD_CLIENT_ID);
    // ready() never resolves outside Discord — cap the wait.
    await Promise.race([
      discordSdk.ready(),
      new Promise((resolve, reject) =>
        setTimeout(() => reject(new Error("ready() timed out after 10s")), 10000)
      ),
    ]);
    discordReady = true;
    discordState = "ready";
    discordSessionStart = Date.now();
    console.log("[discord] SDK ready");
    try {
      const { code } = await discordSdk.commands.authorize({
        client_id: DISCORD_CLIENT_ID,
        response_type: "code",
        state: "",
        prompt: "none",
        scope: ["identify", "rpc.activities.write"],
      });
      const tokenRes = await fetch(apiUrl("/api/token"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const { access_token } = await tokenRes.json();
      await discordSdk.commands.authenticate({ access_token });
      discordAuthed = true;
      console.log("[discord] authenticated");
    } catch (e) {
      discordAuthError = e && e.message ? String(e.message) : String(e);
      console.warn("[discord] auth failed:", e);
    }
    lastDiscordPresenceKey = "";
    updateDiscordPresence(true);
  } catch (e) {
    discordSdk = null;
    discordReady = false;
    discordState = "error";
    discordErrorMsg = e && e.message ? String(e.message) : String(e);
    console.warn("[discord] init failed:", e);
  }
}

function discordPresencePayload() {
  if (gameState === "menu") {
    return { details: "In the menus", state: "Neon Dash" };
  }
  if (gameState === "editor") {
    return { details: "Building a level", state: edName || "Untitled" };
  }
  if (!levelData) return null;
  const lvl = levelData.name;
  const prog = Math.round(getProgress());
  if (gameState === "playing" || gameState === "paused") {
    const state = practiceMode
      ? `Practice • ${prog}%`
      : `Attempt ${attemptNum} • ${prog}%`;
    return { details: lvl, state };
  }
  if (gameState === "dead") {
    return { details: lvl, state: `Wiped • Attempt ${attemptNum}` };
  }
  if (gameState === "complete") {
    return { details: "Finished!", state: lvl };
  }
  return null;
}

function updateDiscordPresence(force) {
  if (!discordReady || !discordSdk || !discordSdk.commands) return;
  const p = discordPresencePayload();
  if (!p) return;
  const key = JSON.stringify(p);
  if (!force && key === lastDiscordPresenceKey) return;
  lastDiscordPresenceKey = key;
  discordSdk.commands
    .setActivity({
      activity: {
        type: 0,
        details: p.details,
        state: p.state,
        timestamps: { start: Math.floor(discordSessionStart / 1000) },
        party: { size: [1, 0] },
        instance: true,
        assets: {
          large_image: "logo",
          large_text: "Neon Dash",
          small_image: "icon",
          small_text: playerName,
        },
      },
    })
    .then((res) => {
      discordPresenceOk = true;
      discordPresenceStored = res && res.details ? String(res.details) : "NO DETAILS";
      try {
        localStorage.setItem(
          "discordPresenceResponse",
          JSON.stringify({ at: new Date().toISOString(), response: res }, null, 2)
        );
      } catch (e) {}
    })
    .catch((err) => {
      discordPresenceError = err && err.message ? String(err.message) : String(err);
      console.warn("[discord] setActivity failed:", err);
    });
}

setInterval(() => {
  updateDiscordPresence(false);
  updateDesktopPresence();
}, 4000);

// -------------------- PWA install --------------------
let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

function isPwaInstalled() {
  return Boolean(
    window.matchMedia?.("(display-mode: standalone)").matches ||
    navigator.standalone ||
    (window.chrome && window.chrome.webview)
  );
}

async function installPwa() {
  if (isPwaInstalled()) {
    showSettingsMessage("Neon Dash is already installed", true);
    return;
  }
  if (!deferredInstallPrompt) {
    const isAppleMobile =
      /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    showSettingsMessage(
      isAppleMobile
        ? "Tap Share, then Add to Home Screen"
        : "Choose Install app from your browser menu",
      true
    );
    return;
  }

  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    showSettingsMessage(
      choice.outcome === "accepted" ? "Installing Neon Dash..." : "Install canceled",
      true
    );
  } catch (error) {
    console.error("[pwa] Install prompt failed:", error);
    showSettingsMessage("Couldn't open install prompt; use your browser menu", true);
  }
}

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  showSettingsMessage("Neon Dash installed", true);
});

// -------------------- Desktop app presence (WebView2 -> Discord IPC) --------------------
let desktopRpcStatus = "";
let lastDesktopPresenceKey = "";

function desktopWebView() {
  return window.chrome && window.chrome.webview ? window.chrome.webview : null;
}

(function initDesktopBridge() {
  const wv = desktopWebView();
  if (!wv || !wv.addEventListener) return;
  wv.addEventListener("message", (e) => {
    const d = e.data;
    if (d && d.kind === "rpcStatus") desktopRpcStatus = String(d.state || "");
  });
})();

function updateDesktopPresence() {
  const wv = desktopWebView();
  if (!wv || !wv.postMessage) return;
  const p = discordPresencePayload();
  if (!p) return;
  const activity = {
    type: 0,
    details: p.details,
    state: p.state,
    timestamps: { start: Math.floor(discordSessionStart / 1000) },
    party: { size: [1, 0] },
    instance: true,
    assets: {
      large_image: "logo",
      large_text: "Neon Dash",
      small_image: "icon",
      small_text: playerName,
    },
  };
  const key = JSON.stringify(activity);
  if (key === lastDesktopPresenceKey) return;
  lastDesktopPresenceKey = key;
  wv.postMessage({ kind: "presence", activity });
}

async function discordInvite() {
  if (!discordReady || !discordSdk || !discordSdk.commands) {
    showAccountMessage("Discord invite is only available inside Discord");
    return;
  }
  try {
    await discordSdk.commands.openInviteDialog();
  } catch (e) {
    showAccountMessage("Invite failed: " + (e && e.message ? e.message : "unknown error"));
  }
}

function totalCoins(i) {
  return Object.keys(coinsGot[i] || {}).length;
}
function runCoins() {
  if (!levelData) return 0;
  let n = 0;
  for (const o of levelData.obs) if (o.type === "coin" && o._hit) n++;
  return n;
}

// -------------------- Player --------------------
const P = {
  x: 0,
  y: 0,
  vy: 0,
  rot: 0,
  tgtRot: 0,
  grounded: false,
  isShip: false,
  speed: BASE_SPEED,
  sizeScale: 1,
  gravityScale: 1,
  extraJumps: 0,
  sizeFrames: 0,
  gravityFrames: 0,
  slowTimeFrames: 0,
  momentumFrames: 0,
  powerFlashFrames: 0,
  momentumBaseSpeed: BASE_SPEED,
  dead: false,
  done: false,
};

function playerSize() {
  return PS * (P.sizeScale || 1);
}

function playerFillStyle(ctx, x1, y1, x2, y2) {
  if (
    playerGradientData &&
    /^#[0-9a-f]{6}$/i.test(playerGradientData.from || "") &&
    /^#[0-9a-f]{6}$/i.test(playerGradientData.to || "")
  ) {
    const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
    gradient.addColorStop(0, playerGradientData.from);
    gradient.addColorStop(1, playerGradientData.to);
    return gradient;
  }
  return playerColor;
}

function setPlayerSize(scale) {
  const oldSize = playerSize();
  P.sizeScale = scale;
  const nextSize = playerSize();
  const offset = (oldSize - nextSize) / 2;
  P.x += offset;
  P.y += offset;
}

function activatePowerPortal(portal, size) {
  if (
    portal._hit ||
    !rr(P.x, P.y, size, size, portal.x - 18, CEIL_Y, 36, groundY - CEIL_Y)
  ) return;
  if (portal.type === "sizeSmallP") {
    setPlayerSize(0.65);
    P.sizeFrames = POWER_PORTAL_FRAMES;
  } else if (portal.type === "sizeBigP") {
    setPlayerSize(1.3);
    P.sizeFrames = POWER_PORTAL_FRAMES;
  } else if (portal.type === "bounceP") {
    P.vy = P.isShip ? -6.6 : -17.5;
    P.grounded = false;
    coyoteFrames = 0;
    P.extraJumps = 0;
  } else if (portal.type === "lowGravP") {
    P.gravityScale = 0.55;
    P.gravityFrames = POWER_PORTAL_FRAMES;
  } else if (portal.type === "highGravP") {
    P.gravityScale = 1.65;
    P.gravityFrames = POWER_PORTAL_FRAMES;
  } else if (portal.type === "doubleJumpP") P.extraJumps = 1;
  else if (portal.type === "slowTimeP") P.slowTimeFrames = 180;
  else if (portal.type === "momentumP") {
    P.momentumFrames = 240;
    P.momentumBaseSpeed = P.speed;
  }
  else return;
  P.powerFlashFrames = 45;
  portal._hit = true;
}

function advancePortalEffects() {
  const timeScale = P.slowTimeFrames > 0 ? 0.55 : 1;
  if (P.slowTimeFrames > 0) P.slowTimeFrames--;
  if (P.powerFlashFrames > 0) P.powerFlashFrames--;
  if (P.sizeFrames > 0) {
    P.sizeFrames--;
    if (P.sizeFrames === 0) setPlayerSize(1);
  }
  if (P.gravityFrames > 0) {
    P.gravityFrames--;
    if (P.gravityFrames === 0) P.gravityScale = 1;
  }
  if (P.momentumFrames > 0) {
    const accelerate =
      momentumControl === "accelerate" ||
      heldKeys.ArrowRight ||
      heldKeys.KeyD;
    const brake =
      momentumControl === "brake" ||
      heldKeys.ArrowLeft ||
      heldKeys.KeyA;
    if (accelerate && !brake) P.speed = Math.min(SPEEDS.veryfast, P.speed + 0.06);
    else if (brake && !accelerate) P.speed = Math.max(SPEEDS.slow, P.speed - 0.08);
    else P.speed += (P.momentumBaseSpeed - P.speed) * 0.035;
    P.momentumFrames--;
    if (P.momentumFrames === 0) P.speed = P.momentumBaseSpeed;
  }
  return timeScale;
}

function resetPlayer(fromCp) {
  const cp =
    fromCp && practiceMode && checkpoints.length
      ? checkpoints[checkpoints.length - 1]
      : null;
  if (cp) {
    P.x = cp.x;
    P.y = cp.y;
    P.isShip = cp.isShip;
    P.speed = cp.speed;
    P.grounded = cp.grounded;
    P.sizeScale = cp.sizeScale || 1;
    P.gravityScale = cp.gravityScale || 1;
    P.extraJumps = cp.extraJumps || 0;
    P.sizeFrames = cp.sizeFrames || 0;
    P.gravityFrames = cp.gravityFrames || 0;
    P.slowTimeFrames = cp.slowTimeFrames || 0;
    P.momentumFrames = cp.momentumFrames || 0;
    P.momentumBaseSpeed = cp.momentumBaseSpeed || P.speed;
  } else {
    P.x = 250;
    P.y = groundY - PS;
    P.isShip = false;
    P.speed = BASE_SPEED;
    P.grounded = true;
    P.sizeScale = 1;
    P.gravityScale = 1;
    P.extraJumps = 0;
    P.sizeFrames = 0;
    P.gravityFrames = 0;
    P.slowTimeFrames = 0;
    P.momentumFrames = 0;
    P.momentumBaseSpeed = BASE_SPEED;
    checkpoints = [];
    lastCpX = 0;
  }
  P.vy = 0;
  P.rot = 0;
  P.tgtRot = 0;
  P.dead = false;
  P.done = false;
  trail = [];
  cameraX = P.x - camAnchor();
  _inputWasDown = inputHeld;
  inputJustDown = false;
  if (levelData) {
    for (const o of levelData.obs) {
      if (!cp || o.x >= P.x - 30) o._hit = false;
    }
  }
  recentPlayerStates = [];
  deathCheckpointCandidate = null;
  coyoteFrames = 0;
  momentumControl = null;
  momentumControlTouch = null;
}

function playerCheckpointSnapshot(x, y, isShip, speed, grounded) {
  return {
    x,
    y,
    isShip,
    speed,
    grounded,
    sizeScale: P.sizeScale,
    gravityScale: P.gravityScale,
    extraJumps: P.extraJumps,
    sizeFrames: P.sizeFrames,
    gravityFrames: P.gravityFrames,
    slowTimeFrames: P.slowTimeFrames,
    momentumFrames: P.momentumFrames,
    momentumBaseSpeed: P.momentumBaseSpeed,
  };
}

function addCustomCheckpoint(snapshot) {
  if (!practiceMode || editorTesting || !snapshot) return false;
  checkpoints = checkpoints.filter((checkpoint) => !checkpoint.custom);
  const checkpoint = { ...snapshot, custom: true };
  checkpoints.push(checkpoint);
  lastCpX = Math.max(lastCpX, checkpoint.x);
  const cpSize = PS * (checkpoint.sizeScale || 1);
  emitP(checkpoint.x + cpSize / 2, checkpoint.y + cpSize / 2, "#00ff88", 12, 4);
  return true;
}

// -------------------- Input --------------------
let inputHeld = false;
let inputJustDown = false;
let _inputWasDown = false;
let momentumControl = null;
let momentumControlTouch = null;
let touchMenuStart = null;
let editorTouchPan = null;

function iDown(e) {
  if (e) e.preventDefault();
  inputHeld = true;
}
function iUp(e) {
  if (e) e.preventDefault();
  inputHeld = false;
  momentumControl = null;
  momentumControlTouch = null;
}

const heldKeys = {};
window.addEventListener("keydown", (e) => {
  heldKeys[e.code] = true;
  if (
    gameState === "playing" &&
    P.momentumFrames > 0 &&
    (e.code === "ArrowLeft" || e.code === "ArrowRight")
  ) e.preventDefault();
  if (e.repeat) return;
  const authModal = document.getElementById("auth-modal");
  if (authModal && !authModal.hidden) {
    if (e.code === "Escape") closeAuthDialog();
    return;
  }
  if (window.NDCommunity && window.NDCommunity.isOpen()) {
    if (e.code === "Escape") window.NDCommunity.close();
    return;
  }
  const raceModal = raceElement("race-modal");
  if (raceModal && !raceModal.hidden) {
    if (e.code === "Escape") raceElement("race-close").click();
    return;
  }
  const c = e.code;
  if (gameState === "editor") {
    if (c === "Escape") {
      goToMenu();
      return;
    }
    if (c === "Enter") {
      playEditor();
      return;
    }
    if (c === "KeyZ" && (e.ctrlKey || e.metaKey)) {
      edUndo();
      return;
    }
    if (c === "Backspace" || c === "Delete") {
      edStrokeStart();
      editorApply(editorMouse.x, editorMouse.y, true);
      return;
    }
    if (c.startsWith("Digit")) {
      const n = Number(c.slice(5));
      if (n >= 1 && n <= ED_TOOLS.length) edTool = ED_TOOLS[n - 1].id;
    }
    if (c === "BracketLeft" || c === "BracketRight") {
      const idx = ED_TOOLS.findIndex((tool) => tool.id === edTool);
      const dir = c === "BracketRight" ? 1 : -1;
      edTool = ED_TOOLS[(idx + dir + ED_TOOLS.length) % ED_TOOLS.length].id;
    }
    return;
  }
  if (raceMode) {
    const power = racePowerCosmetics().find((item) => item.key === c);
    if (power) {
      e.preventDefault();
      activateRacePower(power.id);
      return;
    }
  }
  if (c === "Space" || c === "ArrowUp" || c === "KeyW") iDown(e);
  if (c === "KeyF") {
    toggleFullscreen();
    return;
  }

  if (c === "Escape") {
    if (gameState === "menu" && menuScreen !== "main") {
      if (menuScreen === "account") {
        menuScreen = "settings";
        menuSel = 12;
      } else if (menuScreen === "leaderboard") {
        menuScreen = "levels";
        menuSel = 0;
        levelMenuScroll = 0;
      } else {
        menuScreen = "main";
        menuSel = 0;
      }
      return;
    }
    if (editorTesting && (gameState === "playing" || gameState === "paused" || gameState === "dead" || gameState === "complete")) {
      returnToEditor();
      return;
    }
    if (gameState === "playing" || gameState === "paused" || gameState === "dead") {
      goToMenu();
      return;
    }
    if (gameState === "complete" && raceMode) {
      goToMenu();
      return;
    }
  }
  if (
    c === "KeyC" &&
    practiceMode &&
    !editorTesting &&
    (gameState === "paused" || gameState === "dead")
  ) {
    const snapshot =
      gameState === "paused"
        ? playerCheckpointSnapshot(P.x, P.y, P.isShip, P.speed, P.grounded)
        : deathCheckpointCandidate;
    if (addCustomCheckpoint(snapshot) && gameState === "dead") restart();
    return;
  }
  if (c === "KeyR" && (gameState === "playing" || gameState === "paused" || gameState === "dead")) {
    restart();
    return;
  }
  if (c === "KeyP") {
    if (gameState === "playing") gameState = "paused";
    else if (gameState === "paused") gameState = "playing";
  }
  if (c === "KeyM") muted = !muted;
  if (
    gameState === "menu" &&
    menuScreen === "levels" &&
    (c === "KeyA" || c === "KeyM" || c === "KeyH" || c === "KeyS")
  ) {
    setLevelCategory(c === "KeyA" ? "amateur" : c === "KeyM" ? "mid" : "hard");
    return;
  }

  if (gameState === "menu") {
    const max = menuScreen === "main"
      ? 7
      : menuScreen === "community"
        ? 0
        : menuScreen === "levels"
        ? levelMenuLayout().totalCount + 1
        : menuScreen === "leaderboard"
          ? levels.length + 1
          : menuScreen === "settings"
          ? 18
          : menuScreen === "account"
            ? accountMenuActions().length - 1
            : 5;
    if (c === "ArrowDown") menuSel = Math.min(menuSel + 1, max);
    if (c === "ArrowUp") menuSel = Math.max(menuSel - 1, 0);
    if (menuScreen === "levels" && (c === "ArrowDown" || c === "ArrowUp")) {
      ensureLevelMenuSelectionVisible();
    }
    if (c === "Enter" || c === "Space") {
      e.preventDefault();
      menuAction();
    }
  }
  if (gameState === "dead" && (c === "Space" || c === "Enter")) restart();
  if (gameState === "complete" && (c === "Space" || c === "Enter")) {
    if (editorTesting) returnToEditor();
    else goToMenu();
  }
});

window.addEventListener("keyup", (e) => {
  heldKeys[e.code] = false;
  if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") iUp(e);
});

function tapHandler(x, y, touchId) {
  if (gameState === "menu") {
    menuClickAt(x, y);
    return;
  }
  if (gameState === "dead") {
    const button = deathCheckpointButton();
    if (
      practiceMode &&
      !editorTesting &&
      x >= button.x &&
      x <= button.x + button.w &&
      y >= button.y &&
      y <= button.y + button.h
    ) {
      addCustomCheckpoint(deathCheckpointCandidate);
    }
    restart();
    return;
  }
  if (gameState === "complete") {
    if (
      winShareBtn &&
      x >= winShareBtn.x &&
      x <= winShareBtn.x + winShareBtn.w &&
      y >= winShareBtn.y &&
      y <= winShareBtn.y + winShareBtn.h
    ) {
      shareRunClip();
      return;
    }
    if (editorTesting) returnToEditor();
    else goToMenu();
    return;
  }
  if (gameState === "playing" && clipFinished) {
    goToMenu();
    return;
  }
  if (gameState === "playing" && raceMode) {
    const powers = racePowerCosmetics();
    for (let index = 0; index < powers.length; index++) {
      const button = racePowerButtonRect(index);
      if (
        x >= button.x &&
        x <= button.x + button.w &&
        y >= button.y &&
        y <= button.y + button.h
      ) {
        activateRacePower(powers[index].id);
        return;
      }
    }
  }
  if (gameState === "paused") {
    const button = pauseCheckpointButton();
    if (
      practiceMode &&
      !editorTesting &&
      x >= button.x &&
      x <= button.x + button.w &&
      y >= button.y &&
      y <= button.y + button.h
    ) {
      addCustomCheckpoint(
        playerCheckpointSnapshot(P.x, P.y, P.isShip, P.speed, P.grounded)
      );
      return;
    }
    // Check if tapped on "Back to Menu" button area
    if (y > H / 2 + 30 && y < H / 2 + 70) {
      if (editorTesting) returnToEditor();
      else goToMenu();
      return;
    }
    gameState = "playing";
    return;
  }
  if (gameState === "playing" && P.momentumFrames > 0) {
    const buttons = momentumControlButtons();
    if (
      x >= buttons.brake.x &&
      x <= buttons.brake.x + buttons.brake.w &&
      y >= buttons.brake.y &&
      y <= buttons.brake.y + buttons.brake.h
    ) {
      momentumControl = "brake";
      momentumControlTouch = touchId;
      return;
    }
    if (
      x >= buttons.accelerate.x &&
      x <= buttons.accelerate.x + buttons.accelerate.w &&
      y >= buttons.accelerate.y &&
      y <= buttons.accelerate.y + buttons.accelerate.h
    ) {
      momentumControl = "accelerate";
      momentumControlTouch = touchId;
      return;
    }
  }
  if (x > W - 100 && x < W - 55 && y < 50) {
    gameState = "paused";
    return;
  }
  // Check mute button (top-right)
  if (x > W - 55 && y < 50) {
    muted = !muted;
    return;
  }
  // Check back button (top-left area, small)
  if (x < 50 && y < 50 && gameState === "playing") {
    if (editorTesting) returnToEditor();
    else goToMenu();
    return;
  }
  iDown();
}

canvas.addEventListener("mousedown", (e) => {
  const point = worldPoint(e.clientX, e.clientY);
  if (gameState === "editor") {
    editorDown({ clientX: point.x, clientY: point.y, button: e.button });
    return;
  }
  tapHandler(point.x, point.y);
});
canvas.addEventListener("mousemove", (e) => {
  const point = worldPoint(e.clientX, e.clientY);
  editorMouse.x = point.x;
  editorMouse.y = point.y;
  if (gameState === "menu") {
    menuPointer = point;
    canvas.style.cursor = menuBtns.some(
      (button) =>
        point.x >= button.x &&
        point.x <= button.x + button.w &&
        point.y >= button.y &&
        point.y <= button.y + button.h
    )
      ? "pointer"
      : "default";
  } else {
    menuPointer = null;
    canvas.style.cursor = "default";
  }
  if (gameState === "editor" && edPanDrag) {
    cameraX = Math.max(0, cameraX - (point.x - edPanDrag.x));
    edPanDrag.x = point.x;
    return;
  }
  if (gameState === "editor" && edPainting) editorApply(point.x, point.y, edPaintErase);
});
canvas.addEventListener("mouseleave", () => {
  menuPointer = null;
  canvas.style.cursor = "default";
});
canvas.addEventListener(
  "touchmove",
  (e) => {
    const t = e.touches[0];
    if (gameState === "menu" && menuScreen === "levels" && touchMenuStart) {
      e.preventDefault();
      const point = worldPoint(t.clientX, t.clientY);
      const dy = touchMenuStart.startY - point.y;
      if (Math.abs(dy) > 10 / screenScale) touchMenuStart.moved = true;
      if (touchMenuStart.moved) {
        const layout = levelMenuLayout();
        levelMenuScroll = Math.max(
          0,
          Math.min(
            layout.maxScroll,
            touchMenuStart.scroll + Math.round(dy / layout.step)
          )
        );
        touchMenuStart.x = point.x;
        touchMenuStart.y = point.y;
      }
      return;
    }
    if (gameState === "editor" && e.touches.length >= 2) {
      e.preventDefault();
      edPanDrag = null;
      const centerX = worldPoint(
        (e.touches[0].clientX + e.touches[1].clientX) / 2,
        0
      ).x;
      if (editorTouchPan) cameraX = Math.max(0, cameraX - (centerX - editorTouchPan.x));
      editorTouchPan = { x: centerX };
      return;
    }
    if (gameState !== "editor") return;
    const point = worldPoint(t.clientX, t.clientY);
    if (edPanDrag) {
      e.preventDefault();
      cameraX = Math.max(0, cameraX - (point.x - edPanDrag.x));
      edPanDrag.x = point.x;
      return;
    }
    if (!edPainting) return;
    e.preventDefault();
    editorMouse.x = point.x;
    editorMouse.y = point.y;
    editorApply(point.x, point.y, edPaintErase);
  },
  { passive: false }
);
canvas.addEventListener("mouseup", (e) => {
  edPainting = false;
  edPanDrag = null;
  iUp(e);
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("wheel", (e) => {
  if (gameState === "menu" && menuScreen === "levels") {
    e.preventDefault();
    const layout = levelMenuLayout();
    levelMenuScroll = Math.max(
      0,
      Math.min(layout.maxScroll, levelMenuScroll + Math.sign(e.deltaY))
    );
    return;
  }
  if (gameState !== "editor") return;
  e.preventDefault();
  cameraX = Math.max(0, cameraX + (e.deltaX || e.deltaY) / screenScale);
}, { passive: false });
canvas.addEventListener(
  "touchstart",
  (e) => {
    e.preventDefault();
    const t = e.touches[0];
    const point = worldPoint(t.clientX, t.clientY);
    editorMouse.x = point.x;
    editorMouse.y = point.y;
    if (gameState === "editor") {
      if (e.touches.length >= 2) {
        edPainting = false;
        edPanDrag = null;
        editorTouchPan = {
          x: worldPoint((e.touches[0].clientX + e.touches[1].clientX) / 2, 0).x,
        };
        return;
      }
      editorDown({ clientX: point.x, clientY: point.y, button: 0 });
      return;
    }
    if (gameState === "menu" && menuScreen === "levels") {
      touchMenuStart = {
        x: point.x,
        y: point.y,
        startY: point.y,
        scroll: levelMenuScroll,
        moved: false,
      };
      return;
    }
    tapHandler(point.x, point.y, t.identifier);
  },
  { passive: false }
);
canvas.addEventListener(
  "touchend",
  (e) => {
    e.preventDefault();
    edPainting = false;
    if (e.touches.length < 2) editorTouchPan = null;
    if (e.touches.length === 0) edPanDrag = null;
    const lifted = e.changedTouches && e.changedTouches[0];
    const prevControl = momentumControl;
    const prevTouchId = momentumControlTouch;
    iUp();
    if (prevTouchId != null && lifted && lifted.identifier !== prevTouchId) {
      momentumControl = prevControl;
      momentumControlTouch = prevTouchId;
    }
    if (touchMenuStart) {
      if (gameState === "menu" && menuScreen === "levels" && !touchMenuStart.moved) {
        menuClickAt(touchMenuStart.x, touchMenuStart.y);
      }
      touchMenuStart = null;
    }
  },
  { passive: false }
);

// -------------------- Fullscreen --------------------
function toggleFullscreen() {
  if (!document.fullscreenElement) {
    if (canvas.requestFullscreen) canvas.requestFullscreen().catch(() => {});
  } else {
    if (document.exitFullscreen) document.exitFullscreen();
  }
}
document.addEventListener("fullscreenchange", () => onViewport());

function goToMenu() {
  if (raceChannel || raceMode) leaveRaceRoom();
  clipGhostData = null;
  clipGhost = null;
  clipSpectate = false;
  clipFinished = false;
  gameState = "menu";
  menuScreen = "main";
  menuSel = 0;
  editorTesting = false;
  edPainting = false;
  edPanDrag = null;
  stopMusic();
  particles = [];
}

// -------------------- Audio --------------------
let ac = null,
  masterGain = null,
  musicGain = null,
  sfxGain = null;

function applyAudioSettings() {
  if (!ac) return;
  const time = ac.currentTime;
  if (musicGain) musicGain.gain.setTargetAtTime(musicVolume, time, 0.02);
  if (sfxGain) sfxGain.gain.setTargetAtTime(sfxVolume, time, 0.02);
}

function initAudio() {
  if (ac) return;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = ac.createGain();
    masterGain.gain.value = 0.25;
    masterGain.connect(ac.destination);
    musicGain = ac.createGain();
    sfxGain = ac.createGain();
    musicGain.connect(masterGain);
    sfxGain.connect(masterGain);
    applyAudioSettings();
  } catch (e) {}
}

function tone(freq, dur, type, vol, delay) {
  if (!ac || muted) return;
  try {
    const t = ac.currentTime + (delay || 0);
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type || "square";
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(sfxGain);
    o.start(t);
    o.stop(t + dur);
  } catch (e) {}
}

function noise(dur, vol, hpFreq) {
  if (!ac || muted) return;
  try {
    const sz = ac.sampleRate * dur;
    const buf = ac.createBuffer(1, sz, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < sz; i++) d[i] = Math.random() * 2 - 1;
    const n = ac.createBufferSource();
    n.buffer = buf;
    const g = ac.createGain();
    g.gain.value = vol || 0.03;
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    const f = ac.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = hpFreq || 6000;
    n.connect(f);
    f.connect(g);
    g.connect(sfxGain);
    n.start();
    n.stop(ac.currentTime + dur + 0.01);
  } catch (e) {}
}

function haptic(pattern) {
  if (!hapticsEnabled || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch (e) {}
}

function sfxJump() {
  tone(500, 0.08, "square", 0.07);
  tone(620, 0.06, "square", 0.04, 0.02);
  haptic(12);
}
function sfxDie() {
  tone(180, 0.3, "sawtooth", 0.12);
  tone(120, 0.4, "sawtooth", 0.08, 0.1);
  haptic([70, 40, 70]);
}
function sfxOrb() {
  tone(880, 0.12, "sine", 0.09);
  tone(1100, 0.08, "sine", 0.06, 0.04);
  haptic(18);
}
function sfxPad() {
  tone(660, 0.1, "square", 0.09);
  tone(880, 0.08, "sine", 0.06, 0.03);
  haptic(25);
}
function sfxLand() {
  tone(120, 0.04, "square", 0.03);
  haptic(6);
}
function sfxWin() {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, "sine", 0.1, i * 0.12));
  haptic([30, 60, 30, 60, 50]);
}
function sfxCoin() {
  tone(988, 0.07, "square", 0.06);
  tone(1480, 0.1, "square", 0.045, 0.05);
  haptic(10);
}

// Music — 140 BPM, scheduled on the audio clock so the beat doesn't drift.
let musicTimer = null;
let nextNoteTime = 0;
let mStep = 0;
let songStart = 0;
const STEP_SEC = 60 / BPM / 4;
const TRACKS = [
  {
    bass: [130.81, 130.81, 155.56, 146.83, 116.54, 130.81, 155.56, 174.61],
    lead: [523.25, 659.25, 783.99, 659.25, 523.25, 466.16, 587.33, 698.46],
  },
  {
    bass: [110, 110, 130.81, 123.47, 98, 110, 130.81, 146.83],
    lead: [440, 523.25, 659.25, 523.25, 392, 466.16, 523.25, 587.33],
  },
  {
    bass: [146.83, 138.59, 164.81, 155.56, 130.81, 146.83, 174.61, 164.81],
    lead: [587.33, 698.46, 880, 698.46, 554.37, 622.25, 739.99, 830.61],
  },
];

function envTone(freq, dur, type, vol, when, slideTo) {
  if (!ac || muted || !freq) return;
  try {
    const t = when || ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type || "square";
    o.frequency.setValueAtTime(Math.max(1, freq), t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.03, dur));
    o.connect(g);
    g.connect(musicGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch (e) {}
}

function noiseAt(dur, vol, hpFreq, when) {
  if (!ac || muted) return;
  try {
    const t = when || ac.currentTime;
    const sz = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, sz, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < sz; i++) d[i] = Math.random() * 2 - 1;
    const n = ac.createBufferSource();
    n.buffer = buf;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol || 0.03, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const f = ac.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = hpFreq || 6000;
    n.connect(f);
    f.connect(g);
    g.connect(musicGain);
    n.start(t);
    n.stop(t + dur + 0.02);
  } catch (e) {}
}

function queueStep(step, time) {
  const tr = TRACKS[currentLevelIdx] || TRACKS[0];
  const s = step % 16;
  const bar = Math.floor(step / 16) % tr.bass.length;
  if (s === 0 || s === 8) envTone(168, 0.13, "sine", 0.28, time, 46);
  if (s === 4 || s === 12) {
    noiseAt(0.09, 0.055, 1400, time);
    envTone(196, 0.06, "triangle", 0.04, time);
  }
  if (s % 2 === 0) noiseAt(0.02, 0.016, 7500, time);
  if (s % 4 === 0) envTone(tr.bass[bar], 0.15, "sawtooth", 0.04, time);
  if (s === 0 || s === 3 || s === 7 || s === 10 || s === 12) {
    envTone(tr.lead[(bar + s) % tr.lead.length], 0.09, "square", 0.026, time);
  }
}

function startMusic() {
  stopMusic();
  if (!ac) return;
  mStep = 0;
  songStart = ac.currentTime + 0.05;
  nextNoteTime = songStart;
  musicTimer = setInterval(scheduleMusic, 25);
  scheduleMusic();
}
function scheduleMusic() {
  if (!ac) return;
  if (gameState !== "playing" && gameState !== "paused") {
    nextNoteTime = ac.currentTime + 0.05;
    return;
  }
  const horizon = ac.currentTime + 0.22;
  let guard = 0;
  while (nextNoteTime < horizon && guard < 32) {
    if (!muted) queueStep(mStep, nextNoteTime);
    mStep++;
    nextNoteTime += STEP_SEC;
    guard++;
  }
}
function stopMusic() {
  if (musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
}
function songTime() {
  if (ac && songStart) return Math.max(0, ac.currentTime - songStart);
  return now() / 1000;
}
function beatEnergy() {
  if (!ac || !songStart || gameState === "menu") return 0;
  const beatLen = 60 / BPM;
  let f = ((ac.currentTime - songStart) / beatLen) % 1;
  if (f < 0) f += 1;
  return Math.pow(Math.max(0, 1 - f * 2.5), 2);
}

// -------------------- Particles --------------------
function emitP(x, y, col, n, spd) {
  for (let i = 0; i < n; i++) {
    particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * (spd || 8),
      vy: (Math.random() - 0.5) * (spd || 8) - 2,
      life: 1,
      decay: 0.012 + Math.random() * 0.025,
      sz: 2 + Math.random() * 4,
      col: col || "#fff",
    });
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.08;
    p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.col;
    ctx.fillRect(p.x - cameraX, p.y, p.sz, p.sz);
  }
  ctx.globalAlpha = 1;
}

// ================================================================
// LEVEL DEFINITIONS
// ================================================================
// Physics-validated spacing:
//   Normal speed (6.2): ~142px clearable above spike height in one jump
//     → singles, doubles at 70px spacing OK
//   Fast speed (9): ~207px clearable
//     → triples at 60px spacing OK
//   Gap max: ~150px at normal, ~220px at fast
//   Platform spikes: 60px+ clear landing zone before spike
// ================================================================

function beatDist(speed) {
  return speed * (3600 / BPM);
}

function makeCursor() {
  const o = [];
  let x = 250;
  let spd = BASE_SPEED;
  const beat = () => beatDist(spd);
  return {
    obs: () => o,
    x: () => x,
    len: () => x + 420,
    skip(n) {
      x += beat() * n;
    },
    put(obj) {
      o.push(obj);
    },
    spike(dx, surf) {
      const s = { type: "spike", x: x + (dx || 0) };
      if (surf) s.surfY = surf;
      o.push(s);
    },
    spikeD(dx) {
      o.push({ type: "spikeD", x: x + (dx || 0), surfY: CEIL_Y });
    },
    pair() {
      this.spike(0);
      this.spike(58);
    },
    triple() {
      this.spike(0);
      this.spike(50);
      this.spike(100);
    },
    block(h, w) {
      h = h || 46;
      w = w || 58;
      o.push({ type: "block", x, y: groundY - h, w, h });
    },
    gap(w) {
      o.push({ type: "gap", x, w: w || 108 });
    },
    pad() {
      o.push({ type: "pad", x });
    },
    saw(yOff, r) {
      r = r || 18;
      o.push({ type: "saw", x: x + r, y: groundY - yOff, r });
    },
    coin(id, yOff, dx) {
      o.push({ type: "coin", id, x: x + (dx || 16), y: groundY - yOff });
    },
    setSpeed(name) {
      o.push({ type: "speedP", x, spd: name });
      spd = SPEEDS[name] || BASE_SPEED;
      x += beat() * 1.15;
    },
    ship() {
      o.push({ type: "shipP", x });
      x += beat() * 0.8;
    },
    cube() {
      o.push({ type: "cubeP", x });
      x += beat();
    },
    finish() {
      o.push({ type: "finish", x });
    },
    gate(midFrac, gapFrac, w) {
      const span = Math.max(180, groundY - CEIL_Y);
      const mid = CEIL_Y + span * midFrac;
      const half = (span * gapFrac) / 2;
      const top = mid - half;
      const bot = mid + half;
      if (top - CEIL_Y > 8) o.push({ type: "block", x, y: CEIL_Y, w, h: top - CEIL_Y });
      if (groundY - bot > 8) o.push({ type: "block", x, y: bot, w, h: groundY - bot });
    },
    dress() {
      const step = beatDist(BASE_SPEED);
      for (let dx = 160; dx < x; dx += step) {
        const n = Math.floor(dx / step);
        const h = 26 + (n % 5) * 16;
        o.push({ type: "deco", x: dx, y: groundY - h - 110, w: 14, h });
        if (n % 2 === 0) {
          o.push({
            type: "deco",
            x: dx + 36,
            y: CEIL_Y + 10,
            w: 12,
            h: 18 + (n % 3) * 12,
          });
        }
      }
    },
  };
}

function makeLevels() {
  const built = [buildLevel1(), buildLevel2(), buildLevel3(), buildLevel4()];
  const demonicSawLevel = window.DEMONIC_SAW_LEVEL || window.NDCL_LEVEL;
  if (demonicSawLevel && Array.isArray(demonicSawLevel.objs)) {
    const dl = compileEditor(demonicSawLevel.objs, demonicSawLevel.name);
    dl.hue = 335;
    delete dl.custom;
    built.push(dl);
  }
  built.push(...buildAmateurLevels());
  return built;
}

function buildAmateurLevels() {
  const first = makeCursor();
  first.skip(5);
  for (let i = 0; i < 5; i++) {
    first.spike();
    if (i < 3) {
      first.skip(2.5);
      first.coin(i, 22);
      first.skip(2.5);
    } else first.skip(5);
  }
  first.finish();
  first.dress();

  const second = makeCursor();
  second.skip(5);
  second.spike();
  second.skip(2.5);
  second.coin(0, 22);
  second.skip(2.5);
  second.block(34, 48);
  second.skip(3);
  second.coin(1, 22);
  second.skip(3);
  second.spike();
  second.skip(2.5);
  second.coin(2, 22);
  second.skip(2.5);
  second.block(34, 48);
  second.skip(6);
  second.spike();
  second.skip(5);
  second.finish();
  second.dress();

  const third = makeCursor();
  third.skip(5);
  for (let i = 0; i < 3; i++) {
    third.spike();
    third.skip(2);
    third.coin(i, 22);
    third.skip(2);
    third.spike();
    third.skip(6);
  }
  third.finish();
  third.dress();

  const fourth = makeCursor();
  fourth.skip(5);
  fourth.coin(0, 36, 20);
  fourth.pad();
  fourth.skip(2.5);
  fourth.spike();
  fourth.skip(2.5);
  fourth.coin(1, 54, 12);
  fourth.block(34, 48);
  fourth.skip(3);
  fourth.spike();
  fourth.skip(3);
  fourth.pad();
  fourth.skip(2.5);
  fourth.coin(2, 44, 18);
  fourth.spike();
  fourth.skip(7);
  fourth.finish();
  fourth.dress();

  const fifth = makeCursor();
  fifth.skip(5);
  fifth.coin(0, 82, 16);
  fifth.put({ type: "plat", x: fifth.x() + 56, y: groundY - 76, w: 110, h: 14 });
  fifth.skip(5);
  fifth.spike();
  fifth.skip(3);
  fifth.put({ type: "plat", x: fifth.x() + 48, y: groundY - 72, w: 140, h: 14 });
  fifth.coin(1, 112, 76);
  fifth.skip(5);
  fifth.block(34, 48);
  fifth.skip(3);
  fifth.coin(2, 48, 18);
  fifth.pad();
  fifth.skip(7);
  fifth.finish();
  fifth.dress();

  const sixth = makeCursor();
  sixth.skip(5);
  sixth.spike();
  sixth.skip(3);
  sixth.put({ type: "orb", x: sixth.x() + 38, y: groundY - 94 });
  sixth.coin(0, 138, 66);
  sixth.skip(5);
  sixth.block(32, 46);
  sixth.skip(3);
  sixth.spike();
  sixth.skip(3);
  sixth.coin(1, 64, 18);
  sixth.pad();
  sixth.skip(3);
  sixth.put({ type: "plat", x: sixth.x() + 44, y: groundY - 72, w: 132, h: 14 });
  sixth.coin(2, 108, 90);
  sixth.skip(7);
  sixth.finish();
  sixth.dress();

  return [
    { name: "First Steps", hue: 145, category: "amateur", speedScale: 0.78, obs: first.obs(), len: first.len(), coins: 3 },
    { name: "Wide Spaces", hue: 175, category: "amateur", speedScale: 0.78, obs: second.obs(), len: second.len(), coins: 3 },
    { name: "Gentle Rhythm", hue: 215, category: "amateur", speedScale: 0.78, obs: third.obs(), len: third.len(), coins: 3 },
    { name: "Bounce Garden", hue: 115, category: "amateur", speedScale: 0.78, obs: fourth.obs(), len: fourth.len(), coins: 3 },
    { name: "Cloud Steps", hue: 195, category: "amateur", speedScale: 0.78, obs: fifth.obs(), len: fifth.len(), coins: 3 },
    { name: "Glow Trail", hue: 285, category: "amateur", speedScale: 0.78, obs: sixth.obs(), len: sixth.len(), coins: 3 },
  ];
}

function buildLevel1() {
  const L = makeCursor();
  L.skip(4);
  for (let i = 0; i < 4; i++) {
    if (i === 1) L.coin(0, 86);
    L.spike();
    L.skip(2);
  }
  for (let i = 0; i < 3; i++) {
    L.pair();
    L.skip(2);
  }
  L.block(46, 62);
  L.skip(2);
  L.spike();
  L.skip(2);
  L.gap(108);
  L.skip(2);
  L.saw(24, 18);
  L.skip(2);
  L.saw(24, 18);
  L.skip(2);
  L.pad();
  {
    const px = L.x();
    L.put({ type: "plat", x: px + 90, y: groundY - 100, w: 370, h: 16 });
    L.put({ type: "spike", x: px + 300, surfY: groundY - 100 });
    L.put({ type: "coin", id: 1, x: px + 120, y: groundY - 150 });
  }
  L.skip(5);
  L.pair();
  L.skip(2);
  L.spike();
  L.skip(2);
  L.setSpeed("fast");
  for (let i = 0; i < 6; i++) {
    L.spike();
    L.skip(2);
  }
  L.gap(150);
  L.skip(2);
  L.pair();
  L.skip(2);
  L.setSpeed("normal");
  L.gap(176);
  L.put({ type: "orb", x: L.x() + 42, y: groundY - 108 });
  L.put({ type: "coin", id: 2, x: L.x() + 70, y: groundY - 156 });
  L.skip(2);
  for (let i = 0; i < 3; i++) {
    L.pair();
    L.skip(2);
  }
  L.block(48, 60);
  L.skip(2);
  L.saw(24, 18);
  L.skip(2);
  L.spike();
  L.skip(2);
  L.pad();
  L.skip(1.2);
  L.finish();
  L.dress();
  return { name: "Neon Pulse", hue: 200, category: "mid", obs: L.obs(), len: L.len(), coins: 3 };
}

function buildLevel2() {
  const L = makeCursor();
  L.skip(3);
  for (let i = 0; i < 3; i++) {
    L.pair();
    L.skip(2);
  }
  L.block(50, 60);
  L.skip(2);
  L.gap(116);
  L.skip(2);
  L.saw(24, 18);
  L.coin(0, 90, -8);
  L.skip(2);
  L.pair();
  L.skip(2);
  L.ship();
  {
    const step = 0.62;
    const bw = Math.ceil(beatDist(BASE_SPEED) * step) + 4;
    for (let i = 0; i < 34; i++) {
      const mid = 0.46 + Math.sin(i * 0.42) * 0.07;
      L.gate(mid, 0.5, bw);
      if (i === 16) {
        const span = Math.max(180, groundY - CEIL_Y);
        L.put({ type: "coin", id: 1, x: L.x() + bw * 0.5, y: CEIL_Y + span * mid });
      }
      L.skip(step);
    }
  }
  L.cube();
  L.skip(1);
  L.pair();
  L.skip(2);
  L.spike();
  L.skip(2);
  L.gap(120);
  L.skip(2);
  L.setSpeed("fast");
  for (let i = 0; i < 5; i++) {
    if (i % 2 === 0) L.pair();
    else L.spike();
    L.skip(2);
  }
  L.gap(160);
  L.skip(2);
  L.setSpeed("normal");
  L.pad();
  {
    const px = L.x();
    L.put({ type: "plat", x: px + 90, y: groundY - 108, w: 370, h: 16 });
    L.put({ type: "spike", x: px + 290, surfY: groundY - 108 });
  }
  L.skip(5);
  L.gap(170);
  L.put({ type: "orb", x: L.x() + 40, y: groundY - 112 });
  L.put({ type: "coin", id: 2, x: L.x() + 78, y: groundY - 160 });
  L.skip(2);
  L.pair();
  L.skip(2);
  L.saw(24, 18);
  L.skip(2);
  L.finish();
  L.dress();
  return { name: "Rebound", hue: 270, category: "mid", obs: L.obs(), len: L.len(), coins: 3 };
}

function buildLevel3() {
  const L = makeCursor();
  L.skip(2.5);
  L.setSpeed("fast");
  for (let i = 0; i < 3; i++) {
    L.pair();
    L.skip(2);
  }
  L.triple();
  L.skip(2);
  L.block(48, 56);
  L.skip(2);
  L.spike();
  L.coin(0, 92, 10);
  L.skip(2);
  L.gap(150);
  L.skip(2);
  L.setSpeed("normal");
  L.gap(240);
  L.put({ type: "orb", x: L.x() + 36, y: groundY - 104 });
  L.put({ type: "orb", x: L.x() + 130, y: groundY - 112 });
  L.skip(3);
  L.pair();
  L.skip(2);
  L.saw(24, 18);
  L.skip(2);
  L.saw(104, 15);
  L.skip(2);
  L.saw(24, 18);
  L.coin(1, 88, 8);
  L.skip(2);
  L.pair();
  L.skip(2);
  L.ship();
  {
    const step = 0.58;
    const bw = Math.ceil(beatDist(BASE_SPEED) * step) + 4;
    for (let i = 0; i < 28; i++) {
      const mid = 0.48 + Math.sin(i * 0.5) * 0.055;
      L.gate(mid, 0.44, bw);
      if (i === 14) {
        const span = Math.max(180, groundY - CEIL_Y);
        L.put({ type: "coin", id: 2, x: L.x() + bw * 0.5, y: CEIL_Y + span * mid });
      }
      L.skip(step);
    }
  }
  L.cube();
  L.skip(1);
  L.setSpeed("veryfast");
  for (let i = 0; i < 6; i++) {
    if (i === 2 || i === 5) L.pair();
    else L.spike();
    L.skip(2);
  }
  L.gap(170);
  L.skip(2);
  L.saw(24, 16);
  L.skip(2);
  L.spike();
  L.skip(2);
  L.finish();
  L.dress();
  return { name: "Spectral Drift", hue: 350, category: "hard", obs: L.obs(), len: L.len(), coins: 3 };
}

function buildLevel4() {
  const L = makeCursor();
  L.skip(3);
  L.setSpeed("fast");
  for (let i = 0; i < 3; i++) {
    L.pair();
    L.skip(2);
  }
  L.triple();
  L.skip(2);
  L.spikeD();
  L.skip(1.4);
  L.spikeD();
  L.skip(2);
  L.block(50, 56);
  L.skip(2);
  L.setSpeed("normal");
  L.gap(150);
  L.skip(2);
  L.pad();
  {
    const px = L.x();
    L.put({ type: "plat", x: px + 90, y: groundY - 105, w: 360, h: 16 });
    L.put({ type: "spike", x: px + 280, surfY: groundY - 105 });
    L.put({ type: "coin", id: 0, x: px + 120, y: groundY - 155 });
  }
  L.skip(5);
  L.ship();
  {
    const step = 0.6;
    const bw = Math.ceil(beatDist(BASE_SPEED) * step) + 4;
    for (let i = 0; i < 30; i++) {
      const mid = 0.5 + Math.sin(i * 0.45) * 0.06;
      L.gate(mid, 0.46, bw);
      if (i === 15) {
        const span = Math.max(180, groundY - CEIL_Y);
        L.put({ type: "coin", id: 1, x: L.x() + bw * 0.5, y: CEIL_Y + span * mid });
      }
      L.skip(step);
    }
  }
  L.cube();
  L.skip(1);
  L.setSpeed("veryfast");
  for (let i = 0; i < 6; i++) {
    if (i === 1 || i === 4) L.pair();
    else L.spike();
    L.skip(2);
  }
  L.setSpeed("normal");
  L.gap(170);
  L.skip(2);
  L.put({ type: "orb", x: L.x() + 40, y: groundY - 110 });
  L.put({ type: "coin", id: 2, x: L.x() + 76, y: groundY - 158 });
  L.skip(2);
  L.saw(24, 16);
  L.skip(2);
  L.pair();
  L.skip(2);
  L.finish();
  L.dress();
  return { name: "Neon Gauntlet", hue: 30, category: "hard", obs: L.obs(), len: L.len(), coins: 3 };
}

function onViewport() {
  const oldG = groundY;
  resize();
  const dy = groundY - oldG;
  levels = makeLevels();
  const previousLevel = levelData;
  if (gameState === "editor" || editorTesting) {
    const nextLevel = compileEditor(edObjs, edName);
    preserveHitObstacles(previousLevel, nextLevel);
    levelData = nextLevel;
  } else if (levelData && typeof currentLevelIdx === "number" && levels[currentLevelIdx]) {
    const nextLevel = levels[currentLevelIdx];
    preserveHitObstacles(previousLevel, nextLevel);
    levelData = nextLevel;
  }
  if (dy && gameState !== "menu" && gameState !== "editor") {
    P.y += dy;
    for (const cp of checkpoints) cp.y += dy;
    for (const state of recentPlayerStates) state.y += dy;
    if (deathCheckpointCandidate) deathCheckpointCandidate.y += dy;
    ghostRunGroundY += dy;
    for (const point of runGhostPoints) point[2] += dy;
  }
}

function preserveHitObstacles(previousLevel, nextLevel) {
  if (!previousLevel || !nextLevel) return;
  const hitCounts = new Map();
  for (const obstacle of previousLevel.obs) {
    if (!obstacle._hit) continue;
    const key = `${obstacle.type}|${obstacle.x}|${obstacle.id ?? ""}`;
    hitCounts.set(key, (hitCounts.get(key) || 0) + 1);
  }
  for (const obstacle of nextLevel.obs) {
    const key = `${obstacle.type}|${obstacle.x}|${obstacle.id ?? ""}`;
    const count = hitCounts.get(key) || 0;
    if (!count) continue;
    obstacle._hit = true;
    hitCounts.set(key, count - 1);
  }
}

let levels = [];
window.addEventListener("resize", onViewport);
window.addEventListener("orientationchange", onViewport);
onViewport();

// -------------------- Collision --------------------
function rr(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function ptInTri(px, py, x1, y1, x2, y2, x3, y3) {
  const d1 = (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
  const d2 = (px - x3) * (y2 - y3) - (x2 - x3) * (py - y3);
  const d3 = (px - x1) * (y3 - y1) - (x3 - x1) * (py - y1);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

function spikeHit(sx, sy) {
  const size = playerSize();
  const tx1 = sx,
    ty1 = sy,
    tx2 = sx + SPIKE_W,
    ty2 = sy,
    tx3 = sx + SPIKE_W / 2,
    ty3 = sy - SPIKE_H;
  const s = COL_SHRINK;
  const corners = [
    [P.x + s, P.y + s],
    [P.x + size - s, P.y + s],
    [P.x + s, P.y + size - s],
    [P.x + size - s, P.y + size - s],
    [P.x + size / 2, P.y + size / 2],
  ];
  for (const [cx, cy] of corners) {
    if (ptInTri(cx, cy, tx1, ty1, tx2, ty2, tx3, ty3)) return true;
  }
  return false;
}

function spikeHitDown(sx, sy) {
  const size = playerSize();
  const tx1 = sx,
    ty1 = sy,
    tx2 = sx + SPIKE_W,
    ty2 = sy,
    tx3 = sx + SPIKE_W / 2,
    ty3 = sy + SPIKE_H;
  const s = COL_SHRINK;
  const corners = [
    [P.x + s, P.y + s],
    [P.x + size - s, P.y + s],
    [P.x + s, P.y + size - s],
    [P.x + size - s, P.y + size - s],
    [P.x + size / 2, P.y + size / 2],
  ];
  for (const [cx, cy] of corners) {
    if (ptInTri(cx, cy, tx1, ty1, tx2, ty2, tx3, ty3)) return true;
  }
  return false;
}

function isGround(wx) {
  if (!levelData) return true;
  for (const o of levelData.obs) {
    if (o.type === "gap" && wx > o.x && wx < o.x + o.w) return false;
  }
  return true;
}

function checkpointSafe() {
  if (!levelData) return false;
  const size = playerSize();
  const clearance = Math.max(size * 2, P.speed * 12);
  for (const o of levelData.obs) {
    let left;
    let right;
    if (o.type === "gap") {
      left = o.x;
      right = o.x + o.w;
    } else if (o.type === "spike" || o.type === "spikeD") {
      left = o.x;
      right = o.x + SPIKE_W;
    } else if (o.type === "saw") {
      const radius = o.r || 18;
      left = o.x - radius;
      right = o.x + radius;
    } else if (o.type === "block" || o.type === "plat") {
      if (P.y + size <= o.y || P.y >= o.y + o.h) continue;
      left = o.x;
      right = o.x + o.w;
    } else {
      continue;
    }
    if (P.x + size + clearance > left && P.x - clearance < right) return false;
  }
  if (!P.isShip) return P.grounded;
  let ceil = CEIL_Y;
  let floor = groundY;
  let walls = 0;
  for (const o of levelData.obs) {
    if (o.type !== "block" && o.type !== "plat") continue;
    if (o.x > P.x + size || o.x + o.w < P.x) continue;
    walls++;
    if (o.y <= CEIL_Y + 2) ceil = Math.max(ceil, o.y + o.h);
    else floor = Math.min(floor, o.y);
  }
  if (floor - ceil < size + 48) return false;
  if (!walls) return P.y > CEIL_Y + 8 && P.y + size < groundY - 8;
  const mid = (ceil + floor) / 2 - size / 2;
  return Math.abs(P.y - mid) < 26;
}

// -------------------- Progress --------------------
function getProgress() {
  if (!levelData) return 0;
  return Math.min(
    100,
    Math.max(0, Math.floor(((P.x - 250) / (levelData.len - 550)) * 100))
  );
}

// -------------------- Ghost replay --------------------
function isValidGhost(ghost) {
  if (
    !ghost ||
    typeof ghost !== "object" ||
    (ghost.mode !== "practice" && ghost.mode !== "editor") ||
    !Number.isInteger(ghost.progress) ||
    ghost.progress < 0 ||
    ghost.progress > 100 ||
    typeof ghost.completed !== "boolean" ||
    !Number.isInteger(ghost.frames) ||
    ghost.frames < 0 ||
    !Number.isFinite(ghost.groundY) ||
    !Array.isArray(ghost.points) ||
    ghost.points.length < 2 ||
    ghost.points.length > MAX_GHOST_POINTS
  ) return false;

  let lastFrame = -1;
  return ghost.points.every((point) => {
    if (
      !Array.isArray(point) ||
      (point.length !== 5 && point.length !== 6) ||
      !Number.isInteger(point[0]) ||
      point[0] <= lastFrame ||
      !Number.isFinite(point[1]) ||
      !Number.isFinite(point[2]) ||
      !Number.isFinite(point[3]) ||
      (point[4] !== 0 && point[4] !== 1) ||
      (point.length === 6 && (!Number.isFinite(point[5]) || point[5] < 0.5 || point[5] > 2))
    ) return false;
    lastFrame = point[0];
    return true;
  });
}

function getGhostKey() {
  return levelData
    ? String(currentLevelIdx) + ":" + (editorTesting ? "editor" : "practice")
    : null;
}

function persistGhosts() {
  try {
    localStorage.setItem(GHOST_STORAGE_KEY, JSON.stringify(bestGhosts));
    return true;
  } catch (e) {
    console.warn("Couldn't save ghost replay", e);
    return false;
  }
}

function clearGhostForLevel(key) {
  const prefix = key + ":";
  for (const ghostKey of Object.keys(bestGhosts)) {
    if (ghostKey === key || ghostKey.startsWith(prefix)) delete bestGhosts[ghostKey];
  }
  persistGhosts();
}

function shiftCustomGhostsAfterDelete(deletedIndex) {
  const shifted = {};
  for (const [key, ghost] of Object.entries(bestGhosts)) {
    const match = /^c(\d+)(:.*)?$/.exec(key);
    if (!match) {
      shifted[key] = ghost;
      continue;
    }
    const index = Number(match[1]);
    if (index < deletedIndex) shifted[key] = ghost;
    else if (index > deletedIndex) shifted["c" + (index - 1) + (match[2] || "")] = ghost;
  }
  bestGhosts = shifted;
  persistGhosts();
}

function beginGhostRun() {
  activeGhostKey = practiceMode || editorTesting ? getGhostKey() : null;
  ghostFrame = 0;
  ghostRunGroundY = groundY;
  runGhostPoints = [[0, P.x, P.y, P.rot, P.isShip ? 1 : 0, P.sizeScale]];
  clipGhostFrame = 0;
  clipFinished = false;
  clipGhost =
    clipGhostData && clipGhostData.levelIdx === currentLevelIdx
      ? clipGhostData.ghost
      : null;
  clipSpectate = Boolean(clipGhost);
}

function recordGhostFrame() {
  ghostFrame++;
  if (clipGhost) {
    clipGhostFrame++;
    if (clipGhost.frames && clipGhostFrame >= clipGhost.frames) clipFinished = true;
  }
  if (!clipSpectate && ghostFrame % GHOST_SAMPLE_FRAMES === 0 && runGhostPoints.length < MAX_GHOST_POINTS) {
    runGhostPoints.push([ghostFrame, P.x, P.y, P.rot, P.isShip ? 1 : 0, P.sizeScale]);
  }
}

function finishGhostRun(completed) {
  const progress = completed ? 100 : getProgress();
  const last = runGhostPoints[runGhostPoints.length - 1];
  const finalPoint = [ghostFrame, P.x, P.y, P.rot, P.isShip ? 1 : 0, P.sizeScale];
  if (last && last[0] === ghostFrame) runGhostPoints[runGhostPoints.length - 1] = finalPoint;
  else if (runGhostPoints.length < MAX_GHOST_POINTS) runGhostPoints.push(finalPoint);
  else runGhostPoints[runGhostPoints.length - 1] = finalPoint;

  lastRunClip =
    Number.isInteger(currentLevelIdx) && currentLevelIdx >= 0 && runGhostPoints.length > 1
      ? {
          levelIdx: currentLevelIdx,
          name: levelData ? levelData.name : "",
          ghost: {
            mode: "practice",
            progress,
            completed: !!completed,
            frames: ghostFrame,
            groundY: ghostRunGroundY,
            points: runGhostPoints.slice(),
          },
        }
      : null;

  if (activeGhostKey) {
    const previous = bestGhosts[activeGhostKey];
    if (
      runGhostPoints.length > 1 &&
      (!previous || progress > previous.progress || (completed && !previous.completed))
    ) {
      bestGhosts[activeGhostKey] = {
        mode: editorTesting ? "editor" : "practice",
        progress,
        completed: completed || !!(previous && previous.completed),
        frames: ghostFrame,
        groundY: ghostRunGroundY,
        points: runGhostPoints.slice(),
      };
      persistGhosts();
    }
  }
  runGhostPoints = [];
}

function getGhostPosition(ghost, frame = ghostFrame) {
  const points = ghost.points;
  if (frame > ghost.frames) return null;
  let next = 1;
  while (next < points.length && points[next][0] < frame) next++;
  if (next >= points.length) {
    const last = points[points.length - 1];
    return frame === last[0]
      ? [last[1], last[2], last[3], last[4], last[5] || 1]
      : null;
  }
  const from = points[next - 1];
  const to = points[next];
  const fraction = Math.max(0, Math.min(1, (frame - from[0]) / (to[0] - from[0])));
  return [
    from[1] + (to[1] - from[1]) * fraction,
    from[2] + (to[2] - from[2]) * fraction,
    from[3] + (to[3] - from[3]) * fraction,
    fraction < 0.5 ? from[4] : to[4],
    (from[5] || 1) + ((to[5] || 1) - (from[5] || 1)) * fraction,
  ];
}

// -------------------- Start / Restart --------------------
function beginRankedReplay() {
  const replayFormat = window.NDReplayFormat;
  rankedReplayRecorder = null;
  lastRankedReplay = null;
  if (
    !replayFormat ||
    raceMode ||
    practiceMode ||
    editorTesting ||
    !Number.isInteger(currentLevelIdx) ||
    currentLevelIdx < 0 ||
    currentLevelIdx >= levels.length
  ) return;
  rankedReplayRecorder = replayFormat.createRecorder(inputHeld);
}

function recordRankedReplayFrame() {
  if (!rankedReplayRecorder) return;
  const replayFormat = window.NDReplayFormat;
  let mask = inputHeld ? replayFormat.JUMP : 0;
  if (momentumControl === "accelerate" || heldKeys.ArrowRight || heldKeys.KeyD) {
    mask |= replayFormat.ACCELERATE;
  }
  if (momentumControl === "brake" || heldKeys.ArrowLeft || heldKeys.KeyA) {
    mask |= replayFormat.BRAKE;
  }
  if (!replayFormat.recordFrame(rankedReplayRecorder, mask)) {
    rankedReplayRecorder = null;
  }
}

function finishRankedReplay() {
  lastRankedReplay = rankedReplayRecorder
    ? window.NDReplayFormat.finish(rankedReplayRecorder)
    : null;
  rankedReplayRecorder = null;
  return lastRankedReplay;
}

function startLevel(idx) {
  initAudio();
  editorTesting = false;
  currentLevelIdx = idx;
  levels = makeLevels();
  levelData = levels[idx];
  deathNum = 0;
  attemptNum = (totalAttempts[idx] || 0) + 1;
  totalAttempts[idx] = attemptNum;
  levelTimer = now();
  levelFinishTime = 0;
  resetPlayer(false);
  beginRankedReplay();
  beginGhostRun();
  gameState = "playing";
  startMusic();
  showAttemptFlash();
}

function restart() {
  if (practiceMode && checkpoints.length) {
    finishGhostRun(false);
    resetPlayer(true);
    beginGhostRun();
  } else {
    finishGhostRun(false);
    attemptNum++;
    totalAttempts[currentLevelIdx] = attemptNum;
    save();
    resetPlayer(false);
    beginGhostRun();
    startMusic();
  }
  beginRankedReplay();
  gameState = "playing";
  showAttemptFlash();
}

function showAttemptFlash() {
  attemptFlashAlpha = 1.5; // starts > 1 so it stays at full for a bit
  attemptFlashText = "Attempt " + attemptNum;
}

function kill() {
  if (P.dead || clipSpectate) return;
  const rankedReplay = finishRankedReplay();
  deathCheckpointCandidate = null;
  if (practiceMode && !editorTesting && recentPlayerStates.length) {
    const candidateIndex = Math.max(0, recentPlayerStates.length - 18);
    deathCheckpointCandidate = { ...recentPlayerStates[candidateIndex] };
  }
  finishGhostRun(false);
  P.dead = true;
  deathNum++;
  shakeIntensity = 14;
  sfxDie();
  const emitSize = playerSize();
  emitP(P.x + emitSize / 2, P.y + emitSize / 2, "#ff0040", 28, 12);
  emitP(P.x + emitSize / 2, P.y + emitSize / 2, "#ffcc00", 14, 8);
  const prog = getProgress();
  if (!bestProg[currentLevelIdx] || prog > bestProg[currentLevelIdx]) {
    bestProg[currentLevelIdx] = prog;
    save();
  }
  if (prog > 0 && !practiceMode && !editorTesting && !raceMode) {
    submitLeaderboardScore(currentLevelIdx, rankedReplay);
  }
  setTimeout(() => {
    if (gameState === "playing" && P.dead) gameState = "dead";
  }, 450);
}

function win() {
  if (clipSpectate) return;
  const rankedReplay = finishRankedReplay();
  finishGhostRun(true);
  P.done = true;
  gameState = "complete";
  if (raceMode && !raceWinnerId) {
    raceWinnerId = raceLocalPlayerId();
    raceWinnerName = racePlayerName();
  }
  if (raceMode && raceStartedAtMs) raceLocalFinishedAtMs = Date.now();
  bestProg[currentLevelIdx] = 100;
  save();
  if (!raceMode) submitLeaderboardScore(currentLevelIdx, rankedReplay);
  sfxWin();
  const emitSize = playerSize();
  emitP(P.x + emitSize / 2, P.y + emitSize / 2, "#00ff88", 45, 14);
  emitP(P.x + emitSize / 2, P.y + emitSize / 2, "#ffff00", 35, 10);
  emitP(P.x + emitSize / 2, P.y + emitSize / 2, "#ff44ff", 25, 8);
  stopMusic();
  levelFinishTime = (now() - levelTimer) / 1000;
}

// -------------------- Update --------------------
function update() {
  if (gameState !== "playing" || P.dead || P.done) return;
  if (!levelData) return;
  if (raceMode && raceStartAtMs) {
    if (Date.now() < raceStartAtMs) return;
    raceStartedAtMs = raceStartAtMs;
    raceStartAtMs = 0;
  }
  recordRankedReplayFrame();
  let pSize = playerSize();
  const portalTimeScale = advancePortalEffects();
  const enemySlowActive = raceMode && Date.now() < raceEnemySlowUntilMs;
  const timeScale = portalTimeScale * (enemySlowActive ? RACE_SLOW_TIME_SCALE : 1);

  recentPlayerStates.push(
    playerCheckpointSnapshot(P.x, P.y, P.isShip, P.speed, P.grounded)
  );
  if (recentPlayerStates.length > 36) recentPlayerStates.shift();

  recordGhostFrame();
  if (clipFinished) return;
  if (clipSpectate) {
    inputHeld = false;
    _inputWasDown = false;
  }
  inputJustDown = inputHeld && !_inputWasDown;
  _inputWasDown = inputHeld;

  P.x += P.speed * (levelData.speedScale || 1) * timeScale;

  // Update trail
  if (!clipSpectate) {
    trail.push({ x: P.x + pSize / 2, y: P.y + pSize / 2, life: 1, rot: P.rot, ship: P.isShip });
    if (trail.length > 18) trail.shift();
  }
  for (let i = trail.length - 1; i >= 0; i--) {
    trail[i].life -= 0.06;
    if (trail[i].life <= 0) trail.splice(i, 1);
  }

  // Practice checkpoints remember mode, height, and speed.
  if (practiceMode && P.x - lastCpX > 680 && checkpointSafe()) {
    checkpoints.push({
      x: P.x,
      y: P.y,
      isShip: P.isShip,
      speed: P.speed,
      grounded: P.grounded,
      sizeScale: P.sizeScale,
      gravityScale: P.gravityScale,
      extraJumps: P.extraJumps,
      sizeFrames: P.sizeFrames,
      gravityFrames: P.gravityFrames,
      slowTimeFrames: P.slowTimeFrames,
      momentumFrames: P.momentumFrames,
      momentumBaseSpeed: P.momentumBaseSpeed,
    });
    lastCpX = P.x;
    emitP(P.x + pSize / 2, P.y + pSize / 2, "#00ff88", 8, 3);
  }

  // Camera
  cameraX += (P.x - camAnchor() - cameraX) * 0.12;

  const solidBelow = isGround(P.x + pSize / 2);

  if (P.isShip) {
    // --- Ship mode ---
    if (inputHeld) P.vy += SHIP_FLY * P.gravityScale * timeScale;
    else P.vy += SHIP_GRAV * P.gravityScale * timeScale;
    P.vy = Math.max(-6.6, Math.min(6.6, P.vy));
    P.y += P.vy * timeScale;
    if (P.y < CEIL_Y) {
      P.y = CEIL_Y;
      P.vy = 0;
    }
    if (!solidBelow && P.y + pSize > groundY) {
      kill();
      return;
    }
    if (solidBelow && P.y + pSize >= groundY) {
      P.y = groundY - pSize;
      P.vy = 0;
    }
    P.rot = P.vy * 2 * (Math.PI / 180);

    // Block collisions in ship mode
    for (const o of levelData.obs) {
      if (o.type !== "plat" && o.type !== "block") continue;
      if (rr(P.x + 5, P.y + 5, pSize - 10, pSize - 10, o.x, o.y, o.w, o.h)) {
        kill();
        return;
      }
    }
    if (P.y > groundY + pSize || P.y > H + 150) {
      kill();
      return;
    }
  } else {
    // --- Cube mode ---
    P.vy += GRAVITY * P.gravityScale * timeScale;
    P.y += P.vy * timeScale;

    let onPlat = false;

    for (const o of levelData.obs) {
      if (o.type !== "plat" && o.type !== "block") continue;
      const ox = o.x,
        oy = o.y,
        ow = o.w,
        oh = o.h;
      if (P.x + pSize > ox && P.x < ox + ow) {
        // Land on top
        if (P.vy >= 0 && P.y + pSize >= oy && P.y + pSize <= oy + oh + P.vy + 2) {
          P.y = oy - pSize;
          P.vy = 0;
          if (!P.grounded) {
            sfxLand();
            P.extraJumps = 0;
          }
          P.grounded = true;
          onPlat = true;
        }
        // Bump head
        if (P.vy < 0 && P.y <= oy + oh && P.y >= oy - 2) {
          P.vy = 1;
          P.y = oy + oh;
        }
      }
      // Side collision
      if (P.y + pSize > oy + 2 && P.y < oy + oh - 2) {
        if (P.x + pSize > ox && P.x + pSize < ox + P.speed + 4 && P.x < ox) {
          kill();
          return;
        }
      }
    }

    // Ground
    if (solidBelow && P.y + pSize >= groundY) {
      // If player's top is below ground level, they fell through a gap — kill them
      if (P.y > groundY) {
        kill();
        return;
      }
      P.y = groundY - pSize;
      if (P.vy > 0 && !P.grounded) sfxLand();
      if (!P.grounded) P.extraJumps = 0;
      P.grounded = true;
      coyoteFrames = 4;
      P.vy = 0;
    } else if (!onPlat) {
      if (P.grounded) coyoteFrames = 4;
      P.grounded = false;
    }

    // Fell into gap / void — kill as soon as player falls a full tile below ground
    if (P.y > groundY + pSize) {
      kill();
      return;
    }

    // Jump
    if (inputJustDown && (P.grounded || coyoteFrames > 0 || P.extraJumps > 0)) {
      if (!P.grounded && coyoteFrames > 0 && Math.abs(P.y - (groundY - pSize)) <= 10) {
        P.y = groundY - pSize;
      }
      P.vy = JUMP_VEL;
      if (!P.grounded && coyoteFrames <= 0) P.extraJumps--;
      P.grounded = false;
      coyoteFrames = 0;
      P.tgtRot += Math.PI / 2;
      sfxJump();
    } else if (coyoteFrames > 0) {
      coyoteFrames = Math.max(0, coyoteFrames - timeScale);
    }

    // Rotation
    if (!P.grounded) {
      P.rot += (P.tgtRot - P.rot) * 0.14;
    } else {
      const snap = Math.round(P.rot / (Math.PI / 2)) * (Math.PI / 2);
      P.rot += (snap - P.rot) * 0.28;
    }
  }

  // --- Obstacle interactions ---
  for (const o of levelData.obs) {
    const dx = o.x - P.x;
    if (dx > 500 || dx < -500) continue;

    switch (o.type) {
      case "spike": {
        const surfY = o.surfY || groundY;
        if (spikeHit(o.x, surfY)) {
          kill();
          return;
        }
        break;
      }
      case "spikeD": {
        const surfY = o.surfY || CEIL_Y;
        if (spikeHitDown(o.x, surfY)) {
          kill();
          return;
        }
        break;
      }
      case "pad":
        if (
          !o._hit &&
          rr(P.x, P.y, pSize, pSize, o.x, groundY - 16, 40, 16)
        ) {
          P.vy = PAD_JUMP;
          P.grounded = false;
          coyoteFrames = 0;
          P.extraJumps = 0;
          P.tgtRot += Math.PI;
          sfxPad();
          o._hit = true;
        }
        break;
      case "orb":
        if (
          inputHeld &&
          !o._hit &&
          rr(P.x - 8, P.y - 8, pSize + 16, pSize + 16, o.x - 22, o.y - 22, 44, 44)
        ) {
          P.vy = ORB_JUMP;
          P.grounded = false;
          coyoteFrames = 0;
          P.extraJumps = 0;
          P.tgtRot += Math.PI / 2;
          sfxOrb();
          o._hit = true;
        }
        break;
      case "sizeSmallP":
      case "sizeBigP":
      case "bounceP":
      case "lowGravP":
      case "highGravP":
      case "doubleJumpP":
      case "slowTimeP":
      case "momentumP":
        activatePowerPortal(o, pSize);
        pSize = playerSize();
        break;
      case "speedP":
        if (rr(P.x, P.y, pSize, pSize, o.x - 20, CEIL_Y, 40, groundY - CEIL_Y)) {
          P.speed = SPEEDS[o.spd] || BASE_SPEED;
          if (P.momentumFrames > 0) P.momentumBaseSpeed = P.speed;
        }
        break;
      case "shipP":
        if (rr(P.x, P.y, pSize, pSize, o.x - 18, CEIL_Y, 52, groundY - CEIL_Y)) {
          if (!P.isShip) {
            P.isShip = true;
            P.vy = -1.5;
            coyoteFrames = 0;
          }
        }
        break;
      case "cubeP":
        if (rr(P.x, P.y, pSize, pSize, o.x - 18, CEIL_Y, 52, groundY - CEIL_Y)) {
          if (P.isShip) {
            P.isShip = false;
            P.grounded = false;
            coyoteFrames = 0;
            P.extraJumps = 0;
            P.vy = Math.min(P.vy, 2);
          }
        }
        break;
      case "saw": {
        const sy =
          o.y +
          (o.my ? Math.sin(songTime() * (o.ms || 0.5) * Math.PI * 2) * o.my : 0);
        const dist = Math.hypot(P.x + pSize / 2 - o.x, P.y + pSize / 2 - sy);
        if (dist < (o.r || 18) + pSize * 0.26) {
          kill();
          return;
        }
        break;
      }
      case "coin":
        if (
          !o._hit &&
          Math.hypot(P.x + pSize / 2 - o.x, P.y + pSize / 2 - o.y) < 34
        ) {
          o._hit = true;
          if (!coinsGot[currentLevelIdx]) coinsGot[currentLevelIdx] = {};
          coinsGot[currentLevelIdx][o.id] = 1;
          save();
          sfxCoin();
          emitP(o.x, o.y, "#ffd84a", 14, 5);
        }
        break;
      case "mover": {
        const my = o.y + Math.sin(now() * o.ms) * o.my;
        if (rr(P.x + 5, P.y + 5, pSize - 10, pSize - 10, o.x, my, o.w, o.h)) {
          kill();
          return;
        }
        break;
      }
      case "finish":
        if (rr(P.x, P.y, pSize, pSize, o.x - 10, CEIL_Y, 60, groundY - CEIL_Y)) {
          win();
          return;
        }
        break;
    }
  }
}

// ================================================================
// RENDERING
// ================================================================

function drawBG() {
  bgPulse *= 0.92;
  const hue = levelData ? levelData.hue : 220;
  const baseLit = 5;
  const energy = beatEnergy();
  const pulseLit = bgPulse * 6 + energy * 6;

  // Gradient background
  const bgGrd = ctx.createLinearGradient(0, 0, 0, H);
  bgGrd.addColorStop(0, `hsl(${hue}, 35%, ${baseLit + pulseLit + 2}%)`);
  bgGrd.addColorStop(0.7, `hsl(${hue}, 30%, ${baseLit + pulseLit}%)`);
  bgGrd.addColorStop(1, `hsl(${hue + 15}, 25%, ${baseLit + pulseLit - 1}%)`);
  ctx.fillStyle = bgGrd;
  ctx.fillRect(0, 0, W, H);

  // Parallax scrolling grid
  ctx.strokeStyle = `hsla(${hue}, 50%, ${15 + pulseLit * 2}%, 0.06)`;
  ctx.lineWidth = 1;
  const gs = 80;
  const ox = -(cameraX * 0.3 % gs);
  for (let gx = ox; gx < W; gx += gs) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 0; gy < H; gy += gs) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Parallax columns — slow, geometric, locked to the level color
  ctx.save();
  for (let i = 0; i < 9; i++) {
    const depth = 0.08 + (i % 3) * 0.045;
    const colW = 54 + (i % 3) * 22;
    const colH = 70 + (i % 4) * 36;
    const span = W + 520;
    const sx = ((i * 310 - cameraX * depth) % span + span) % span - 140;
    const sy = groundY - colH - 36 - (i % 3) * 22;
    ctx.globalAlpha = 0.05 + energy * 0.03;
    ctx.fillStyle = `hsl(${hue + i * 8}, 42%, 26%)`;
    ctx.fillRect(sx, sy, colW, colH);
    ctx.globalAlpha = 0.14 + energy * 0.2;
    ctx.fillStyle = `hsl(${hue}, 75%, 58%)`;
    ctx.fillRect(sx, sy, colW, 3);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawGroundAndCeil() {
  if (!levelData) return;
  const hue = levelData.hue;

  // Ground fill with gradient
  const gaps = levelData.obs
    .filter((o) => o.type === "gap")
    .sort((a, b) => a.x - b.x);
  let prev = -500;
  for (const g of gaps) {
    const gx = g.x - cameraX;
    const gg = ctx.createLinearGradient(0, groundY, 0, H);
    gg.addColorStop(0, `hsl(${hue}, 45%, 12%)`);
    gg.addColorStop(1, `hsl(${hue}, 35%, 6%)`);
    ctx.fillStyle = gg;
    ctx.fillRect(prev, groundY, gx - prev, H - groundY);
    prev = gx + g.w;
  }
  const gg2 = ctx.createLinearGradient(0, groundY, 0, H);
  gg2.addColorStop(0, `hsl(${hue}, 45%, 12%)`);
  gg2.addColorStop(1, `hsl(${hue}, 35%, 6%)`);
  ctx.fillStyle = gg2;
  ctx.fillRect(prev, groundY, W - prev + 2000, H - groundY);

  // Ground line blocks pattern
  ctx.save();
  ctx.strokeStyle = `hsla(${hue}, 70%, 30%, 0.15)`;
  ctx.lineWidth = 1;
  const bSz = 40;
  const bOx = -(cameraX % bSz);
  for (let bx = bOx; bx < W; bx += bSz) {
    const wx = bx + cameraX;
    if (!isGround(wx)) continue;
    ctx.beginPath();
    ctx.moveTo(bx, groundY);
    ctx.lineTo(bx, H);
    ctx.stroke();
  }
  for (let by = groundY + bSz; by < H; by += bSz) {
    ctx.beginPath();
    ctx.moveTo(0, by);
    ctx.lineTo(W, by);
    ctx.stroke();
  }
  ctx.restore();

  // Ground tiles brighten on the beat
  const energy = beatEnergy();
  const tile = 34;
  const tox = -(((cameraX % tile) + tile) % tile);
  for (let sx = tox; sx < W; sx += tile) {
    const wx = sx + cameraX;
    if (!isGround(wx + 2) || !isGround(wx + tile - 2)) continue;
    ctx.fillStyle = `hsl(${hue}, 38%, ${10 + energy * 5}%)`;
    ctx.fillRect(sx + 2, groundY + 6, tile - 4, tile - 5);
    ctx.fillStyle = `hsla(${hue}, 85%, ${50 + energy * 25}%, ${0.35 + energy * 0.45})`;
    ctx.fillRect(sx + 2, groundY + 6, tile - 4, 3);
  }

  // Glowing ground line — thicker with double glow
  ctx.save();
  ctx.shadowColor = `hsl(${hue}, 100%, 55%)`;
  ctx.shadowBlur = 16 + energy * 18;
  ctx.strokeStyle = `hsl(${hue}, 90%, 52%)`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  let pen = false;
  for (let sx = 0; sx < W; sx += 2) {
    const wx = sx + cameraX;
    if (isGround(wx)) {
      if (!pen) {
        ctx.moveTo(sx, groundY);
        pen = true;
      } else ctx.lineTo(sx, groundY);
    } else {
      pen = false;
    }
  }
  ctx.stroke();

  // Ceiling line — subtle
  ctx.shadowBlur = 10;
  ctx.strokeStyle = `hsla(${hue}, 80%, 45%, 0.6)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, CEIL_Y);
  ctx.lineTo(W, CEIL_Y);
  ctx.stroke();
  ctx.restore();
}

function drawObs() {
  if (!levelData) return;
  const hue = levelData.hue;

  for (const o of levelData.obs) {
    if (o.type !== "deco") continue;
    const sx = o.x - cameraX;
    if (sx < -40 || sx > W + 40) continue;
    ctx.fillStyle = `hsla(${hue}, 45%, 48%, 0.14)`;
    ctx.fillRect(sx, o.y, o.w, o.h);
    ctx.fillStyle = `hsla(${hue}, 80%, 62%, 0.32)`;
    ctx.fillRect(sx, o.y, o.w, 2);
  }

  for (const o of levelData.obs) {
    if (o.type === "deco") continue;
    const sx = o.x - cameraX;
    if (sx < -250 || sx > W + 250) continue;

    ctx.save();
    switch (o.type) {
      case "spike": {
        const surfY = o.surfY || groundY;
        // Gradient spike
        const sg = ctx.createLinearGradient(sx + SPIKE_W / 2, surfY - SPIKE_H, sx + SPIKE_W / 2, surfY);
        sg.addColorStop(0, `hsl(${hue + 30}, 100%, 60%)`);
        sg.addColorStop(1, `hsl(${hue + 30}, 80%, 35%)`);
        ctx.fillStyle = sg;
        ctx.shadowColor = `hsl(${hue + 30}, 100%, 55%)`;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(sx, surfY);
        ctx.lineTo(sx + SPIKE_W, surfY);
        ctx.lineTo(sx + SPIKE_W / 2, surfY - SPIKE_H);
        ctx.closePath();
        ctx.fill();
        // Inner highlight
        ctx.fillStyle = `hsla(${hue + 30}, 100%, 70%, 0.3)`;
        ctx.beginPath();
        ctx.moveTo(sx + SPIKE_W * 0.3, surfY);
        ctx.lineTo(sx + SPIKE_W * 0.7, surfY);
        ctx.lineTo(sx + SPIKE_W / 2, surfY - SPIKE_H * 0.6);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case "spikeD": {
        const surfY = o.surfY || CEIL_Y;
        const sg = ctx.createLinearGradient(sx + SPIKE_W / 2, surfY, sx + SPIKE_W / 2, surfY + SPIKE_H);
        sg.addColorStop(0, `hsl(${hue + 30}, 80%, 35%)`);
        sg.addColorStop(1, `hsl(${hue + 30}, 100%, 60%)`);
        ctx.fillStyle = sg;
        ctx.shadowColor = `hsl(${hue + 30}, 100%, 55%)`;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(sx, surfY);
        ctx.lineTo(sx + SPIKE_W, surfY);
        ctx.lineTo(sx + SPIKE_W / 2, surfY + SPIKE_H);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = `hsla(${hue + 30}, 100%, 70%, 0.3)`;
        ctx.beginPath();
        ctx.moveTo(sx + SPIKE_W * 0.3, surfY);
        ctx.lineTo(sx + SPIKE_W * 0.7, surfY);
        ctx.lineTo(sx + SPIKE_W / 2, surfY + SPIKE_H * 0.6);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case "plat": {
        const pg = ctx.createLinearGradient(0, o.y, 0, o.y + o.h);
        pg.addColorStop(0, `hsl(${hue}, 55%, 32%)`);
        pg.addColorStop(1, `hsl(${hue}, 45%, 22%)`);
        ctx.fillStyle = pg;
        ctx.shadowColor = `hsl(${hue}, 100%, 50%)`;
        ctx.shadowBlur = 8;
        ctx.fillRect(sx, o.y, o.w, o.h);
        ctx.strokeStyle = `hsl(${hue}, 90%, 55%)`;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(sx, o.y, o.w, o.h);
        break;
      }
      case "block": {
        const bg = ctx.createLinearGradient(0, o.y, 0, o.y + o.h);
        bg.addColorStop(0, `hsl(${hue + 10}, 40%, 24%)`);
        bg.addColorStop(1, `hsl(${hue + 10}, 30%, 14%)`);
        ctx.fillStyle = bg;
        ctx.shadowColor = `hsl(${hue}, 80%, 45%)`;
        ctx.shadowBlur = 8;
        ctx.fillRect(sx, o.y, o.w, o.h);
        ctx.strokeStyle = `hsl(${hue}, 65%, 45%)`;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, o.y, o.w, o.h);
        // Inner cross pattern
        ctx.strokeStyle = `hsla(${hue}, 50%, 35%, 0.25)`;
        ctx.lineWidth = 1;
        const cSz = 20;
        for (let cx = sx; cx < sx + o.w; cx += cSz) {
          ctx.beginPath();
          ctx.moveTo(cx, o.y);
          ctx.lineTo(cx, o.y + o.h);
          ctx.stroke();
        }
        break;
      }
      case "gap":
        break;
      case "pad": {
        const bounce = o._hit ? Math.sin(now() * 0.01) * 3 : 0;
        ctx.shadowColor = "#ffdd00";
        ctx.shadowBlur = 16;
        const pdg = ctx.createLinearGradient(sx + 20, groundY - 16, sx + 20, groundY);
        pdg.addColorStop(0, "#ffee44");
        pdg.addColorStop(1, "#cc9900");
        ctx.fillStyle = pdg;
        ctx.beginPath();
        ctx.moveTo(sx, groundY);
        ctx.lineTo(sx + 40, groundY);
        ctx.lineTo(sx + 30, groundY - 16 + bounce);
        ctx.lineTo(sx + 10, groundY - 16 + bounce);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case "orb": {
        const pulse = Math.sin(now() * 0.005) * 4;
        const used = o._hit;
        ctx.shadowColor = "#aa44ff";
        ctx.shadowBlur = used ? 0 : 22;
        // Outer ring
        if (!used) {
          ctx.strokeStyle = "rgba(170, 68, 255, 0.3)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sx, o.y, 18 + pulse * 0.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Main orb
        const og = ctx.createRadialGradient(sx - 3, o.y - 3, 2, sx, o.y, 13 + pulse);
        og.addColorStop(0, used ? "#555" : "#dd88ff");
        og.addColorStop(1, used ? "#333" : "#7722cc");
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(sx, o.y, 13 + pulse, 0, Math.PI * 2);
        ctx.fill();
        // Inner highlight
        if (!used) {
          ctx.fillStyle = "rgba(255,255,255,0.35)";
          ctx.beginPath();
          ctx.arc(sx - 3, o.y - 3, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case "speedP": {
        const cols = {
          slow: "#00aaff",
          normal: "#00ff88",
          fast: "#ff8800",
          veryfast: "#ff0044",
        };
        const c =
          playerEffectData && playerEffectData.style === "power"
            ? playerEffectData.color
            : cols[o.spd] || "#fff";
        ctx.strokeStyle = c;
        ctx.shadowColor = c;
        ctx.shadowBlur = 16;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(sx, CEIL_Y);
        ctx.lineTo(sx, groundY);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx - 16, groundY - 70);
        ctx.lineTo(sx + 10, groundY - 48);
        ctx.lineTo(sx - 16, groundY - 26);
        ctx.moveTo(sx - 4, groundY - 70);
        ctx.lineTo(sx + 22, groundY - 48);
        ctx.lineTo(sx - 4, groundY - 26);
        ctx.stroke();
        break;
      }
      case "sizeSmallP":
      case "sizeBigP":
      case "bounceP":
      case "lowGravP":
      case "highGravP":
      case "doubleJumpP":
      case "slowTimeP":
      case "momentumP": {
        const portals = {
          sizeSmallP: { color: "#44ddff", mark: "-" },
          sizeBigP: { color: "#ff66dd", mark: "+" },
          bounceP: { color: "#ffbb44", mark: "^" },
          lowGravP: { color: "#66ffbb", mark: "v" },
          highGravP: { color: "#ff6655", mark: "!" },
          doubleJumpP: { color: "#cc88ff", mark: "2" },
          slowTimeP: { color: "#66aaff", mark: "T" },
          momentumP: { color: "#ff9966", mark: "M" },
        };
        const portal = portals[o.type];
        const portalColor =
          playerEffectData && playerEffectData.style === "power"
            ? playerEffectData.color
            : portal.color;
        ctx.strokeStyle = portalColor;
        ctx.shadowColor = portalColor;
        ctx.shadowBlur = o._hit ? 4 : 18;
        ctx.globalAlpha = o._hit ? 0.4 : 0.9;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(sx, CEIL_Y);
        ctx.lineTo(sx, groundY);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = portalColor;
        ctx.beginPath();
        ctx.arc(sx, groundY - 52, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#101018";
        ctx.font = 'bold 18px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(portal.mark, sx, groundY - 46);
        break;
      }
      case "shipP":
      case "cubeP": {
        const c = o.type === "shipP" ? "#00ffcc" : "#ffcc00";
        ctx.strokeStyle = c;
        ctx.shadowColor = c;
        ctx.shadowBlur = 18;
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(sx, CEIL_Y);
        ctx.lineTo(sx, groundY);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (o.type === "shipP") {
          ctx.moveTo(sx - 16, groundY - 78);
          ctx.lineTo(sx + 18, groundY - 58);
          ctx.lineTo(sx - 16, groundY - 38);
        } else {
          ctx.rect(sx - 12, groundY - 78, 24, 24);
        }
        ctx.stroke();
        break;
      }
      case "saw": {
        const r = o.r || 18;
        const sy = o.y + (o.my ? Math.sin(songTime() * (o.ms || 0.5) * Math.PI * 2) * o.my : 0);
        ctx.translate(sx, sy);
        ctx.rotate(songTime() * 7);
        ctx.fillStyle = "#ff3355";
        ctx.shadowColor = "#ff3355";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        const teeth = 9;
        for (let i = 0; i < teeth; i++) {
          const a0 = (i / teeth) * Math.PI * 2;
          const a1 = ((i + 0.45) / teeth) * Math.PI * 2;
          ctx.lineTo(Math.cos(a0) * r * 0.72, Math.sin(a0) * r * 0.72);
          ctx.lineTo(Math.cos(a1) * (r + 6), Math.sin(a1) * (r + 6));
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#1a060c";
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case "coin": {
        if (o._hit) break;
        const bob = Math.sin(songTime() * 3 + (o.id || 0)) * 4;
        ctx.shadowColor = "#ffd84a";
        ctx.shadowBlur = 16;
        ctx.fillStyle = "#ffd84a";
        ctx.beginPath();
        ctx.arc(sx, o.y + bob, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff6b0";
        ctx.beginPath();
        ctx.arc(sx - 3, o.y + bob - 3, 3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case "mover": {
        const my = o.y + Math.sin(now() * o.ms) * o.my;
        const mg = ctx.createLinearGradient(sx, my, sx + o.w, my + o.h);
        mg.addColorStop(0, `hsl(${hue + 60}, 75%, 42%)`);
        mg.addColorStop(1, `hsl(${hue + 60}, 65%, 28%)`);
        ctx.fillStyle = mg;
        ctx.shadowColor = `hsl(${hue + 60}, 100%, 55%)`;
        ctx.shadowBlur = 12;
        ctx.fillRect(sx, my, o.w, o.h);
        ctx.strokeStyle = `hsl(${hue + 60}, 100%, 65%)`;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, my, o.w, o.h);
        // Danger indicator — pulsing inner
        ctx.fillStyle = `hsla(${hue + 60}, 100%, 65%, ${0.15 + Math.sin(now() * 0.008) * 0.1})`;
        ctx.fillRect(sx + 4, my + 4, o.w - 8, o.h - 8);
        break;
      }
      case "finish": {
        const t = now() * 0.003;
        const fcx = sx + 20, fcy = groundY - 55;
        // Outer glow
        const fg = ctx.createRadialGradient(fcx, fcy, 0, fcx, fcy, 55);
        fg.addColorStop(0, "rgba(255,255,255,0.15)");
        fg.addColorStop(0.5, "rgba(255,255,255,0.05)");
        fg.addColorStop(1, "transparent");
        ctx.fillStyle = fg;
        ctx.fillRect(fcx - 60, fcy - 60, 120, 120);
        // Spinning arcs
        ctx.shadowColor = "#fff";
        ctx.shadowBlur = 25;
        ctx.lineWidth = 3;
        const arcCols = ["#fff", "#00ff88", "#ffcc00"];
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = arcCols[i];
          ctx.beginPath();
          ctx.arc(fcx, fcy, 28 + i * 10, t + i * 0.7, t + i * 0.7 + Math.PI * 1.4);
          ctx.stroke();
        }
        // Center star
        ctx.fillStyle = "#fff";
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.arc(fcx, fcy, 6 + Math.sin(t * 2) * 2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }
    ctx.restore();
  }
}

function drawGhostReplay() {
  if (!ghostReplayVisible || !activeGhostKey) return;
  const ghost = bestGhosts[activeGhostKey];
  if (!ghost) return;
  const yOffset = groundY - ghost.groundY;

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < ghost.points.length; i++) {
    const point = ghost.points[i];
    const size = PS * (point[5] || 1);
    const sx = point[1] + size / 2 - cameraX;
    const sy = point[2] + yOffset + size / 2;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.strokeStyle = "rgba(190, 130, 255, 0.58)";
  ctx.lineWidth = 3;
  ctx.shadowColor = "#b879ff";
  ctx.shadowBlur = 12;
  ctx.stroke();

  const position = getGhostPosition(ghost);
  if (position) {
    const scale = position[4] || 1;
    ctx.translate(position[0] + (PS * scale) / 2 - cameraX, position[1] + yOffset + (PS * scale) / 2);
    ctx.rotate(position[2]);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 0.48;
    ctx.fillStyle = "#b879ff";
    ctx.strokeStyle = "#ead7ff";
    ctx.lineWidth = 2;
    if (position[3]) {
      ctx.beginPath();
      ctx.moveTo(PS / 2, 0);
      ctx.lineTo(-PS / 2, -PS / 3);
      ctx.lineTo(-PS / 3, 0);
      ctx.lineTo(-PS / 2, PS / 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(-PS / 2, -PS / 2, PS, PS);
      ctx.strokeRect(-PS / 2, -PS / 2, PS, PS);
    }
  }
  ctx.restore();
}

function drawClipGhost() {
  if (!clipGhost || gameState !== "playing" || P.dead || P.done) return;
  const ghost = clipGhost;
  const yOffset = groundY - ghost.groundY;

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < ghost.points.length; i++) {
    const point = ghost.points[i];
    const size = PS * (point[5] || 1);
    const sx = point[1] + size / 2 - cameraX;
    const sy = point[2] + yOffset + size / 2;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.strokeStyle = "rgba(80, 200, 255, 0.4)";
  ctx.lineWidth = 3;
  ctx.shadowColor = "#44ddff";
  ctx.shadowBlur = 10;
  ctx.stroke();

  const position = getGhostPosition(ghost, clipGhostFrame);
  if (position) {
    const scale = position[4] || 1;
    ctx.translate(position[0] + (PS * scale) / 2 - cameraX, position[1] + yOffset + (PS * scale) / 2);
    ctx.rotate(position[2]);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = "#44ddff";
    ctx.strokeStyle = "#bfefff";
    ctx.lineWidth = 2;
    if (position[3]) {
      ctx.beginPath();
      ctx.moveTo(PS / 2, 0);
      ctx.lineTo(-PS / 2, -PS / 3);
      ctx.lineTo(-PS / 3, 0);
      ctx.lineTo(-PS / 2, PS / 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(-PS / 2, -PS / 2, PS, PS);
      ctx.strokeRect(-PS / 2, -PS / 2, PS, PS);
    }
  }
  ctx.restore();

  if (clipFinished) {
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, H / 2 - 60, W, 120);
    ctx.fillStyle = "#bfefff";
    ctx.font = `bold ${Math.min(30, W * 0.07)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("Shared run finished", W / 2, H / 2 - 8);
    ctx.fillStyle = "#fff";
    ctx.font = '16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText("Click or press Esc for menu", W / 2, H / 2 + 26);
    ctx.restore();
  }
}

function drawKunaiShip(ctx, size, color) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = size * 0.22;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.arc(-size * 0.43, 0, size * 0.105, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, size * 0.055);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-size * 0.44, -size * 0.052);
  ctx.lineTo(-size * 0.085, -size * 0.064);
  ctx.lineTo(-size * 0.085, size * 0.064);
  ctx.lineTo(-size * 0.44, size * 0.052);
  ctx.closePath();
  ctx.fillStyle = "#26314b";
  ctx.fill();
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = Math.max(1, size * 0.025);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, size * 0.035);
  for (let wrap = 0; wrap < 3; wrap++) {
    const x = -size * 0.35 + wrap * size * 0.085;
    ctx.beginPath();
    ctx.moveTo(x - size * 0.035, -size * 0.05);
    ctx.lineTo(x + size * 0.035, size * 0.05);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(-size * 0.105, -size * 0.12);
  ctx.lineTo(-size * 0.105, size * 0.12);
  ctx.strokeStyle = "#d5e4f4";
  ctx.lineWidth = Math.max(1.5, size * 0.045);
  ctx.stroke();

  const blade = ctx.createLinearGradient(-size * 0.1, 0, size * 0.52, 0);
  blade.addColorStop(0, "#8797ac");
  blade.addColorStop(0.45, "#f5fbff");
  blade.addColorStop(1, color);
  ctx.beginPath();
  ctx.moveTo(size * 0.52, 0);
  ctx.lineTo(size * 0.025, -size * 0.225);
  ctx.lineTo(-size * 0.075, -size * 0.085);
  ctx.lineTo(-size * 0.105, 0);
  ctx.lineTo(-size * 0.075, size * 0.085);
  ctx.lineTo(size * 0.025, size * 0.225);
  ctx.closePath();
  ctx.fillStyle = blade;
  ctx.fill();
  ctx.strokeStyle = "#172033";
  ctx.lineWidth = Math.max(1.5, size * 0.04);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-size * 0.035, 0);
  ctx.lineTo(size * 0.43, 0);
  ctx.strokeStyle = "rgba(54, 72, 96, 0.7)";
  ctx.lineWidth = Math.max(1, size * 0.025);
  ctx.stroke();
  ctx.restore();
}

function drawShurikenTrail(ctx, size, color, rotation) {
  ctx.save();
  ctx.rotate(rotation);
  ctx.shadowColor = color;
  ctx.shadowBlur = size * 0.28;
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let point = 0; point < 8; point++) {
    const angle = -Math.PI / 2 + point * Math.PI / 4;
    const radius = point % 2 === 0 ? size * 0.5 : size * 0.19;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (point === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = "#20233b";
  ctx.lineWidth = Math.max(1, size * 0.075);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,255,255,0.78)";
  ctx.lineWidth = Math.max(0.8, size * 0.045);
  for (let blade = 0; blade < 4; blade++) {
    const angle = -Math.PI / 2 + blade * Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * size * 0.12, Math.sin(angle) * size * 0.12);
    ctx.lineTo(Math.cos(angle) * size * 0.37, Math.sin(angle) * size * 0.37);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, 0, size * 0.105, 0, Math.PI * 2);
  ctx.fillStyle = "#171b2e";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = Math.max(0.8, size * 0.04);
  ctx.stroke();
  ctx.restore();
}

function drawPlayer() {
  drawGhostReplay();
  if (P.dead || clipSpectate) return;
  const size = playerSize();
  const dx = P.x - cameraX;
  const cx = dx + size / 2,
    cy = P.y + size / 2;

  if (practiceMode && checkpoints.length) {
    ctx.save();
    ctx.strokeStyle = "rgba(0, 255, 136, 0.75)";
    ctx.lineWidth = 2;
    for (const cp of checkpoints) {
      const sx = cp.x - cameraX;
      if (sx < -10 || sx > W + 10) continue;
      const cpSize = PS * (cp.sizeScale || 1);
      ctx.beginPath();
      ctx.moveTo(sx, cp.y + cpSize);
      ctx.lineTo(sx, cp.y - 24);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw trail behind player
  if (trail.length > 1) {
    for (let i = 0; i < trail.length; i++) {
      const t = trail[i];
      const tx = t.x - cameraX;
      const ty = t.y;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(t.rot || 0);
      ctx.globalAlpha = t.life * 0.32;
      const sz = size * (0.35 + t.life * 0.45);
      ctx.fillStyle = playerFillStyle(ctx, -sz / 2, -sz / 2, sz / 2, sz / 2);
      if (playerTrailData && playerTrailData.style === "shuriken") {
        if (i % 3 === 0) {
          ctx.globalAlpha = Math.min(0.82, t.life * 0.78);
          drawShurikenTrail(ctx, sz, NINJA_COSMETIC_ACCENT, now() * 0.008 + i * 0.16);
        }
      } else if (t.ship && playerShipData && playerShipData.style === "kunai") {
        drawKunaiShip(ctx, sz, NINJA_COSMETIC_ACCENT);
      } else if (t.ship) {
        ctx.beginPath();
        ctx.moveTo(sz / 2, 0);
        ctx.lineTo(-sz / 2, -sz / 4);
        ctx.lineTo(-sz / 2, sz / 4);
        ctx.closePath();
        ctx.fill();
      } else if (playerSkin === "circle") {
        ctx.beginPath();
        ctx.arc(0, 0, sz / 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (playerSkin === "diamond") {
        ctx.beginPath();
        ctx.moveTo(0, -sz / 2);
        ctx.lineTo(sz / 2, 0);
        ctx.lineTo(0, sz / 2);
        ctx.lineTo(-sz / 2, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(P.rot);
  ctx.scale(P.sizeScale, P.sizeScale);

  const powerActive =
    P.powerFlashFrames > 0 ||
    P.sizeFrames > 0 ||
    P.gravityFrames > 0 ||
    P.slowTimeFrames > 0 ||
    P.momentumFrames > 0 ||
    P.extraJumps > 0;
  if (
    playerEffectData &&
    (playerEffectData.style === "pulse" ||
      playerEffectData.style === "spark" ||
      (playerEffectData.style === "power" && powerActive))
  ) {
    const effectColor = playerEffectData.color;
    const phase = now() * 0.004;
    ctx.save();
    ctx.globalAlpha = 0.5 + Math.sin(phase) * 0.2;
    ctx.strokeStyle = effectColor;
    ctx.shadowColor = effectColor;
    ctx.shadowBlur = 18;
    ctx.lineWidth = 2;
    if (playerEffectData.style === "power") {
      for (let ring = 0; ring < 3; ring++) {
        ctx.beginPath();
        ctx.arc(
          0,
          0,
          PS * (0.7 + ring * 0.2 + Math.sin(phase + ring) * 0.04),
          phase * (ring % 2 ? -1 : 1) + ring * 0.7,
          phase * (ring % 2 ? -1 : 1) + ring * 0.7 + Math.PI * 1.35
        );
        ctx.stroke();
      }
      ctx.fillStyle = effectColor;
      for (let spark = 0; spark < 4; spark++) {
        const angle = phase + spark * Math.PI / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * PS * 0.92, Math.sin(angle) * PS * 0.92, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, PS * (0.72 + Math.sin(phase) * 0.08), 0, Math.PI * 2);
      ctx.stroke();
    }
    if (playerEffectData.style === "spark") {
      ctx.fillStyle = effectColor;
      for (let i = 0; i < 4; i++) {
        const angle = phase + i * Math.PI / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * PS * 0.8, Math.sin(angle) * PS * 0.8, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  if (P.isShip) {
    ctx.save();
    ctx.shadowColor =
      (playerShipData && playerShipData.style === "kunai" && NINJA_COSMETIC_ACCENT) ||
      (playerEffectData && playerEffectData.color) ||
      playerColor;
    ctx.shadowBlur = 18;
    if (playerShipData && playerShipData.style === "kunai") {
      drawKunaiShip(ctx, PS, NINJA_COSMETIC_ACCENT);
    } else {
      let shipFill;
      if (playerGradientData) shipFill = playerFillStyle(ctx, -PS / 2, 0, PS / 2, 0);
      else {
        shipFill = ctx.createLinearGradient(-PS / 2, 0, PS / 2, 0);
        shipFill.addColorStop(0, colorAlpha(playerColor, 0.68));
        shipFill.addColorStop(1, playerColor);
      }
      ctx.fillStyle = shipFill;
      ctx.beginPath();
      ctx.moveTo(PS / 2, 0);
      ctx.lineTo(-PS / 2, -PS / 3);
      ctx.lineTo(-PS / 3, 0);
      ctx.lineTo(-PS / 2, PS / 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = 0.3 + Math.sin(now() * 0.015) * 0.1;
      ctx.fillStyle = playerColor;
      ctx.fillRect(-PS * 0.8, -4, PS * 0.35, 8);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.shadowColor = playerEffectData ? playerEffectData.color : playerColor;
    ctx.shadowBlur = 16;
    ctx.fillStyle = playerFillStyle(ctx, -PS / 2, -PS / 2, PS / 2, PS / 2);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.5;
    if (playerSkin === "circle") {
      ctx.beginPath();
      ctx.arc(0, 0, PS / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (playerSkin === "diamond") {
      ctx.beginPath();
      ctx.moveTo(0, -PS / 2);
      ctx.lineTo(PS / 2, 0);
      ctx.lineTo(0, PS / 2);
      ctx.lineTo(-PS / 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(-PS / 2, -PS / 2, PS, PS);
      ctx.strokeRect(-PS / 2, -PS / 2, PS, PS);
    }
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-7, -5, 3.5, 0, Math.PI * 2);
    ctx.arc(7, -5, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#14141c";
    ctx.beginPath();
    ctx.arc(-7, -5, 1.7, 0, Math.PI * 2);
    ctx.arc(7, -5, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.shadowColor = "#000";
  ctx.shadowBlur = 4;
  ctx.fillText(playerName, cx, P.y - 8, 150);
  ctx.restore();

  // Trail sparkle particles
  if (gameState === "playing" && !P.dead && Math.random() < 0.3) {
    emitP(P.x, P.y + size, playerColor, 1, 3);
  }
}

function pauseCheckpointButton() {
  const w = Math.min(250, W * 0.78);
  return { x: (W - w) / 2, y: H / 2 + 76, w, h: 36 };
}

function deathCheckpointButton() {
  const w = Math.min(270, W * 0.82);
  return { x: (W - w) / 2, y: Math.min(H / 2 + 112, H - 54), w, h: 34 };
}

function momentumControlButtons() {
  const y = H - 58;
  return {
    brake: { x: 12, y, w: 76, h: 44 },
    accelerate: { x: W - 88, y, w: 76, h: 44 },
  };
}

function drawHUD() {
  if (gameState !== "playing" && gameState !== "paused") return;
  const prog = getProgress();
  const hue = levelData ? levelData.hue : 200;

  // === Progress bar (upscaled) ===
  const bw = Math.min(W * 0.45, 500),
    bx = (W - bw) / 2,
    by = 18,
    bh = 10,
    br = bh / 2;

  // Track background
  ctx.save();
  ctx.beginPath();
  rRect(bx, by, bw, bh, br);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fill();

  // Filled portion with gradient
  if (prog > 0) {
    ctx.save();
    ctx.beginPath();
    rRect(bx, by, bw, bh, br);
    ctx.clip();
    const grd = ctx.createLinearGradient(bx, 0, bx + bw * (prog / 100), 0);
    grd.addColorStop(0, `hsl(${hue + 120}, 80%, 55%)`);
    grd.addColorStop(1, `hsl(${hue + 140}, 90%, 65%)`);
    ctx.fillStyle = grd;
    ctx.shadowColor = `hsl(${hue + 120}, 100%, 60%)`;
    ctx.shadowBlur = 10;
    ctx.fillRect(bx, by, bw * (prog / 100), bh);
    ctx.restore();
  }

  // Track border
  ctx.beginPath();
  rRect(bx, by, bw, bh, br);
  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Percentage text
  ctx.fillStyle = "#fff";
  ctx.font = 'bold 15px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.fillText(prog + "%", W / 2, by + bh + 20);

  // Level name
  ctx.font = '13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.fillText(levelData.name, W / 2, by + bh + 36);

  // Left info — larger
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = 'bold 16px "Segoe UI", system-ui, sans-serif';
  ctx.fillText("Attempt " + attemptNum, 56, 34);
  ctx.font = '14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.fillText("Deaths: " + deathNum, 56, 54);
  ctx.fillStyle = "#ffd84a";
  ctx.font = "bold 14px \"Segoe UI\", system-ui, sans-serif";
  ctx.fillText("\u25C6 Coins " + runCoins() + "/3", 56, practiceMode ? 96 : 74);
  if (practiceMode) {
    ctx.fillStyle = "#00ff88";
    ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText("PRACTICE", 56, 74);
  }

  // Back button (top-left, bigger hitbox)
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.font = 'bold 22px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.fillText("\u2190", 18, 34);

  // Touch-friendly pause control
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = '20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(gameState === "paused" ? "\u25B6" : "\u275A\u275A", W - 66, 34);

  // Mute button (top-right, bigger)
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = '20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(muted ? "\u{1F507}" : "\u{1F50A}", W - 20, 34);

  if (P.slowTimeFrames > 0) {
    ctx.fillStyle = "#88bbff";
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("SLOW TIME  " + (P.slowTimeFrames / 60).toFixed(1) + "s", W / 2, 112);
  }
  if (P.gravityFrames > 0) {
    const low = P.gravityScale < 1;
    ctx.fillStyle = low ? "#66ffbb" : "#ff6655";
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(
      (low ? "LOW GRAVITY  " : "HIGH GRAVITY  ") + (P.gravityFrames / 60).toFixed(1) + "s",
      W / 2,
      130
    );
  }
  if (P.sizeFrames > 0) {
    const small = P.sizeScale < 1;
    ctx.fillStyle = small ? "#44ddff" : "#ff66dd";
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(
      (small ? "SMALL  " : "BIG  ") + (P.sizeFrames / 60).toFixed(1) + "s",
      W / 2,
      148
    );
  }
  if (P.momentumFrames > 0 && gameState === "playing") {
    const buttons = momentumControlButtons();
    for (const [action, label] of [["brake", "BRAKE"], ["accelerate", "BOOST"]]) {
      const button = buttons[action];
      const active = momentumControl === action;
      ctx.fillStyle = active ? "rgba(255,153,102,0.4)" : "rgba(10,12,24,0.72)";
      ctx.strokeStyle = "#ff9966";
      ctx.lineWidth = 2;
      rRect(button.x, button.y, button.w, button.h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(label, button.x + button.w / 2, button.y + 27);
    }
    ctx.fillStyle = "#ffbb99";
    ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(
      "Momentum: " + P.speed.toFixed(1) + "  \u00B7  A/D or \u2190/\u2192",
      W / 2,
      H - 66
    );
  }

  // Attempt flash (larger)
  if (attemptFlashAlpha > 0) {
    attemptFlashAlpha -= 0.016;
    const a = Math.min(1, attemptFlashAlpha);
    ctx.globalAlpha = a;
    ctx.save();
    ctx.shadowColor = `hsl(${hue + 120}, 100%, 60%)`;
    ctx.shadowBlur = 30;
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${Math.min(56, W * 0.075)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(attemptFlashText, W / 2, H * 0.4);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // Pause overlay (improved)
  if (gameState === "paused") {
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 25;
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${Math.min(58, W * 0.08)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("PAUSED", W / 2, H / 2 - 35);
    ctx.restore();

    ctx.font = '18px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillText("Click to resume  \u00B7  P to unpause", W / 2, H / 2 + 15);

    ctx.fillStyle = "rgba(255,100,100,0.85)";
    ctx.font = 'bold 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(editorTesting ? "Esc \u2014 Back to Editor" : "Esc \u2014 Back to Menu", W / 2, H / 2 + 55);
    if (practiceMode && !editorTesting) {
      const button = pauseCheckpointButton();
      ctx.fillStyle = "rgba(0,255,136,0.12)";
      ctx.strokeStyle = "#00ff88";
      ctx.lineWidth = 1.5;
      rRect(button.x, button.y, button.w, button.h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#baffd9";
      ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("Set Checkpoint Here (C)", W / 2, button.y + 23);
    }
  }
}

function drawDeath() {
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(0, 0, W, H);

  // Red vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.8);
  vg.addColorStop(0, "transparent");
  vg.addColorStop(1, "rgba(255, 0, 40, 0.12)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.shadowColor = "#ff0040";
  ctx.shadowBlur = 35;
  ctx.fillStyle = "#ff0040";
  ctx.font = `bold ${Math.min(52, W * 0.07)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("You crashed!", W / 2, H / 2 - 55);
  ctx.restore();

  // Stats row
  const stats = [
    { label: "Progress", val: getProgress() + "%" },
    { label: "Attempt", val: "#" + attemptNum },
    { label: "Deaths", val: "" + deathNum },
  ];
  const statW = 100, gap = 20, totalW = stats.length * statW + (stats.length - 1) * gap;
  const sx = W / 2 - totalW / 2;
  stats.forEach((s, i) => {
    const bx = sx + i * (statW + gap);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    rRect(bx, H / 2 - 20, statW, 56, 8);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.font = '12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(s.label, bx + statW / 2, H / 2 - 2);
    ctx.fillStyle = "#fff";
    ctx.font = 'bold 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(s.val, bx + statW / 2, H / 2 + 26);
  });

  ctx.fillStyle = "#fff";
  ctx.font = 'bold 17px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("Click or Space to retry", W / 2, H / 2 + 70);
  ctx.fillStyle = "#ffd84a";
  ctx.font = "bold 14px \"Segoe UI\", system-ui, sans-serif";
  ctx.fillText("\u25C6 Coins " + runCoins() + "/3", W / 2, H / 2 + 94);

  if (practiceMode && !editorTesting) {
    const button = deathCheckpointButton();
    ctx.fillStyle = "rgba(0,255,136,0.12)";
    ctx.strokeStyle = "#00ff88";
    ctx.lineWidth = 1.5;
    rRect(button.x, button.y, button.w, button.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#baffd9";
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText("Set Checkpoint & Retry (C)", W / 2, button.y + 22);
  }

  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.font = '14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    editorTesting ? "Esc to return to the editor" : "Esc to go back to menu",
    W / 2,
    practiceMode && !editorTesting ? Math.min(H / 2 + 158, H - 12) : H / 2 + 118
  );
}

function drawWin() {
  ctx.fillStyle = "rgba(0,0,0,0.65)";
  ctx.fillRect(0, 0, W, H);

  // Green glow vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.15, W / 2, H / 2, H * 0.7);
  vg.addColorStop(0, "rgba(0, 255, 136, 0.08)");
  vg.addColorStop(1, "transparent");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.shadowColor = "#00ff88";
  ctx.shadowBlur = 40;
  ctx.fillStyle = "#00ff88";
  ctx.font = `bold ${Math.min(58, W * 0.08)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("Level Complete!", W / 2, H / 2 - 90);
  ctx.restore();

  ctx.fillStyle = "#fff";
  ctx.font = `bold ${Math.min(26, W * 0.035)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(levelData.name + "   \u00B7   Coins " + runCoins() + "/3", W / 2, H / 2 - 50);

  // Stats in boxes
  const stats = [
    { label: "Attempts", val: "" + attemptNum },
    { label: "Deaths", val: "" + deathNum },
    { label: "Time", val: levelFinishTime.toFixed(1) + "s" },
  ];
  const statW = 110, gap = 18, totalW = stats.length * statW + (stats.length - 1) * gap;
  const sx = W / 2 - totalW / 2;
  stats.forEach((s, i) => {
    const bx = sx + i * (statW + gap);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    rRect(bx, H / 2 - 25, statW, 60, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,255,136,0.2)";
    ctx.lineWidth = 1;
    rRect(bx, H / 2 - 25, statW, 60, 8);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.font = '12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(s.label, bx + statW / 2, H / 2 - 5);
    ctx.fillStyle = "#fff";
    ctx.font = 'bold 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(s.val, bx + statW / 2, H / 2 + 25);
  });

  ctx.fillStyle = "#fff";
  ctx.font = 'bold 17px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("Click or Space to continue", W / 2, H / 2 + 80);

  if (!editorTesting && !raceMode && Number.isInteger(currentLevelIdx)) {
    const bw = Math.min(190, W * 0.4);
    const bx = W / 2 - bw / 2;
    const by = H / 2 + 98;
    winShareBtn = { x: bx, y: by, w: bw, h: 34 };
    const canShare = Boolean(lastRunClip && supabaseClient);
    ctx.globalAlpha = canShare ? 1 : 0.45;
    ctx.fillStyle = "rgba(68, 221, 255, 0.14)";
    ctx.strokeStyle = "#44ddff";
    ctx.lineWidth = 1.5;
    rRect(bx, by, bw, 34, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#bfefff";
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("Share run", W / 2, by + 22);
    ctx.globalAlpha = 1;
    if (winShareMsg && Date.now() - winShareMsgT < 5000) {
      ctx.fillStyle = "#9be8a0";
      ctx.font = '12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(winShareMsg, W / 2, by + 52);
    }
  } else {
    winShareBtn = null;
  }
}

// -------------------- Menu --------------------
let menuBtns = [];
let menuPointer = null;

function isMenuPointerOver(x, y, w, h) {
  return gameState === "menu" &&
    menuPointer !== null &&
    menuPointer.x >= x &&
    menuPointer.x <= x + w &&
    menuPointer.y >= y &&
    menuPointer.y <= y + h;
}

function rRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function colorAlpha(c, a) {
  if (c.startsWith("#")) {
    let hex = c.slice(1);
    if (hex.length === 3) hex = hex.split("").map((ch) => ch + ch).join("");
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return `rgba(${r},${g},${b},${a})`;
    }
  }
  if (c.startsWith("hsl(")) return c.replace("hsl(", "hsla(").replace(")", `, ${a})`);
  return c;
}

function levelMenuLayout() {
  const landscape = landscapePhone();
  const top = landscape ? H * 0.21 : H * 0.18;
  const step = landscape ? 64 : 74;
  const backY = H - 52;
  const visibleCount = Math.max(1, Math.floor((backY - 14 - top) / step));
  const totalCount = levelMenuEntries().length;
  const maxScroll = Math.max(0, totalCount - visibleCount);
  levelMenuScroll = Math.max(0, Math.min(maxScroll, levelMenuScroll));
  return { top, step, rowHeight: step - 8, visibleCount, totalCount, maxScroll, backY };
}

function levelMenuEntries() {
  const builtIn = levels
    .map((level, levelIndex) => ({ level, levelIndex, customIndex: -1 }))
    .filter((entry) => levelCategoryOf(entry.level) === levelCategory);
  if (levelCategory !== "hard") return builtIn;
  return builtIn.concat(
    editorLevels.map((level, customIndex) => ({ level, levelIndex: -1, customIndex }))
  );
}

function levelCategoryOf(level) {
  return level.category === "amateur" || level.category === "mid" || level.category === "hard"
    ? level.category
    : "hard";
}

function setLevelCategory(category) {
  if (category === "standard") category = "hard";
  if (category !== "hard" && category !== "mid" && category !== "amateur") return;
  levelCategory = category;
  levelMenuScroll = 0;
  menuSel = 0;
}

function ensureLevelMenuSelectionVisible() {
  const layout = levelMenuLayout();
  if (menuSel < levelMenuScroll) levelMenuScroll = menuSel;
  else if (menuSel < layout.totalCount && menuSel >= levelMenuScroll + layout.visibleCount) {
    levelMenuScroll = menuSel - layout.visibleCount + 1;
  }
  levelMenuScroll = Math.max(0, Math.min(layout.maxScroll, levelMenuScroll));
}

function selectMenuLevel(idx) {
  const entry = levelMenuEntries()[idx];
  if (!entry) return;
  if (entry.customIndex >= 0) startSavedLevel(entry.customIndex);
  else startLevel(entry.levelIndex);
}

function menuEnter(i, stagger = 55, dur = 260) {
  const t = Math.max(0, Math.min(1, (now() - menuAnimStart - i * stagger) / dur));
  return 1 - Math.pow(1 - t, 3);
}

async function submitScoreEntry(levelIndex, replay) {
  if (!supabaseClient || !authUser || practiceMode || editorTesting) return;
  const key = String(levelIndex);
  const t = Date.now();
  if (t - (lbSubmitAt[key] || 0) < 15000) return;
  lbSubmitAt[key] = t;
  if (!window.NDReplayFormat || !window.NDReplayFormat.isValid(replay)) {
    showAccountMessage("This run could not be verified; score not submitted");
    return;
  }
  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error || !data.session || !data.session.access_token) {
      showAccountMessage("Sign in again to submit your score");
      return;
    }
    const response = await fetch(apiUrl("/api/verify-score"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.session.access_token}`,
      },
      body: JSON.stringify({
        levelIndex,
        replay,
        displayName: (playerName || "Player").slice(0, 18),
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      console.warn("[leaderboard] Server rejected replay:", result.error);
      showAccountMessage(result.error || "Score could not be verified by the server");
      return;
    }
    showAccountMessage("Replay verified and score submitted");
  } catch (error) {
    console.warn("[leaderboard] Score submission failed:", error);
    showAccountMessage("Score verification service could not be reached");
  }
}

function submitLeaderboardScore(levelIdx, replay) {
  if (typeof levelIdx !== "number" || levelIdx < 0 || levelIdx >= levels.length) return;
  submitScoreEntry(levelIdx, replay);
}

function lbKeyFor(idx) {
  return idx >= levels.length ? "all" : String(idx);
}

async function loadLeaderboard(idx) {
  lbLoading = true;
  lbError = "";
  lbOwn = null;
  try {
    if (!supabaseClient) {
      lbRows = null;
      lbError = "unavailable";
      return;
    }
    const key = lbKeyFor(idx);
    const { data, error } = await supabaseClient
      .from("leaderboard")
      .select("user_id,display_name,best_percent,coins,updated_at,verified")
      .eq("level_key", key)
      .eq("verified", true)
      .order("verified", { ascending: false })
      .order("best_percent", { ascending: false })
      .order("coins", { ascending: false })
      .order("updated_at", { ascending: true })
      .limit(20);
    if (lbLevelIdx !== idx) return; // user switched tabs while loading
    if (error) {
      lbRows = null;
      lbError = error.message || "unavailable";
      return;
    }
    lbRows = data || [];

    // Look up the signed-in player's own rank on this board.
    if (authUser) {
      const { data: mine } = await supabaseClient
        .from("leaderboard")
        .select("best_percent,coins,verified")
        .eq("user_id", authUser.id)
        .eq("level_key", key)
        .eq("verified", true)
        .maybeSingle();
      if (lbLevelIdx !== idx) return;
      if (mine) {
        const { count } = await supabaseClient
          .from("leaderboard")
          .select("*", { count: "exact", head: true })
          .eq("level_key", key)
          .eq("verified", true)
          .or(
            `best_percent.gt.${mine.best_percent},and(best_percent.eq.${mine.best_percent},coins.gt.${mine.coins})`
          );
        if (lbLevelIdx !== idx) return;
        lbOwn = {
          rank: (count || 0) + 1,
          best_percent: mine.best_percent,
          coins: mine.coins,
          verified: mine.verified,
        };
      }
    }
  } catch (e) {
    if (lbLevelIdx === idx) {
      lbRows = null;
      lbError = "unavailable";
    }
  } finally {
    if (lbLevelIdx === idx) lbLoading = false;
  }
}

function openLeaderboard() {
  menuScreen = "leaderboard";
  menuSel = 0;
  lbLevelIdx = Math.max(0, Math.min(lbLevelIdx, levels.length));
  loadLeaderboard(lbLevelIdx);
}

function drawMenu() {
  // Clean dark background
  ctx.fillStyle = "#0b0b14";
  ctx.fillRect(0, 0, W, H);

  // Animated subtle grid with slight parallax
  const t = now() * 0.00008;
  ctx.strokeStyle = "rgba(60, 60, 120, 0.06)";
  ctx.lineWidth = 1;
  const gs = 70;
  const ox = (t * 400) % gs;
  for (let gx = -gs + ox; gx < W + gs; gx += gs) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 0; gy < H; gy += gs) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Floating ambient particles
  ctx.save();
  for (let i = 0; i < 25; i++) {
    const px = ((Math.sin(t * 800 + i * 7.3) + 1) / 2) * W;
    const py = ((Math.cos(t * 600 + i * 4.1) + 1) / 2) * H;
    const r = 1 + Math.sin(t * 1200 + i) * 0.8;
    ctx.globalAlpha = 0.08 + Math.sin(t * 900 + i * 2) * 0.04;
    ctx.fillStyle = `hsl(${(i * 47 + t * 3000) % 360}, 60%, 60%)`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Ambient neon orbs drifting behind the UI
  const orbT = now() * 0.0004;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const orbDefs = [
    [W * (0.5 + Math.sin(orbT) * 0.22), H * 0.28, Math.max(W, H) * 0.4, "rgba(88,101,242,0.055)"],
    [W * (0.5 - Math.sin(orbT * 0.8) * 0.25), H * 0.78, Math.max(W, H) * 0.32, "rgba(0,255,136,0.045)"],
    [W * (0.15 + Math.cos(orbT * 0.6) * 0.08), H * 0.55, Math.max(W, H) * 0.25, "rgba(255,107,107,0.035)"],
  ];
  for (const [ox, oy, or, oc] of orbDefs) {
    const og = ctx.createRadialGradient(ox, oy, 0, ox, oy, or);
    og.addColorStop(0, oc);
    og.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = og;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();

  menuBtns = [];
  if (menuAnimScreen !== menuScreen) {
    menuAnimScreen = menuScreen;
    menuAnimStart = now();
  }

  // Settings cogwheel — top-left corner on list-style menu screens
  if (menuScreen !== "settings" && menuScreen !== "account") {
    const gearSize = Math.min(40, Math.max(34, H * 0.06));
    const gx = 14;
    const gy = 12;
    const gearHover = isMenuPointerOver(gx - 4, gy - 4, gearSize + 8, gearSize + 8);
    ctx.save();
    ctx.shadowColor = "#aa88ff";
    ctx.shadowBlur = gearHover ? 20 : 12;
    ctx.fillStyle = gearHover ? "#fff" : "rgba(170,136,255,0.85)";
    ctx.font = `bold ${gearSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("\u2699", gx, gy);
    ctx.restore();
    menuBtns.push({ x: gx - 4, y: gy - 4, w: gearSize + 8, h: gearSize + 8, act: 98 });
  }

  ctx.save();
  ctx.globalAlpha = menuEnter(0, 0, 300);

  if (menuScreen === "main") {
    const compact = viewportHeight < 420 || landscapePhone();
    // Title with double glow
    ctx.save();
    ctx.shadowColor = "#00ff88";
    ctx.shadowBlur = 30 + Math.sin(now() * 0.004) * 15;
    ctx.fillStyle = "#fff";
    const titleSize = Math.min(68, W * 0.085, compact ? H * 0.08 : 68);
    ctx.font = `bold ${titleSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.letterSpacing = compact ? "4px" : "10px";
    ctx.fillText("NEON DASH", W / 2, compact ? H * 0.1 : H * 0.2, W * 0.94);
    ctx.restore();

    // Subtitle with accent
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.font = `${Math.min(16, W * 0.02)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(
      "An original neon rhythm game  \u00B7  " + playerName,
      W / 2,
      compact ? H * 0.2 : H * 0.2 + 36,
      W * 0.8
    );

    // Decorative line
    const lineW = Math.min(240, W * 0.3);
    if (!compact) {
      ctx.save();
      ctx.strokeStyle = "rgba(0, 255, 136, 0.2)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(W / 2 - lineW / 2, H * 0.2 + 50);
      ctx.lineTo(W / 2 + lineW / 2, H * 0.2 + 50);
      ctx.stroke();
      ctx.restore();
    }

    const bw = Math.min(280, W * 0.4);
    const bx = W / 2 - bw / 2;
    const items = [
      { label: "\u25B6  Play", col: "#00ff88" },
      { label: "\u270E  Editor", col: "#44ddff" },
      {
        label: "Practice: " + (practiceMode ? "ON" : "OFF"),
        col: practiceMode ? "#ffaa00" : "#555",
      },
      {
        label: "Sound: " + (muted ? "OFF" : "ON"),
        col: muted ? "#ff4444" : "#555",
      },
      { label: "\u263E  Community", col: "#5865F2" },
      { label: "Account", col: "#ffd43b" },
      { label: "Players / Shop", col: "#44ddff" },
      { label: "Race Mode", col: "#ff66cc" },
    ];
    const bh = compact
      ? items.length > 6
        ? Math.min(coarsePointer ? 34 : 32, Math.max(coarsePointer ? 28 : 26, H * 0.075))
        : Math.min(coarsePointer ? 44 : 38, Math.max(coarsePointer ? 38 : 30, H * 0.09))
      : Math.min(54, Math.max(40, (H * 0.46) / items.length));
    const gap = bh + (compact ? 4 : 8);
    const top = compact
      ? Math.min(H * 0.29, H - 24 - items.length * gap)
      : Math.min(H * 0.34, H - 28 - items.length * gap);

    // Soft glow behind the button column
    const glowCy = top + (items.length * gap) / 2;
    const glow = ctx.createRadialGradient(W / 2, glowCy, 10, W / 2, glowCy, H * 0.45);
    glow.addColorStop(0, "rgba(120,80,255,0.08)");
    glow.addColorStop(1, "rgba(120,80,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    items.forEach((it, i) => {
      const enter = menuEnter(i);
      const by = top + i * gap + (1 - enter) * 18;
      const hov = menuSel === i || isMenuPointerOver(bx, by, bw, bh);
      ctx.save();
      ctx.globalAlpha = enter;
      if (hov) {
        ctx.shadowColor = it.col;
        ctx.shadowBlur = 18;
      }
      const grd = ctx.createLinearGradient(bx, by, bx, by + bh);
      if (hov) {
        grd.addColorStop(0, it.col);
        grd.addColorStop(1, colorAlpha(it.col, 0.75));
      } else {
        grd.addColorStop(0, colorAlpha(it.col, 0.14));
        grd.addColorStop(1, colorAlpha(it.col, 0.05));
      }
      ctx.fillStyle = grd;
      ctx.strokeStyle = hov ? it.col : colorAlpha(it.col, 0.45);
      ctx.lineWidth = hov ? 2.5 : 1.5;
      rRect(bx, by, bw, bh, 14);
      ctx.fill();
      ctx.stroke();
      if (hov) {
        const sweep = ((now() * 0.00035) % 1.3) - 0.15;
        const sx = bx + sweep * bw * 1.5 - bw * 0.4;
        const sheen = ctx.createLinearGradient(sx - 30, by, sx + 30, by + bh);
        sheen.addColorStop(0, "rgba(255,255,255,0)");
        sheen.addColorStop(0.5, "rgba(255,255,255,0.22)");
        sheen.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = sheen;
        rRect(bx, by, bw, bh, 14);
        ctx.fill();
      }
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.fillStyle = hov ? "#000" : "rgba(255,255,255,0.92)";
      ctx.font = `bold ${Math.min(20, W * 0.028)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(it.label, W / 2, by + bh * 0.64);
      ctx.restore();
      menuBtns.push({ x: bx, y: by, w: bw, h: bh, act: i });
    });

    // Controls footer
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.font = `${Math.min(13, W * 0.016)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(
      "Space / Click to jump  \u00B7  P pause  \u00B7  Esc menu  \u00B7  M mute  \u00B7  F fullscreen",
      W / 2,
      H - 22
    );
  } else if (menuScreen === "levels") {
    // Level select — title
    ctx.save();
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 15;
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${Math.min(42, W * 0.055, landscapePhone() || viewportHeight < 400 ? H * 0.075 : 42)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.letterSpacing = "6px";
    ctx.fillText("Select Level", W / 2, H * 0.075);
    ctx.restore();

    const categoryY = H * 0.105;
    const categoryH = Math.min(34, H * 0.075);
    const categoryW = Math.min(126, W * 0.29);
    const categoryGap = 6;
    const categories = [
      { id: "hard", label: "Hard", act: 96, color: "#ff647c" },
      { id: "mid", label: "Mid", act: 94, color: "#ffc857" },
      { id: "amateur", label: "Amateur", act: 95, color: "#7dffb2" },
    ];
    const categoryStartX =
      W / 2 - (categories.length * categoryW + (categories.length - 1) * categoryGap) / 2;
    for (let i = 0; i < categories.length; i++) {
      const category = categories[i];
      const x = categoryStartX + i * (categoryW + categoryGap);
      const selected = levelCategory === category.id;
      ctx.fillStyle = selected ? colorAlpha(category.color, 0.3) : "rgba(255,255,255,0.04)";
      ctx.strokeStyle = selected ? category.color : colorAlpha(category.color, 0.4);
      ctx.lineWidth = selected ? 2 : 1;
      rRect(x, categoryY, categoryW, categoryH, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = selected ? "#fff" : "rgba(255,255,255,0.62)";
      ctx.font = `bold ${Math.min(15, categoryH * 0.48)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(category.label, x + categoryW / 2, categoryY + categoryH * 0.65);
      menuBtns.push({ x, y: categoryY, w: categoryW, h: categoryH, act: category.act });
    }

    const layout = levelMenuLayout();
    const bw = Math.min(360, W * 0.5);
    const bx = W / 2 - bw / 2;
    const end = Math.min(layout.totalCount, levelMenuScroll + layout.visibleCount);
    const entries = levelMenuEntries();
    for (let i = levelMenuScroll; i < end; i++) {
      const entry = entries[i];
      if (!entry) continue;
      const isCustom = entry.customIndex >= 0;
      const lv = entry.level;
      const progressKey = isCustom ? "c" + entry.customIndex : entry.levelIndex;
      const enter = menuEnter(i - levelMenuScroll, 40, 220);
      const by = layout.top + (i - levelMenuScroll) * layout.step + (1 - enter) * 16;
      const bh = layout.rowHeight;
      const hov = menuSel === i || isMenuPointerOver(bx, by, bw, bh);
      const best = bestProg[progressKey] || 0;
      const col = best >= 100
          ? "#00ff88"
          : isCustom
            ? "#44ddff"
            : `hsl(${lv.hue}, 70%, 50%)`;
      ctx.save();
      ctx.globalAlpha = enter;
      if (hov) {
        ctx.shadowColor = col;
        ctx.shadowBlur = 18;
      }
      const grd = ctx.createLinearGradient(bx, by, bx, by + bh);
      if (hov) {
        grd.addColorStop(0, col);
        grd.addColorStop(1, colorAlpha(col, 0.7));
      } else {
        grd.addColorStop(0, colorAlpha(col, 0.12));
        grd.addColorStop(1, colorAlpha(col, 0.04));
      }
      ctx.fillStyle = grd;
      ctx.strokeStyle = hov ? col : colorAlpha(col, 0.4);
      ctx.lineWidth = hov ? 2.5 : 1.5;
      rRect(bx, by, bw, bh, 12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = enter;

      // Level name
      ctx.fillStyle = hov ? "#000" : "rgba(255,255,255,0.92)";
      ctx.font = `bold ${Math.min(22, W * 0.03)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(lv.name, W / 2, by + 25, bw - 28);

      const detail = isCustom
        ? "Custom"
        : lv.category === "amateur"
          ? "Amateur · Beginner friendly"
          : ["Easy", "Medium", "Hard", "Expert", "Insane"][entry.levelIndex] || "Hard";
      ctx.font = `${Math.min(14, W * 0.018)}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = hov ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.45)";
      ctx.fillText(`${detail}  \u00B7  Best ${best}%${best >= 100 ? " \u2605" : ""}  \u00B7  Coins ${totalCoins(progressKey)}/3`, W / 2, by + 46);

      const pbW = bw * 0.6, pbH = 3, pbX = W / 2 - pbW / 2, pbY = by + 55;
      ctx.fillStyle = hov ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.06)";
      ctx.fillRect(pbX, pbY, pbW, pbH);
      if (best > 0) {
        ctx.fillStyle = hov ? "rgba(255,255,255,0.9)" : col;
        ctx.fillRect(pbX, pbY, pbW * (best / 100), pbH);
      }
      ctx.globalAlpha = 1;

      menuBtns.push({ x: bx, y: by, w: bw, h: bh, act: 10 + i });
    }

    if (layout.totalCount > layout.visibleCount) {
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.font = '12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("Scroll to see more levels", W / 2, H * 0.11 + 25);
    }

    // Bottom row: Leaderboard + Back
    const backY = layout.backY;
    const bhBack = 42;
    const btnGap = 10;
    const lbBw = Math.min(170, W * 0.26);
    const backBw = Math.min(150, W * 0.24);
    const rowW = lbBw + btnGap + backBw;
    const rowX = W / 2 - rowW / 2;
    const lbX = rowX;
    const backBx = rowX + lbBw + btnGap;
    const bottomBtns = [
      { x: lbX, w: lbBw, act: 97, label: "\u{1F3C6}  Leaderboard", col: "#ffd43b", hov: menuSel === layout.totalCount || isMenuPointerOver(lbX, backY, lbBw, bhBack) },
      { x: backBx, w: backBw, act: 99, label: "\u2190  Back", col: "#ff4444", hov: menuSel === layout.totalCount + 1 || isMenuPointerOver(backBx, backY, backBw, bhBack) },
    ];
    for (const b of bottomBtns) {
      ctx.save();
      if (b.hov) {
        ctx.shadowColor = b.col;
        ctx.shadowBlur = 14;
      }
      const grdBack = ctx.createLinearGradient(b.x, backY, b.x, backY + bhBack);
      if (b.hov) {
        grdBack.addColorStop(0, b.col);
        grdBack.addColorStop(1, colorAlpha(b.col, 0.75));
      } else {
        grdBack.addColorStop(0, colorAlpha(b.col, 0.12));
        grdBack.addColorStop(1, colorAlpha(b.col, 0.05));
      }
      ctx.fillStyle = grdBack;
      ctx.strokeStyle = b.hov ? b.col : colorAlpha(b.col, 0.45);
      ctx.lineWidth = b.hov ? 2.5 : 1.5;
      rRect(b.x, backY, b.w, bhBack, 12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = b.hov ? "#000" : "rgba(255,255,255,0.92)";
      ctx.font = `bold ${Math.min(18, W * 0.024)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(b.label, b.x + b.w / 2, backY + 28);
      menuBtns.push({ x: b.x, y: backY, w: b.w, h: bhBack, act: b.act });
    }
  } else if (menuScreen === "community") {
    ctx.save();
    ctx.shadowColor = "#5865F2";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${Math.min(42, W * 0.055, landscapePhone() || viewportHeight < 400 ? H * 0.08 : 42)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.letterSpacing = "6px";
    ctx.fillText("Community", W / 2, H * 0.08);
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = `${Math.min(15, W * 0.02)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("Join the Neon Dash Discord server", W / 2, H * 0.08 + 30, W * 0.8);

    const backBw = Math.min(200, W * 0.28);
    const backBx = W / 2 - backBw / 2;
    const backY = H - 70;
    const bhBack = 42;
    const hov = menuSel === 0 || isMenuPointerOver(backBx, backY, backBw, bhBack);
    ctx.save();
    if (hov) {
      ctx.shadowColor = "#ff4444";
      ctx.shadowBlur = 14;
    }
    const grdBack = ctx.createLinearGradient(backBx, backY, backBx, backY + bhBack);
    if (hov) {
      grdBack.addColorStop(0, "#ff4444");
      grdBack.addColorStop(1, colorAlpha("#ff4444", 0.75));
    } else {
      grdBack.addColorStop(0, colorAlpha("#ff4444", 0.12));
      grdBack.addColorStop(1, colorAlpha("#ff4444", 0.05));
    }
    ctx.fillStyle = grdBack;
    ctx.strokeStyle = hov ? "#ff4444" : colorAlpha("#ff4444", 0.45);
    ctx.lineWidth = hov ? 2.5 : 1.5;
    rRect(backBx, backY, backBw, bhBack, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = hov ? "#000" : "rgba(255,255,255,0.92)";
    ctx.font = `bold ${Math.min(18, W * 0.024)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("\u2190  Back", W / 2, backY + 28);
    menuBtns.push({ x: backBx, y: backY, w: backBw, h: bhBack, act: 99 });
  } else if (menuScreen === "leaderboard") {
    drawLeaderboardMenu();
  } else if (menuScreen === "settings") {
    drawSettingsMenu();
  } else {
    drawAccountMenu();
  }
  ctx.restore();
}

function syncDiscordWidget() {
  const el = document.getElementById("discord-widget");
  if (!el) return;
  const show = gameState === "menu" && menuScreen === "community";
  if (el.hidden === show) el.hidden = !show;
}

function drawSettingsMenu() {
  const compact = viewportHeight < 400 || landscapePhone();
  const rowHeight = compact ? (coarsePointer ? 40 : 34) : 48;
  const actionHeight = compact
    ? Math.min(coarsePointer ? 40 : 34, Math.max(26, H * 0.085))
    : Math.min(42, Math.max(28, H * 0.085));
  const bw = Math.min(420, W * 0.78);
  const bx = W / 2 - bw / 2;

  // Compact mode stacks sections sequentially so short landscape screens never overlap
  let titleY, previewY, previewR, yUser, yApp, colorLabelY, swatchSize, swatchY, controlY, actionY, backY;
  if (compact) {
    titleY = H * 0.065;
    previewY = H * 0.115;
    previewR = 12;
    yUser = H * 0.165;
    yApp = yUser + rowHeight + 6;
    colorLabelY = yApp + rowHeight + 15;
    swatchSize = Math.min(
      44,
      H * 0.09,
      (W - 40 - 9 * (PLAYER_COLORS.length - 1)) / PLAYER_COLORS.length
    );
    swatchY = colorLabelY + 8;
    controlY = swatchY + swatchSize + 22;
    actionY = controlY + actionHeight + 6;
    backY = actionY + actionHeight + 6;
  } else {
    titleY = H * 0.11;
    previewY = H * 0.17;
    previewR = 17;
    yUser = H * 0.23;
    yApp = H * 0.36;
    colorLabelY = H * 0.48;
    swatchSize = Math.min(
      48,
      H * 0.1,
      (W - 40 - 9 * (PLAYER_COLORS.length - 1)) / PLAYER_COLORS.length
    );
    swatchY = H * 0.52;
    controlY = H * 0.68;
    actionY = Math.max(H * 0.77, controlY + actionHeight + 4);
    backY = Math.max(H * 0.89, actionY + actionHeight + 8);
  }

  ctx.save();
  ctx.shadowColor = "#aa88ff";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#fff";
  ctx.font = `bold ${Math.min(42, W * 0.055, compact ? H * 0.075 : 42)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.letterSpacing = "6px";
  ctx.fillText("Player Settings", W / 2, titleY);
  ctx.restore();

  ctx.save();
  ctx.translate(W / 2, previewY);
  ctx.fillStyle = playerFillStyle(ctx, -previewR, -previewR, previewR, previewR);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.shadowColor = playerColor;
  ctx.shadowBlur = 14;
  if (playerSkin === "circle") {
    ctx.beginPath();
    ctx.arc(0, 0, previewR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (playerSkin === "diamond") {
    ctx.beginPath();
    ctx.moveTo(0, -previewR - 3);
    ctx.lineTo(previewR + 3, 0);
    ctx.lineTo(0, previewR + 3);
    ctx.lineTo(-previewR - 3, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillRect(-previewR, -previewR, previewR * 2, previewR * 2);
    ctx.strokeRect(-previewR, -previewR, previewR * 2, previewR * 2);
  }
  ctx.restore();

  const buttons = [
    { id: 0, label: "Username: " + playerName, y: yUser },
    {
      id: 1,
      label: "Appearance: " + PLAYER_SKINS.find((skin) => skin.id === playerSkin).label,
      y: yApp,
    },
  ];
  buttons.forEach((button) => {
    const hov = menuSel === button.id || isMenuPointerOver(bx, button.y, bw, rowHeight);
    ctx.fillStyle = hov ? "rgba(170,136,255,0.22)" : "rgba(255,255,255,0.04)";
    ctx.strokeStyle = hov ? "#aa88ff" : "rgba(255,255,255,0.22)";
    ctx.lineWidth = hov ? 2 : 1;
    rRect(bx, button.y, bw, rowHeight, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${compact ? 13 : 16}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(button.label, W / 2, button.y + rowHeight * 0.64, bw - 24);
    menuBtns.push({ x: bx, y: button.y, w: bw, h: rowHeight, act: button.id });
  });

  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.font = `${compact ? 11 : 14}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("Choose a color  \u00B7  " + playerColor, W / 2, colorLabelY);

  const gap = 9;
  const rowWidth = PLAYER_COLORS.length * swatchSize + (PLAYER_COLORS.length - 1) * gap;
  const startX = (W - rowWidth) / 2;
  PLAYER_COLORS.forEach((color, i) => {
    const x = startX + i * (swatchSize + gap);
    const selected = playerColor === color.value;
    const hov = menuSel === i + 2 || isMenuPointerOver(x, swatchY, swatchSize, swatchSize);
    ctx.fillStyle = color.value;
    ctx.strokeStyle = selected || hov ? "#fff" : "rgba(255,255,255,0.35)";
    ctx.lineWidth = selected || hov ? 3 : 1;
    rRect(x, swatchY, swatchSize, swatchSize, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = '10px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(color.label, x + swatchSize / 2, swatchY + swatchSize + 14);
    menuBtns.push({ x, y: swatchY, w: swatchSize, h: swatchSize, act: i + 2 });
  });

  const controlGap = 6;
  const controlWidth = (bw - controlGap * 3) / 4;
  const controls = [
    { id: 8, label: "Ghost: " + (ghostReplayVisible ? "ON" : "OFF"), color: "#44ddff" },
    { id: 9, label: "Music: " + Math.round(musicVolume * 100) + "%", color: "#aa88ff" },
    { id: 10, label: "SFX: " + Math.round(sfxVolume * 100) + "%", color: "#ffd43b" },
    { id: 18, label: "Haptics: " + (hapticsEnabled ? "ON" : "OFF"), color: "#ff66aa" },
  ];
  controls.forEach((control, index) => {
    const x = bx + index * (controlWidth + controlGap);
    const selected =
      menuSel === control.id ||
      isMenuPointerOver(x, controlY, controlWidth, actionHeight);
    ctx.fillStyle = selected ? colorAlpha(control.color, 0.24) : "rgba(255,255,255,0.04)";
    ctx.strokeStyle = control.color;
    ctx.lineWidth = selected ? 2 : 1;
    rRect(x, controlY, controlWidth, actionHeight, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${compact || viewportWidth < 420 ? 10 : 12}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(
      control.label,
      x + controlWidth / 2,
      controlY + actionHeight * 0.64,
      controlWidth - 6
    );
    menuBtns.push({ x, y: controlY, w: controlWidth, h: actionHeight, act: control.id });
  });

  const showInstall = !(window.chrome && window.chrome.webview);
  const actionRow = [{ label: "Custom color", act: 11, col: "#aa88ff" }];
  if (showInstall) {
    actionRow.push({
      label: isPwaInstalled() ? "Installed" : "Install app",
      act: 17,
      col: "#00ff88",
    });
  }
  actionRow.push({ label: "Account", act: 12, col: "#ffd43b" });
  const slotGap = 6;
  const slotW = Math.floor((bw - slotGap * (actionRow.length - 1)) / actionRow.length);
  actionRow.forEach((b, i) => {
    const x = bx + i * (slotW + slotGap);
    const hov = menuSel === b.act || isMenuPointerOver(x, actionY, slotW, actionHeight);
    ctx.fillStyle = hov ? colorAlpha(b.col, 0.24) : "rgba(255,255,255,0.04)";
    ctx.strokeStyle = b.col;
    ctx.lineWidth = hov ? 2 : 1;
    rRect(x, actionY, slotW, actionHeight, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${compact ? 11 : 13}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(b.label, x + slotW / 2, actionY + actionHeight * 0.65, slotW - 8);
    menuBtns.push({ x, y: actionY, w: slotW, h: actionHeight, act: b.act });
  });

  const backW = Math.min(110, bw * 0.26);
  const linkW = Math.floor((bw - backW - 18) / 3);
  const linkRow = [
    { label: "\u2190  Back", act: 13, col: "#aa88ff" },
    { label: "Updates", act: 14, col: "#ffd43b" },
    { label: "Privacy", act: 15, col: "#66ddff" },
    { label: "Terms", act: 16, col: "#cc88ff" },
  ];
  let lx = bx;
  linkRow.forEach((b, i) => {
    const lw = i === 0 ? backW : linkW;
    const hov = menuSel === b.act || isMenuPointerOver(lx, backY, lw, actionHeight);
    ctx.fillStyle = hov ? colorAlpha(b.col, 0.24) : "rgba(255,255,255,0.04)";
    ctx.strokeStyle = b.col;
    ctx.lineWidth = hov ? 2 : 1;
    rRect(lx, backY, lw, actionHeight, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hov ? "#fff" : "rgba(255,255,255,0.85)";
    ctx.font = `bold ${compact ? 10 : 12}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(b.label, lx + lw / 2, backY + actionHeight * 0.65, lw - 8);
    menuBtns.push({ x: lx, y: backY, w: lw, h: actionHeight, act: b.act });
    lx += lw + 6;
  });

  if (settingsMessageT > 0) {
    settingsMessageT--;
    if (viewportHeight >= 560) {
      ctx.fillStyle = settingsMessage.includes("couldn't") ? "#ff8c8c" : "#78ffb4";
      ctx.font = '13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(settingsMessage, W / 2, H * 0.87);
    }
  }
  ctx.restore();
}

function drawAccountMenu() {
  if (pushSupported() && pushSubscriptionState === "unknown") refreshPushState();
  const compact = viewportHeight < 400 || landscapePhone();
  const rowHeight = Math.min(compact ? 40 : 44, Math.max(26, H * 0.1));
  const gap = rowHeight + (compact ? 3 : 8);
  const bw = Math.min(420, W * 0.78);
  const bx = W / 2 - bw / 2;
  const actions = accountMenuActions();
  const top = compact
    ? Math.min(H * 0.24, H - actions.length * gap - 8)
    : Math.min(H * 0.32, H - actions.length * gap - 12);

  ctx.save();
  ctx.shadowColor = "#ffd43b";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#fff";
  ctx.font = `bold ${Math.min(42, W * 0.055, compact ? H * 0.075 : 42)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.letterSpacing = "6px";
  ctx.fillText("Account", W / 2, compact ? H * 0.065 : H * 0.1);
  ctx.restore();

  const identityEmail = authUser && (authUser.email || (authUser.user_metadata && authUser.user_metadata.full_name));
  const identity = authUser ? `Signed in: ${identityEmail || "account"}` : "Not signed in";
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = `${compact ? 12 : 14}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(identity, W / 2, compact ? H * 0.14 : H * 0.19, W * 0.9);
  ctx.fillStyle = "rgba(255,255,255,0.58)";
  ctx.font = `${compact ? 11 : 13}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(accountMessage, W / 2, compact ? H * 0.175 : H * 0.245, W * 0.92);

  actions.forEach((action, index) => {
    const y = top + index * gap;
    const selected = menuSel === index || isMenuPointerOver(bx, y, bw, rowHeight);
    ctx.fillStyle = selected ? colorAlpha(action.color, 0.24) : "rgba(255,255,255,0.04)";
    ctx.strokeStyle = action.color;
    ctx.lineWidth = selected ? 2 : 1;
    rRect(bx, y, bw, rowHeight, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${compact ? 13 : 16}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(action.label, W / 2, y + rowHeight * 0.65, bw - 24);
    menuBtns.push({ x: bx, y, w: bw, h: rowHeight, act: index });
  });
}

function accountMenuActions() {
  const actions = [];
  if (!authUser) {
    actions.push(
      { id: "email-signup", label: "Email sign up", color: "#44ddff" },
      { id: "email-signin", label: "Email sign in", color: "#44ddff" }
    );
    if (isDiscordActivityContext()) {
      actions.push({ id: "uuid-signin", label: "Sign in with UUID", color: "#44ddff" });
    } else {
      actions.push({ id: "passkey-signin", label: "Sign in with passkey", color: "#aa88ff" });
      actions.push(
        { id: "google-signin", label: "Continue with Google", color: "#4285F4" },
        { id: "discord-signin", label: "Continue with Discord", color: "#5865F2" }
      );
    }
  }
  if (authUser) {
    actions.push({ id: "copy-uuid", label: "Copy account UUID", color: "#44ddff" });
    if (pushSupported()) {
      const state = pushSubscriptionState === "unknown" ? "off" : pushSubscriptionState;
      const label =
        state === "on"
          ? "Notifications: ON"
          : state === "denied"
            ? "Notifications: BLOCKED"
            : "Notifications: OFF";
      actions.push({ id: "notifications", label, color: "#9be8a0" });
    }
    if (!isDiscordActivityContext()) {
      actions.push({ id: "delete-account", label: "Delete account", color: "#ff6b6b" });
    }
  }
  if (discordState === "ready") {
    actions.push({ id: "discord-invite", label: "Discord invite", color: "#5865F2" });
  }
  actions.push(
    { id: "signout", label: "Sign out", color: "#ff6b6b" },
    { id: "back", label: "\u2190  Back", color: "#aa88ff" }
  );
  return actions;
}

function runAccountMenuAction(actionId) {
  if (actionId === "email-signup") openEmailAuth("signup");
  else if (actionId === "email-signin") openEmailAuth("signin");
  else if (actionId === "uuid-signin" && isDiscordActivityContext()) openEmailAuth("uuid");
  else if (actionId === "passkey-signin" && !isDiscordActivityContext()) openPasskeyAuth();
  else if (actionId === "copy-uuid") copyAccountUuid();
  else if (actionId === "notifications") togglePushNotifications();
  else if (actionId === "delete-account" && authUser) deleteAccount();
  else if (actionId === "google-signin" && !isDiscordActivityContext()) signInWithGoogle();
  else if (actionId === "discord-signin" && !isDiscordActivityContext()) signInWithDiscord();
  else if (actionId === "discord-invite" && discordState === "ready") discordInvite();
  else if (actionId === "signout") signOutFromAccount();
  else if (actionId === "back") {
    menuScreen = "settings";
    menuSel = 12;
  }
}

function drawLeaderboardMenu() {
  const compact = viewportHeight < 400 || landscapePhone();
  const n = levels.length + 1; // level tabs + "All Levels"

  ctx.save();
  ctx.shadowColor = "#ffd43b";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#fff";
  ctx.font = `bold ${Math.min(42, W * 0.055, compact ? H * 0.075 : 42)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.letterSpacing = "6px";
  ctx.fillText("Leaderboard", W / 2, compact ? H * 0.065 : H * 0.1);
  ctx.restore();

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = `${compact ? 11 : 13}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(
    "Verified normal runs only · Practice and editor runs do not count",
    W / 2,
    compact ? H * 0.105 : H * 0.145,
    W * 0.9
  );

  // Level tabs
  const tabH = compact ? 30 : 38;
  const tabY = compact ? H * 0.14 : H * 0.19;
  const tabGap = 6;
  const tabAreaW = Math.min(560, W * 0.84);
  const tabColumns = compact || W < 500 ? Math.min(4, n) : n;
  const tabRows = Math.ceil(n / tabColumns);
  const tabW = Math.floor((tabAreaW - tabGap * (tabColumns - 1)) / tabColumns);
  const tabX0 = W / 2 - (tabColumns * tabW + (tabColumns - 1) * tabGap) / 2;
  for (let i = 0; i < n; i++) {
    const column = i % tabColumns;
    const row = Math.floor(i / tabColumns);
    const x = tabX0 + column * (tabW + tabGap);
    const y = tabY + row * (tabH + tabGap);
    const sel = lbLevelIdx === i;
    const hov = menuSel === i || isMenuPointerOver(x, y, tabW, tabH);
    ctx.fillStyle = sel ? colorAlpha("#ffd43b", 0.22) : "rgba(255,255,255,0.04)";
    ctx.strokeStyle = sel || hov ? "#ffd43b" : "rgba(255,255,255,0.2)";
    ctx.lineWidth = sel || hov ? 2 : 1;
    rRect(x, y, tabW, tabH, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = sel ? "#ffd43b" : "rgba(255,255,255,0.85)";
    ctx.font = `bold ${compact ? 11 : 14}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    const label = i < levels.length ? levels[i].name : "All Levels";
    ctx.fillText(label, x + tabW / 2, y + tabH * 0.66, tabW - 12);
    menuBtns.push({ x, y, w: tabW, h: tabH, act: 90 + i });
  }

  // Rows
  const rowH = compact ? 28 : 36;
  const top = tabY + tabRows * tabH + (tabRows - 1) * tabGap + (compact ? 8 : 14);
  const backY = H - (compact ? 56 : 66);
  const bw = Math.min(560, W * 0.86);
  const bx = W / 2 - bw / 2;
  const visible = Math.max(1, Math.floor((backY - 10 - top) / rowH));

  ctx.font = `${compact ? 9 : 11}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.textAlign = "left";
  ctx.fillText("#", bx + 8, top - 4);
  ctx.textAlign = "center";
  ctx.fillText("Player", W / 2 - bw * 0.18, top - 4);
  ctx.textAlign = "right";
  ctx.fillText("Best", bx + bw * 0.78, top - 4);
  ctx.fillText("◆", bx + bw - 8, top - 4);

  if (lbLoading && !lbRows) {
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = `${compact ? 13 : 16}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText("Loading…", W / 2, top + visible * rowH * 0.4);
  } else if (!lbRows) {
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = `${compact ? 12 : 15}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(
      lbError === "unavailable"
        ? "Leaderboard unavailable right now"
        : "Couldn't load leaderboard" + (lbError ? `: ${lbError}` : ""),
      W / 2,
      top + visible * rowH * 0.4,
      W * 0.86
    );
  } else if (lbRows.length === 0) {
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = `${compact ? 12 : 15}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText("No scores yet — be the first!", W / 2, top + visible * rowH * 0.4, W * 0.86);
  } else {
    const medalCols = ["#ffd43b", "#c8c8d0", "#cd7f32"];
    lbRows.slice(0, visible).forEach((r, i) => {
      const y = top + i * rowH;
      const own = authUser && r.user_id === authUser.id;
      ctx.fillStyle = own ? colorAlpha("#44ddff", 0.16) : i % 2 ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.06)";
      rRect(bx, y, bw, rowH - 4, 8);
      ctx.fill();
      if (own) {
        ctx.strokeStyle = "#44ddff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.font = `bold ${compact ? 12 : 15}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "left";
      ctx.fillStyle = i < 3 ? medalCols[i] : "rgba(255,255,255,0.75)";
      ctx.fillText(String(i + 1), bx + 10, y + rowH * 0.68);
      ctx.fillStyle = own ? "#44ddff" : "rgba(255,255,255,0.92)";
      ctx.textAlign = "center";
      ctx.fillText(
        (r.display_name || "Player") +
          (own ? "  (you)" : ""),
        W / 2 - bw * 0.18,
        y + rowH * 0.68,
        bw * 0.5
      );
      ctx.textAlign = "right";
      ctx.fillStyle = "#00ff88";
      ctx.fillText(r.best_percent + "%", bx + bw * 0.78, y + rowH * 0.68);
      ctx.fillStyle = "#ffd43b";
      ctx.fillText("◆" + (r.coins || 0), bx + bw - 10, y + rowH * 0.68);
    });
    if (lbRows.length > visible) {
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,255,255,0.4)";
      ctx.font = `${compact ? 10 : 12}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillText(`… and ${lbRows.length - visible} more (top 20 stored)`, W / 2, backY - 8);
    }
  }

  // Signed-in player's own rank on this board
  if (lbOwn && authUser) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#44ddff";
    ctx.font = `bold ${compact ? 11 : 13}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(
      `Your verified rank: #${lbOwn.rank}  ·  ${lbOwn.best_percent}%  ·  ◆${lbOwn.coins}`,
      W / 2,
      backY - (compact ? 24 : 30),
      W * 0.9
    );
  }

  // Back button
  const backBw = Math.min(200, W * 0.3);
  const backBx = W / 2 - backBw / 2;
  const bhBack = compact ? 38 : 44;
  const by = backY + (compact ? 8 : 10);
  const hov = menuSel === n || isMenuPointerOver(backBx, by, backBw, bhBack);
  ctx.save();
  if (hov) {
    ctx.shadowColor = "#ff4444";
    ctx.shadowBlur = 14;
  }
  const grd = ctx.createLinearGradient(backBx, by, backBx, by + bhBack);
  if (hov) {
    grd.addColorStop(0, "#ff4444");
    grd.addColorStop(1, colorAlpha("#ff4444", 0.75));
  } else {
    grd.addColorStop(0, colorAlpha("#ff4444", 0.12));
    grd.addColorStop(1, colorAlpha("#ff4444", 0.05));
  }
  ctx.fillStyle = grd;
  ctx.strokeStyle = hov ? "#ff4444" : colorAlpha("#ff4444", 0.45);
  ctx.lineWidth = hov ? 2.5 : 1.5;
  rRect(backBx, by, backBw, bhBack, 12);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = hov ? "#000" : "rgba(255,255,255,0.92)";
  ctx.font = `bold ${Math.min(compact ? 15 : 18, W * 0.024)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("←  Back to levels", W / 2, by + bhBack * 0.66);
  menuBtns.push({ x: backBx, y: by, w: backBw, h: bhBack, act: 99 });
}

function menuAction() {
  if (menuScreen === "main") {
    if (menuSel === 0) {
      menuScreen = "levels";
      menuSel = 0;
      levelMenuScroll = 0;
    } else if (menuSel === 1) openEditor();
    else if (menuSel === 2) practiceMode = !practiceMode;
    else if (menuSel === 3) muted = !muted;
    else if (menuSel === 4) {
      menuScreen = "community";
      menuSel = 0;
    } else if (menuSel === 5) {
      menuScreen = "account";
      menuSel = 0;
    } else if (menuSel === 6 && window.NDCommunity) {
      window.NDCommunity.open("profile");
    } else if (menuSel === 7) openRaceLobby();
  } else if (menuScreen === "settings") {
    if (menuSel === 0) changePlayerName();
    else if (menuSel === 1) {
      const current = PLAYER_SKINS.findIndex((skin) => skin.id === playerSkin);
      playerSkin = PLAYER_SKINS[(current + 1) % PLAYER_SKINS.length].id;
      showSettingsMessage("Appearance updated", savePlayerProfile());
    } else if (menuSel >= 2 && menuSel < 2 + PLAYER_COLORS.length) {
      changePlayerColor(PLAYER_COLORS[menuSel - 2].value);
    } else if (menuSel === 8) {
      ghostReplayVisible = !ghostReplayVisible;
      showSettingsMessage(
        "Ghost replay " + (ghostReplayVisible ? "shown" : "hidden"),
        saveGameSettings()
      );
    } else if (menuSel === 9) {
      const current = AUDIO_VOLUME_STEPS.indexOf(musicVolume);
      musicVolume = AUDIO_VOLUME_STEPS[(current + 1) % AUDIO_VOLUME_STEPS.length];
      showSettingsMessage(
        "Music volume: " + Math.round(musicVolume * 100) + "%",
        saveGameSettings()
      );
    } else if (menuSel === 10) {
      const current = AUDIO_VOLUME_STEPS.indexOf(sfxVolume);
      sfxVolume = AUDIO_VOLUME_STEPS[(current + 1) % AUDIO_VOLUME_STEPS.length];
      showSettingsMessage(
        "SFX volume: " + Math.round(sfxVolume * 100) + "%",
        saveGameSettings()
      );
    } else if (menuSel === 18) {
      hapticsEnabled = !hapticsEnabled;
      if (hapticsEnabled) haptic(20);
      showSettingsMessage(
        "Haptics " + (hapticsEnabled ? "on" : "off"),
        saveGameSettings()
      );
    } else if (menuSel === 11) {
      const color = window.prompt("Enter a hex color (#RRGGBB):", playerColor);
      if (color !== null) {
        const trimmedColor = color.trim();
        if (/^#[0-9a-f]{6}$/i.test(trimmedColor)) {
          changePlayerColor(trimmedColor.toUpperCase());
        } else {
          showSettingsMessage("Use a hex color like #12ABEF", true);
        }
      }
    } else if (menuSel === 12) {
      menuScreen = "account";
      menuSel = 0;
    } else if (menuSel === 13) {
      menuScreen = "main";
      menuSel = 0;
    } else if (menuSel === 14) window.location.href = "updates.html";
    else if (menuSel === 15) window.location.href = "privacy.html";
    else if (menuSel === 16) window.location.href = "terms.html";
    else if (menuSel === 17) installPwa();
  } else if (menuScreen === "account") {
    const action = accountMenuActions()[menuSel];
    if (action) runAccountMenuAction(action.id);
  } else if (menuScreen === "community") {
    menuScreen = "main";
    menuSel = 0;
  } else if (menuScreen === "leaderboard") {
    const n = levels.length + 1;
    if (menuSel < n) {
      lbLevelIdx = menuSel;
      loadLeaderboard(lbLevelIdx);
    } else {
      menuScreen = "levels";
      menuSel = 0;
      levelMenuScroll = 0;
    }
  } else {
    const count = levelMenuLayout().totalCount;
    if (menuSel < count) selectMenuLevel(menuSel);
    else if (menuSel === count) openLeaderboard();
    else {
      menuScreen = "main";
      menuSel = 0;
      levelMenuScroll = 0;
    }
  }
}

function menuClickAt(mx, my) {
  for (const b of menuBtns) {
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      if (menuScreen === "main" && b.act < 8) {
        menuSel = b.act;
        menuAction();
      } else if (menuScreen === "settings" || menuScreen === "account") {
        menuSel = b.act;
        menuAction();
      } else if (menuScreen === "leaderboard") {
        if (b.act >= 90 && b.act <= 90 + levels.length) {
          lbLevelIdx = b.act - 90;
          loadLeaderboard(lbLevelIdx);
        } else if (b.act === 99) {
          menuScreen = "levels";
          menuSel = 0;
          levelMenuScroll = 0;
        } else if (b.act === 98) {
          menuScreen = "settings";
          menuSel = 0;
          settingsMessage = "";
        }
      } else if (menuScreen === "levels" && b.act === 97) {
        openLeaderboard();
      } else if (menuScreen === "levels" && [94, 95, 96].includes(b.act)) {
        setLevelCategory(b.act === 95 ? "amateur" : b.act === 94 ? "mid" : "hard");
      } else if (b.act === 98) {
        menuScreen = "settings";
        menuSel = 0;
        settingsMessage = "";
      } else if (b.act >= 10 && b.act < 10 + levelMenuLayout().totalCount)
        selectMenuLevel(b.act - 10);
      else if (b.act === 99) {
        menuScreen = "main";
        menuSel = 0;
        levelMenuScroll = 0;
      }
      return;
    }
  }
}

// -------------------- Text State + Time Stepping --------------------
function renderGameToText() {
  const viewMin = cameraX - 200;
  const viewMax = cameraX + W + 200;
  const obs =
    levelData && levelData.obs
      ? levelData.obs
          .filter((o) => o.type !== "deco" && o.x <= viewMax && (o.x + (o.w || o.r || 40)) >= viewMin)
          .map((o) => {
            if (o.type === "mover") {
              const my = o.y + Math.sin(now() * o.ms) * o.my;
              return { type: o.type, x: Math.round(o.x), y: Math.round(my), w: o.w, h: o.h };
            }
            if (o.type === "spike")
              return { type: o.type, x: Math.round(o.x), y: Math.round(o.surfY || groundY), w: SPIKE_W, h: SPIKE_H };
            if (o.type === "spikeD")
              return { type: o.type, x: Math.round(o.x), y: Math.round(o.surfY || CEIL_Y), w: SPIKE_W, h: SPIKE_H };
            if (o.type === "gap") return { type: o.type, x: Math.round(o.x), w: o.w };
            if (o.type === "speedP") return { type: o.type, x: Math.round(o.x), speed: o.spd };
            if (o.type === "shipP" || o.type === "cubeP")
              return { type: o.type, x: Math.round(o.x) };
            if (o.type === "pad") return { type: o.type, x: Math.round(o.x) };
            if (o.type === "orb") return { type: o.type, x: Math.round(o.x), y: Math.round(o.y) };
            if (o.type === "finish") return { type: o.type, x: Math.round(o.x) };
            return {
              type: o.type,
              x: Math.round(o.x),
              y: Math.round(o.y || 0),
              w: o.w,
              h: o.h,
            };
          })
      : [];

  const payload = {
    coordinate_system: { origin: "top-left", x: "right", y: "down" },
    state: gameState,
    menu: gameState === "menu" ? menuScreen : null,
    level: levelData ? levelData.name : null,
    progress: levelData ? getProgress() : 0,
    attempt: attemptNum,
    deaths: deathNum,
    practice: practiceMode,
    player: {
      x: Math.round(P.x),
      y: Math.round(P.y),
      vy: Math.round(P.vy * 100) / 100,
      mode: P.isShip ? "ship" : "cube",
      grounded: P.grounded,
      speed: Math.round(P.speed * 100) / 100,
      size: Math.round(playerSize() * 100) / 100,
      gravityScale: P.gravityScale,
      extraJumps: P.extraJumps,
      sizeFrames: P.sizeFrames,
      gravityFrames: P.gravityFrames,
      slowTimeFrames: P.slowTimeFrames,
      momentumFrames: P.momentumFrames,
    },
    obstacles: obs,
  };
  return JSON.stringify(payload);
}
window.render_game_to_text = renderGameToText;

let simInitialized = false;
window.advanceTime = (ms) => {
  if (!simInitialized) {
    simTime = performance.now();
    simInitialized = true;
  }
  useSimTime = true;
  const steps = Math.max(1, Math.round(ms / FRAME_MS));
  for (let i = 0; i < steps; i++) {
    simTime += FRAME_MS;
    simulateFrame();
    frame();
  }
  useSimTime = false;
};

// -------------------- Level editor --------------------
const ED_TOOLS = [
  { id: "spike", label: "Spike", col: "#66ccff" },
  { id: "spikeD", label: "Ceil", col: "#88aaff" },
  { id: "block", label: "Block", col: "#9aa4ff" },
  { id: "saw", label: "Saw", col: "#ff4466" },
  { id: "pad", label: "Pad", col: "#ffdd44" },
  { id: "orb", label: "Orb", col: "#cc66ff" },
  { id: "coin", label: "Coin", col: "#ffd84a" },
  { id: "gap", label: "Gap", col: "#ffffff" },
  { id: "fast", label: "Fast", col: "#ff8800" },
  { id: "shipP", label: "Ship", col: "#00ffcc" },
  { id: "cubeP", label: "Cube", col: "#ffcc44" },
  { id: "sizeSmallP", label: "Small", col: "#44ddff" },
  { id: "sizeBigP", label: "Big", col: "#ff66dd" },
  { id: "bounceP", label: "Bounce", col: "#ffbb44" },
  { id: "lowGravP", label: "Low G", col: "#66ffbb" },
  { id: "highGravP", label: "High G", col: "#ff6655" },
  { id: "doubleJumpP", label: "Double", col: "#cc88ff" },
  { id: "slowTimeP", label: "Slow", col: "#66aaff" },
  { id: "momentumP", label: "Momentum", col: "#ff9966" },
  { id: "finish", label: "End", col: "#ffffff" },
  { id: "pan", label: "Pan", col: "#7df9ff" },
  { id: "erase", label: "Erase", col: "#ff4455" },
];

let edObjs = [];
let edName = "Untitled";
let edSlot = null;
let edTool = "spike";
let editorLevels = [];
let edUndoStack = [];
let edPainting = false;
let edPaintErase = false;
let edPanDrag = null;
let edMsg = "";
let edMsgT = 0;
let edCam = 0;
const editorMouse = { x: 0, y: 0 };

try {
  editorLevels = JSON.parse(localStorage.getItem("gd_editor") || "[]");
  const draft = JSON.parse(localStorage.getItem("gd_editor_draft") || "null");
  if (draft && Array.isArray(draft.objs)) {
    edObjs = draft.objs;
    edName = draft.name || "Untitled";
    edSlot = draft.slot == null ? null : draft.slot;
  }
} catch (e) {}

function persistEditorStore() {
  try {
    localStorage.setItem("gd_editor", JSON.stringify(editorLevels));
    localStorage.setItem(
      "gd_editor_draft",
      JSON.stringify({ name: edName, objs: edObjs, slot: edSlot })
    );
    return true;
  } catch (e) {}
  return false;
}

function edGroundTool(id) {
  return (
    id === "pad" ||
    id === "gap" ||
    id === "fast" ||
    id === "shipP" ||
    id === "cubeP" ||
    id === "sizeSmallP" ||
    id === "sizeBigP" ||
    id === "bounceP" ||
    id === "lowGravP" ||
    id === "highGravP" ||
    id === "doubleJumpP" ||
    id === "slowTimeP" ||
    id === "momentumP" ||
    id === "finish" ||
    id === "spikeD"
  );
}

function compileEditor(objs, name) {
  const o = [];
  let maxX = 700;
  let coinId = 0;
  for (const e of objs || []) {
    const x = e.gx * ED_GRID;
    maxX = Math.max(maxX, x + ED_GRID * 4);
    if (e.type === "spike") {
      const s = { type: "spike", x };
      if (e.gy > 0) s.surfY = groundY - e.gy * ED_GRID;
      o.push(s);
    } else if (e.type === "spikeD") {
      o.push({ type: "spikeD", x, surfY: CEIL_Y });
    } else if (e.type === "block") {
      o.push({
        type: "block",
        x,
        y: groundY - (e.gy + 1) * ED_GRID,
        w: ED_GRID,
        h: ED_GRID,
      });
    } else if (e.type === "saw") {
      o.push({
        type: "saw",
        x: x + ED_GRID / 2,
        y: groundY - (e.gy + 0.5) * ED_GRID,
        r: 15,
      });
    } else if (e.type === "pad") o.push({ type: "pad", x });
    else if (e.type === "orb") {
      o.push({
        type: "orb",
        x: x + ED_GRID / 2,
        y: groundY - (Math.max(1, e.gy) + 0.5) * ED_GRID,
      });
    } else if (e.type === "coin") {
      o.push({
        type: "coin",
        id: coinId++,
        x: x + ED_GRID / 2,
        y: groundY - (Math.max(1, e.gy) + 0.5) * ED_GRID,
      });
    } else if (e.type === "gap") o.push({ type: "gap", x, w: ED_GRID * 4 });
    else if (e.type === "fast") o.push({ type: "speedP", x, spd: "fast" });
    else if (e.type === "shipP") o.push({ type: "shipP", x });
    else if (e.type === "cubeP") o.push({ type: "cubeP", x });
    else if (
      e.type === "sizeSmallP" ||
      e.type === "sizeBigP" ||
      e.type === "bounceP" ||
      e.type === "lowGravP" ||
      e.type === "highGravP" ||
      e.type === "doubleJumpP" ||
      e.type === "slowTimeP" ||
      e.type === "momentumP"
    ) {
      o.push({ type: e.type, x });
    } else if (e.type === "finish") o.push({ type: "finish", x });
  }
  return {
    name: name || "Untitled",
    hue: 165,
    obs: o,
    len: maxX + 500,
    coins: Math.min(3, coinId),
    custom: true,
  };
}

function editorCell(mx, my) {
  const gx = Math.floor((mx + cameraX) / ED_GRID);
  let gy = Math.floor((groundY - my) / ED_GRID);
  if (gy < 0) gy = 0;
  const maxGy = Math.max(1, Math.floor((groundY - CEIL_Y) / ED_GRID) - 1);
  if (gy > maxGy) gy = maxGy;
  return { gx: Math.max(0, gx), gy };
}

function edSame(a, b) {
  if (a.type !== b.type || a.gx !== b.gx) return false;
  if (edGroundTool(a.type)) return true;
  return (a.gy || 0) === (b.gy || 0);
}

function edStrokeStart() {
  edUndoStack.push(JSON.stringify(edObjs));
  if (edUndoStack.length > 60) edUndoStack.shift();
}

function edUndo() {
  const prev = edUndoStack.pop();
  if (!prev) return;
  edObjs = JSON.parse(prev);
  persistEditorStore();
  edMsg = "Undo";
  edMsgT = 50;
}

function editorApply(mx, my, erase) {
  if (edTool === "pan") return;
  if (my > H - editorBarH() || my < editorTopH()) return;
  const cell = editorCell(mx, my);
  if (erase || edTool === "erase") {
    const gx = cell.gx;
    const gy = cell.gy;
    edObjs = edObjs.filter((e) => {
      if (e.type === "gap") return !(gy === 0 && gx >= e.gx && gx < e.gx + 4);
      if (edGroundTool(e.type)) return e.gx !== gx;
      return !(e.gx === gx && (e.gy || 0) === gy);
    });
  } else {
    const obj = { type: edTool, gx: cell.gx, gy: edGroundTool(edTool) ? 0 : cell.gy };
    if (edTool === "orb" || edTool === "coin") obj.gy = Math.max(1, cell.gy);
    if (!edObjs.some((e) => edSame(e, obj))) edObjs.push(obj);
  }
  persistEditorStore();
}

function editorDown(e) {
  const x = e.clientX;
  const y = e.clientY;
  editorMouse.x = x;
  editorMouse.y = y;
  if (y >= H - editorBarH()) {
    pickEditorTool(x, y);
    return;
  }
  if (y < editorTopH()) {
    editorTopClick(x, y);
    return;
  }
  if (edTool === "pan") {
    edPanDrag = { x };
    return;
  }
  edPainting = true;
  edPaintErase = e.button === 2;
  edStrokeStart();
  editorApply(x, y, edPaintErase);
}

function openEditor() {
  editorTesting = false;
  edPainting = false;
  edPanDrag = null;
  gameState = "editor";
  stopMusic();
  cameraX = Math.max(0, cameraX);
  edMsg = "";
}

function returnToEditor() {
  finishGhostRun(false);
  editorTesting = false;
  edPainting = false;
  edPanDrag = null;
  gameState = "editor";
  stopMusic();
  particles = [];
  cameraX = edCam;
  P.dead = false;
  P.done = false;
}

function playEditor() {
  edCam = cameraX;
  editorTesting = true;
  initAudio();
  currentLevelIdx = "c" + (edSlot == null ? "d" : edSlot);
  levelData = compileEditor(edObjs, edName);
  deathNum = 0;
  attemptNum = (totalAttempts[currentLevelIdx] || 0) + 1;
  totalAttempts[currentLevelIdx] = attemptNum;
  levelTimer = now();
  levelFinishTime = 0;
  resetPlayer(false);
  beginGhostRun();
  gameState = "playing";
  startMusic();
  showAttemptFlash();
}

function startSavedLevel(idx) {
  const saved = editorLevels[idx];
  if (!saved) return;
  initAudio();
  editorTesting = false;
  currentLevelIdx = "c" + idx;
  levelData = compileEditor(saved.objs, saved.name);
  deathNum = 0;
  attemptNum = (totalAttempts[currentLevelIdx] || 0) + 1;
  totalAttempts[currentLevelIdx] = attemptNum;
  levelTimer = now();
  levelFinishTime = 0;
  resetPlayer(false);
  beginGhostRun();
  gameState = "playing";
  startMusic();
  showAttemptFlash();
}

function saveEditor() {
  const data = { name: edName, objs: edObjs };
  if (edSlot == null || !editorLevels[edSlot]) {
    if (edName === "Untitled") edName = "My Level " + (editorLevels.length + 1);
    data.name = edName;
    editorLevels.push(data);
    edSlot = editorLevels.length - 1;
  } else {
    data.name = edName;
    editorLevels[edSlot] = data;
  }
  const saved = persistEditorStore();
  if (saved) {
    clearGhostForLevel("c" + edSlot);
    queueCloudSave();
  }
  edMsg = saved ? "Saved" : "Save failed - storage unavailable";
  edMsgT = 70;
}

function exportEditorFile() {
  const safeName = (edName || "custom-level")
    .trim()
    .replace(/[^a-z0-9_-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "custom-level";
  const fileData = {
    format: "neon-dash-custom-level",
    version: 1,
    name: edName.trim().slice(0, 40) || "Untitled",
    objs: edObjs,
  };
  const blob = new Blob([JSON.stringify(fileData, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeName}.ndcl`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  edMsg = "Downloaded " + link.download;
  edMsgT = 70;
}

function importEditorFileContents(contents) {
  let fileData;
  try {
    fileData = JSON.parse(contents);
  } catch (error) {
    edMsg = "Invalid level file: not valid JSON";
    edMsgT = 70;
    return;
  }
  if (
    !fileData ||
    fileData.format !== "neon-dash-custom-level" ||
    fileData.version !== 1 ||
    typeof fileData.name !== "string" ||
    !fileData.name.trim() ||
    !Array.isArray(fileData.objs) ||
    fileData.objs.length > 10000
  ) {
    edMsg = "Invalid or unsupported .ndcl file";
    edMsgT = 70;
    return;
  }

  const validTypes = new Set(ED_TOOLS.filter((tool) => tool.id !== "erase" && tool.id !== "pan").map((tool) => tool.id));
  const importedObjects = [];
  for (const object of fileData.objs) {
    if (
      !object ||
      !validTypes.has(object.type) ||
      !Number.isSafeInteger(object.gx) ||
      object.gx < 0 ||
      object.gx > 50000 ||
      !Number.isSafeInteger(object.gy) ||
      object.gy < 0 ||
      object.gy > 100
    ) {
      edMsg = "Invalid object data in .ndcl file";
      edMsgT = 70;
      return;
    }
    importedObjects.push({
      type: object.type,
      gx: object.gx,
      gy: object.gy,
    });
  }

  if ((edObjs.length || edName !== "Untitled" || edSlot !== null) &&
      !window.confirm("Importing replaces the current editor level. Continue?")) {
    return;
  }

  edObjs = importedObjects;
  edName = fileData.name.trim().slice(0, 40);
  edSlot = null;
  edUndoStack = [];
  cameraX = 0;
  const saved = persistEditorStore();
  edMsg = saved ? "Imported " + edName : "Imported, but could not save locally";
  edMsgT = 70;
}

function handleEditorFileSelection(event) {
  const input = event.currentTarget;
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  if (file.size > 1024 * 1024) {
    edMsg = "Level file is too large (1 MB max)";
    edMsgT = 70;
    return;
  }
  file.text()
    .then(importEditorFileContents)
    .catch((error) => {
      edMsg = "Could not read level file: " + error.message;
      edMsgT = 70;
    });
}

function initializeEditorFileTransfer() {
  const input = document.getElementById("level-file-input");
  if (input) input.addEventListener("change", handleEditorFileSelection);
}

function renameEditorLevel() {
  const name = window.prompt("Level name:", edName);
  if (name === null) return;
  const trimmedName = name.trim();
  if (!trimmedName) {
    edMsg = "Name cannot be empty";
    edMsgT = 70;
    return;
  }
  edName = trimmedName.slice(0, 40);
  if (edSlot != null && editorLevels[edSlot]) {
    editorLevels[edSlot].name = edName;
  }
  const saved = persistEditorStore();
  if (saved && edSlot != null) queueCloudSave();
  edMsg = saved
    ? "Name updated"
    : "Name changed, but storage is unavailable";
  edMsgT = 70;
}

function newEditorLevel() {
  edStrokeStart();
  edObjs = [];
  edSlot = null;
  edName = "Untitled";
  cameraX = 0;
  persistEditorStore();
}

function loadEditorSlot(i) {
  const s = editorLevels[i];
  if (!s) return;
  edObjs = JSON.parse(JSON.stringify(s.objs || []));
  edName = s.name || "Untitled";
  edSlot = i;
  cameraX = 0;
  persistEditorStore();
  edMsg = "Loaded";
  edMsgT = 50;
}

function deleteEditorSlot(i) {
  editorLevels.splice(i, 1);
  if (edSlot === i) {
    edSlot = null;
    edName = "Untitled";
  } else if (edSlot != null && edSlot > i) edSlot--;
  if (persistEditorStore()) {
    shiftCustomGhostsAfterDelete(i);
    queueCloudSave();
  }
}

function editorBarH() {
  const g = editorToolGeom();
  return g.rows > 1 ? g.rows * (g.h + g.gap) + 12 : landscapePhone() ? 46 : 52;
}
function editorTopH() {
  if (landscapePhone()) return editorLevels.length ? 60 : 34;
  return editorLevels.length ? 72 : 42;
}

function editorToolGeom() {
  const n = ED_TOOLS.length;
  if (landscapePhone()) {
    const gap = 3;
    const pad = 6;
    const w1 = Math.floor((W - pad * 2 - gap * (n - 1)) / n);
    if (w1 >= 38) return { cols: n, w: w1, h: 32, rows: 1, gap, pad };
    const cols = Math.max(4, Math.floor((W - pad * 2 + gap) / (38 + gap)));
    const w = Math.floor((W - pad * 2 - gap * (cols - 1)) / cols);
    return { cols, w, h: 30, rows: Math.ceil(n / cols), gap, pad };
  }
  const touch = coarsePointer && viewportHeight >= 520;
  const gap = touch ? 6 : 4;
  const pad = touch ? 10 : 8;
  const w1 = Math.floor((W - pad * 2 - gap * (n - 1)) / n);
  if (w1 >= (touch ? 58 : 46)) return { cols: n, w: w1, h: touch ? 44 : 34, rows: 1, gap, pad };
  const minW = touch ? 58 : 46;
  const cols = Math.max(4, Math.floor((W - pad * 2 + gap) / (minW + gap)));
  const w = Math.floor((W - pad * 2 - gap * (cols - 1)) / cols);
  return { cols, w, h: touch ? 42 : 30, rows: Math.ceil(n / cols), gap, pad };
}

function pickEditorTool(mx, my) {
  const g = editorToolGeom();
  const top = H - 6 - g.rows * (g.h + g.gap);
  ED_TOOLS.forEach((tool, i) => {
    const col = i % g.cols;
    const row = Math.floor(i / g.cols);
    const x = g.pad + col * (g.w + g.gap);
    const y = top + row * (g.h + g.gap);
    if (mx >= x && mx <= x + g.w && my >= y && my <= y + g.h) edTool = tool.id;
  });
}

function editorTopClick(mx, my) {
  const buttons = editorHeaderButtons();
  for (const b of buttons) {
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      if (b.id === "play") playEditor();
      else if (b.id === "save") saveEditor();
      else if (b.id === "export") exportEditorFile();
      else if (b.id === "import") {
        const input = document.getElementById("level-file-input");
        if (input) input.click();
      }
      else if (b.id === "new") newEditorLevel();
      else if (b.id === "exit") goToMenu();
      return;
    }
  }
  const firstButtonX = buttons.length ? buttons[0].x : W;
  const edLandscape = landscapePhone();
  const titleZone = edLandscape ? 30 : 40;
  const chipZone = edLandscape ? 34 : 42;
  if (my < titleZone && mx < firstButtonX) {
    renameEditorLevel();
    return;
  }
  if (my > chipZone && my < editorTopH()) {
    let x = 12;
    editorLevels.forEach((lv, i) => {
      const w = Math.min(edLandscape ? 120 : 140, 28 + lv.name.length * 7);
      if (mx >= x && mx <= x + w - 18) loadEditorSlot(i);
      else if (mx >= x + w - 18 && mx <= x + w) deleteEditorSlot(i);
      x += w + 8;
    });
  }
}

function editorHeaderButtons() {
  const labels = [
    { id: "play", label: "Play", col: "#00ff88" },
    { id: "save", label: "Save", col: "#44ddff" },
    { id: "export", label: "Export", col: "#66ddff" },
    { id: "import", label: "Import", col: "#cc88ff" },
    { id: "new", label: "New", col: "#ffcc44" },
    { id: "exit", label: "Exit", col: "#ff5566" },
  ];
  const gap = coarsePointer ? 6 : viewportWidth < 500 ? 3 : 6;
  const w = Math.min(
    landscapePhone() ? 76 : coarsePointer ? 88 : 64,
    Math.floor((W - 12 - gap * (labels.length - 1)) / labels.length)
  );
  const h = landscapePhone() ? 26 : viewportHeight < 500 ? 30 : coarsePointer ? 42 : 26;
  const y = 8;
  return labels.map((b, i) => ({
    ...b,
    w,
    h,
    y,
    x: W - 6 - (labels.length - i) * (w + gap),
  }));
}

function drawEditorGrid() {
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = 1;
  const x0 = Math.floor(cameraX / ED_GRID) * ED_GRID;
  for (let x = x0; x < cameraX + W + ED_GRID; x += ED_GRID) {
    const sx = Math.round(x - cameraX) + 0.5;
    ctx.beginPath();
    ctx.moveTo(sx, CEIL_Y);
    ctx.lineTo(sx, groundY);
    ctx.stroke();
  }
  for (let y = groundY; y > CEIL_Y; y -= ED_GRID) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
    ctx.stroke();
  }
  ctx.restore();

  if (edTool !== "pan" && editorMouse.y > editorTopH() && editorMouse.y < H - editorBarH()) {
    const cell = editorCell(editorMouse.x, editorMouse.y);
    const sx = cell.gx * ED_GRID - cameraX;
    const sy = groundY - (cell.gy + 1) * ED_GRID;
    ctx.save();
    ctx.strokeStyle = edTool === "erase" ? "#ff4455" : "#00ffcc";
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, ED_GRID - 2, ED_GRID - 2);
    ctx.restore();
  }

  const sx = 250 - cameraX;
  if (sx > -40 && sx < W) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#ff66cc";
    ctx.fillRect(sx, groundY - PS, PS, PS);
    ctx.restore();
  }
}

function drawEditorUI() {
  const edLandscape = landscapePhone();
  ctx.save();
  ctx.fillStyle = "rgba(6,6,14,0.88)";
  ctx.fillRect(0, 0, W, editorTopH());
  ctx.fillStyle = "#fff";
  ctx.font = `bold ${edLandscape ? 13 : 16}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText(edName + "   \u270E   \u00B7   " + edObjs.length, 14, edLandscape ? 20 : 26);

  for (const b of editorHeaderButtons()) {
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.strokeStyle = b.col;
    ctx.lineWidth = 1.5;
    rRect(b.x, b.y, b.w, b.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = b.col;
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(b.label, b.x + b.w / 2, b.y + 17);
  }

  if (editorLevels.length) {
    let x = 12;
    const chipY = edLandscape ? 36 : 46;
    const chipH = edLandscape ? 16 : 20;
    ctx.font = `${edLandscape ? 10 : 12}px "Segoe UI", system-ui, sans-serif`;
    editorLevels.forEach((lv, i) => {
      const w = Math.min(edLandscape ? 120 : 140, 28 + lv.name.length * 7);
      ctx.fillStyle = i === edSlot ? "rgba(68,221,255,0.18)" : "rgba(255,255,255,0.05)";
      ctx.strokeStyle = i === edSlot ? "#44ddff" : "rgba(255,255,255,0.15)";
      rRect(x, chipY, w, chipH, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.fillText(lv.name, x + 6, chipY + (edLandscape ? 11 : 14));
      ctx.fillStyle = "#ff6677";
      ctx.textAlign = "right";
      ctx.fillText("\u00D7", x + w - 4, chipY + (edLandscape ? 11 : 14));
      x += w + 8;
    });
  }

  const g = editorToolGeom();
  const barTop = H - editorBarH();
  ctx.fillStyle = "rgba(6,6,14,0.92)";
  ctx.fillRect(0, barTop, W, editorBarH());
  const top = H - 6 - g.rows * (g.h + g.gap);
  ED_TOOLS.forEach((tool, i) => {
    const col = i % g.cols;
    const row = Math.floor(i / g.cols);
    const x = g.pad + col * (g.w + g.gap);
    const y = top + row * (g.h + g.gap);
    const on = edTool === tool.id;
    ctx.fillStyle = on ? tool.col : "rgba(255,255,255,0.04)";
    ctx.strokeStyle = tool.col;
    ctx.lineWidth = on ? 2 : 1;
    rRect(x, y, g.w, g.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = on ? "#081018" : "#fff";
    ctx.font = 'bold 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(tool.label, x + g.w / 2, y + g.h * 0.68);
  });

  if (edMsgT > 0) {
    edMsgT--;
    ctx.globalAlpha = Math.min(1, edMsgT / 20);
    ctx.fillStyle = "#00ffcc";
    ctx.font = 'bold 18px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(edMsg, W / 2, barTop - 16);
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.fillText(coarsePointer
    ? "Tap build   \u00B7   Erase tool   \u00B7   Pan tool / two-finger drag   \u00B7   Enter play"
    : "Click build   \u00B7   right click erase   \u00B7   A/D or Pan tool   \u00B7   Ctrl+Z undo   \u00B7   Enter play", 12, barTop - 8);
  ctx.restore();
}

function drawEditor() {
  if (heldKeys["ArrowRight"] || heldKeys["KeyD"]) cameraX += 14;
  if (heldKeys["ArrowLeft"] || heldKeys["KeyA"]) cameraX = Math.max(0, cameraX - 14);
  levelData = compileEditor(edObjs, edName);
  drawBG();
  drawGroundAndCeil();
  drawEditorGrid();
  drawObs();
  drawEditorUI();
}

// -------------------- Main Loop --------------------
let lastFrame = null;
let frameAccumulator = 0;
const MAX_FRAME_DELTA_MS = 100;
const MAX_SIMULATION_STEPS = 5;

function simulateFrame() {
  if (gameState === "playing") update();
  if (raceMode) updateRaceBots();
  if (raceMode) sendRaceState();
  if (gameState !== "menu" && gameState !== "editor") updateParticles();
  inputJustDown = false;
}

function frame() {
  syncDiscordWidget();
  // Decay screen shake
  if (shakeIntensity > 0) {
    shakeX = (Math.random() - 0.5) * shakeIntensity;
    shakeY = (Math.random() - 0.5) * shakeIntensity;
    shakeIntensity *= 0.85;
    if (shakeIntensity < 0.5) shakeIntensity = 0;
  } else {
    shakeX = 0;
    shakeY = 0;
  }

  if (gameState === "menu") {
    drawMenu();
  } else if (gameState === "editor") {
    drawEditor();
  } else {
    ctx.save();
    const zoom = landscapeGameplayZoom();
    if (zoom !== 1) {
      const anchorX = camAnchor();
      const anchorY = H / 2;
      ctx.translate(anchorX, anchorY);
      ctx.scale(zoom, zoom);
      ctx.translate(-anchorX, -anchorY);
    }
    ctx.translate(shakeX, shakeY);
    drawBG();
    drawGroundAndCeil();
    drawObs();
    drawPlayer();
    drawClipGhost();
    drawRaceOpponents();
    drawRacePowerEffect();
    drawParticles();
    ctx.restore();
    drawHUD();
    drawRaceHUD();
    drawRaceResults();
    if (gameState === "dead") drawDeath();
    if (gameState === "complete") drawWin();
  }
  drawDiscordBadge();
}

function drawDiscordBadge() {
  if (discordState === "off" && !desktopRpcStatus) return;
  let label, col;
  if (desktopRpcStatus) {
    label =
      desktopRpcStatus === "connected"
        ? "Discord RPC • connected"
        : "Discord RPC • " + desktopRpcStatus;
    col = desktopRpcStatus === "connected" ? "#57f287" : "#fee75c";
  } else {
  label =
    discordState === "ready"
      ? discordAuthed
        ? discordPresenceError
          ? "Discord connected • presence failed"
          : discordPresenceOk
            ? "Discord • " + discordPresenceStored.slice(0, 30)
            : "Discord connected • authed"
        : discordAuthError
          ? "Discord connected • auth failed"
          : "Discord connected • authing…"
      : discordState === "loading"
        ? "Discord…"
        : "Discord unavailable: " + discordErrorMsg.slice(0, 60);
  col =
    discordState === "ready" ? "#57f287" : discordState === "loading" ? "#fee75c" : "#ed4245";
  }
  ctx.save();
  ctx.font = '11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "right";
  ctx.fillStyle = col;
  ctx.globalAlpha = 0.7;
  ctx.fillText("◆ " + label, W - 12, H - 10);
  ctx.restore();
}

function loop(ts) {
  if (window.__freeze) {
    lastFrame = null;
    frameAccumulator = 0;
    requestAnimationFrame(loop);
    return;
  }

  if (lastFrame === null) lastFrame = ts;
  const elapsed = Math.min(Math.max(0, ts - lastFrame), MAX_FRAME_DELTA_MS);
  lastFrame = ts;
  frameAccumulator += elapsed;

  let steps = 0;
  while (frameAccumulator >= FRAME_MS && steps < MAX_SIMULATION_STEPS) {
    simulateFrame();
    frameAccumulator -= FRAME_MS;
    steps++;
  }
  if (steps === MAX_SIMULATION_STEPS && frameAccumulator >= FRAME_MS) {
    frameAccumulator %= FRAME_MS;
  }

  frame();
  requestAnimationFrame(loop);
}

initializeSupabase();
initializeEditorFileTransfer();
initDiscordActivity();

const raceInviteCode = normalizeRaceCode(
  new URLSearchParams(window.location.search).get("race")
);
if (raceInviteCode) {
  window.history.replaceState(null, "", window.location.pathname);
  openRaceLobby();
  const inviteInput = raceElement("race-code-input");
  if (inviteInput) inviteInput.value = raceInviteCode;
  setRaceStatus("A friend invited you to a race — press Join Room to enter.");
}

requestAnimationFrame(loop);
