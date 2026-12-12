"use strict";

const assert = require("node:assert/strict");
require("./replay-format.js");
const replay = globalThis.NDReplayFormat;

const recorder = replay.createRecorder(true);
assert.equal(replay.recordFrame(recorder, replay.JUMP), true);
assert.equal(replay.recordFrame(recorder, replay.JUMP), true);
assert.equal(replay.recordFrame(recorder, replay.JUMP | replay.ACCELERATE), true);
assert.equal(replay.recordFrame(recorder, 0), true);

const encoded = replay.finish(recorder);
assert.deepEqual(encoded, {
  version: 2,
  initialJumpHeld: true,
  frames: 4,
  runs: [[1, 2], [3, 1], [0, 1]],
});
assert.equal(replay.isValid(encoded), true);

for (const invalid of [
  { ...encoded, version: 1 },
  { ...encoded, frames: 3 },
  { ...encoded, extra: true },
  { ...encoded, runs: [[8, 4]] },
  { ...encoded, runs: [[1, 1], [1, 3]] },
  { ...encoded, runs: [[1, 0]] },
  { ...encoded, initialJumpHeld: 1 },
]) {
  assert.equal(replay.isValid(invalid), false);
}

const capped = replay.createRecorder(false);
for (let i = 0; i < replay.MAX_RUNS; i++) {
  assert.equal(replay.recordFrame(capped, i % 2), true);
}
assert.equal(replay.recordFrame(capped, 0), false);
assert.equal(replay.finish(capped).frames, replay.MAX_RUNS);

const maxLength = replay.createRecorder(false);
for (let i = 0; i < replay.MAX_FRAMES; i++) {
  assert.equal(replay.recordFrame(maxLength, 0), true);
}
assert.equal(replay.recordFrame(maxLength, 0), false);
assert.equal(replay.finish(maxLength).frames, replay.MAX_FRAMES);

console.log("Replay format tests passed");
