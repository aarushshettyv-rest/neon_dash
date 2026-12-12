"use strict";

(function (root) {
  const VERSION = 3;
  const MAX_FRAMES = 20000;
  const MAX_RUNS = 12000;
  const JUMP = 1;
  const ACCELERATE = 2;
  const BRAKE = 4;

  function createRecorder(initialJumpHeld) {
    return {
      version: VERSION,
      initialJumpHeld: !!initialJumpHeld,
      frames: 0,
      runs: [],
    };
  }

  function recordFrame(recorder, mask) {
    if (
      !recorder ||
      recorder.version !== VERSION ||
      recorder.frames >= MAX_FRAMES ||
      !Number.isInteger(mask) ||
      mask < 0 ||
      mask > (JUMP | ACCELERATE | BRAKE)
    ) return false;

    const last = recorder.runs[recorder.runs.length - 1];
    if (last && last[0] === mask) last[1]++;
    else {
      if (recorder.runs.length >= MAX_RUNS) return false;
      recorder.runs.push([mask, 1]);
    }
    recorder.frames++;
    return true;
  }

  function finish(recorder) {
    if (!recorder || !recorder.frames) return null;
    const replay = {
      version: recorder.version,
      initialJumpHeld: recorder.initialJumpHeld,
      frames: recorder.frames,
      runs: recorder.runs.map((run) => [run[0], run[1]]),
    };
    return isValid(replay) ? replay : null;
  }

  function isValid(replay) {
    if (
      !replay ||
      typeof replay !== "object" ||
      Array.isArray(replay) ||
      Object.keys(replay).sort().join(",") !== "frames,initialJumpHeld,runs,version" ||
      replay.version !== VERSION ||
      typeof replay.initialJumpHeld !== "boolean" ||
      !Number.isInteger(replay.frames) ||
      replay.frames < 1 ||
      replay.frames > MAX_FRAMES ||
      !Array.isArray(replay.runs) ||
      replay.runs.length < 1 ||
      replay.runs.length > MAX_RUNS
    ) return false;

    let frameCount = 0;
    let previousMask = -1;
    for (const run of replay.runs) {
      if (
        !Array.isArray(run) ||
        run.length !== 2 ||
        !Number.isInteger(run[0]) ||
        run[0] < 0 ||
        run[0] > (JUMP | ACCELERATE | BRAKE) ||
        run[0] === previousMask ||
        !Number.isInteger(run[1]) ||
        run[1] < 1 ||
        run[1] > MAX_FRAMES
      ) return false;
      previousMask = run[0];
      frameCount += run[1];
      if (frameCount > MAX_FRAMES) return false;
    }
    return frameCount === replay.frames;
  }

  root.NDReplayFormat = Object.freeze({
    VERSION,
    MAX_FRAMES,
    MAX_RUNS,
    JUMP,
    ACCELERATE,
    BRAKE,
    createRecorder,
    recordFrame,
    finish,
    isValid,
  });
})(typeof window !== "undefined" ? window : globalThis);
