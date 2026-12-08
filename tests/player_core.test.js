const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const vm = require("node:vm");
const player = require("../web_static/player-core.js");

const SESSION_KEY = "utapractice.player.v1";
const defaults = {
  name: null, time: 0, rate: 1, queue: [], mode: "sequence",
  stage: "record", displayMode: "both", showRuby: true, align: "center",
};

function memoryStorage(initial) {
  const values = new Map(initial === undefined ? [] : [[SESSION_KEY, initial]]);
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

test("the browser script exposes the same queue behavior without CommonJS", () => {
  const context = { window: {} };
  vm.runInNewContext(readFileSync(require.resolve("../web_static/player-core.js"), "utf8"), context);
  assert.equal(context.window.UtaPlayer.nextTrack({ queue: ["one", "two"], current: "one" }), "two");
});

test("buildQueue includes playable local and remote audio in library order", () => {
  const songs = [
    { name: "local", has_audio: true },
    { name: "remote", remote_has_audio: true },
    { name: "lyrics", has_audio: false },
    { name: "unsupported", has_audio: true, audio_playable: false },
    { name: "unsupported-remote", remote_has_audio: true, remote_audio_playable: false },
    { name: "remote-fallback", has_audio: true, audio_playable: false, remote_has_audio: true },
    { name: "local-fallback", has_audio: true, remote_has_audio: true, remote_audio_playable: false },
    { name: "absent", audio_playable: true, remote_audio_playable: true },
  ];
  assert.deepEqual(player.buildQueue(songs), ["local", "remote", "remote-fallback", "local-fallback"]);
});

test("buildQueue removes duplicate and invalid names without rewriting file keys", () => {
  const names = ["春の歌 (Live)", "春の歌 (Live)", "A..B", "", " ", ".", "..", "../song", "folder/song", "folder\\song", "bad\u0000name", 3, null];
  const songs = names.map((name) => ({ name, has_audio: true }));
  songs.push(null, undefined, {}, { name: "later", has_audio: false }, { name: "later", has_audio: true });
  assert.deepEqual(player.buildQueue(songs), ["春の歌 (Live)", "A..B", "later"]);
  assert.deepEqual(player.buildQueue(null), []);
});

test("reconcileQueue drops removed and unplayable songs while retaining the user's order", () => {
  const queue = Object.freeze(["b", "a", "b", "gone", "lyrics", "remote"]);
  const songs = [
    { name: "a", has_audio: true }, { name: "new", has_audio: true },
    { name: "b", has_audio: true }, { name: "lyrics", has_audio: false },
    { name: "remote", remote_has_audio: true },
  ];
  assert.deepEqual(player.reconcileQueue(queue, songs), ["b", "a", "remote"]);
  assert.deepEqual(player.reconcileQueue([], songs), []);
  assert.deepEqual(player.reconcileQueue(queue, null), []);
});

test("sequence advances in either direction and stops at the queue boundaries", () => {
  const queue = Object.freeze(["a", "b", "c"]);
  assert.equal(player.nextTrack({ queue, current: "a" }), "b");
  assert.equal(player.nextTrack({ queue, current: "b", direction: -1 }), "a");
  assert.equal(player.nextTrack({ queue, current: "c", ended: true }), null);
  assert.equal(player.nextTrack({ queue, current: "c" }), null);
  assert.equal(player.nextTrack({ queue, current: "a", direction: -1 }), null);
  assert.equal(player.nextTrack({ queue: ["a"], current: "a" }), null);
});

test("every playback mode handles empty queues and an unknown current song", () => {
  for (const mode of player.MODES) {
    assert.equal(player.nextTrack({ queue: [], current: "gone", mode, ended: true }), null);
    assert.equal(player.nextTrack({ queue: ["a", "b"], current: "gone", mode, ended: true }), "a");
    assert.equal(player.nextTrack({ queue: ["a", "b"], current: null, mode, direction: -1 }), "b");
  }
  assert.equal(player.nextTrack({}), null);
});

test("repeat-all wraps in both directions for manual skips and track endings", () => {
  const queue = ["a", "b", "c"];
  assert.equal(player.nextTrack({ queue, current: "c", mode: "repeat-all" }), "a");
  assert.equal(player.nextTrack({ queue, current: "a", mode: "repeat-all", direction: -1 }), "c");
  assert.equal(player.nextTrack({ queue, current: "c", mode: "repeat-all", ended: true }), "a");
  assert.equal(player.nextTrack({ queue: ["a"], current: "a", mode: "repeat-all" }), "a");
});

test("repeat-one repeats only on ending and lets manual skips move and wrap", () => {
  const queue = ["a", "b", "c"];
  assert.equal(player.nextTrack({ queue, current: "b", mode: "repeat-one", ended: true }), "b");
  assert.equal(player.nextTrack({ queue, current: "b", mode: "repeat-one" }), "c");
  assert.equal(player.nextTrack({ queue, current: "c", mode: "repeat-one" }), "a");
  assert.equal(player.nextTrack({ queue, current: "a", mode: "repeat-one", direction: -1 }), "c");
});

test("shuffle samples the other tracks and never immediately repeats when alternatives exist", () => {
  const queue = ["a", "b", "c", "d"];
  for (const [random, expected] of [[0, "a"], [0.4, "c"], [0.999, "d"]]) {
    assert.equal(player.nextTrack({ queue, current: "b", mode: "shuffle", random: () => random }), expected);
  }
  assert.equal(player.nextTrack({ queue: ["a", "b"], current: "a", mode: "shuffle", direction: -1, random: () => 0 }), "b");
  assert.equal(player.nextTrack({ queue: ["a"], current: "a", mode: "shuffle" }), "a");
});

test("nextTrack normalizes duplicate names and falls back to sequence for unknown modes", () => {
  assert.equal(player.nextTrack({ queue: ["a", "a", "", null, "b"], current: "a" }), "b");
  assert.equal(player.nextTrack({ queue: ["a", "b"], current: "b", mode: "unknown" }), null);
});

test("readSession returns null for missing, corrupt and non-object saved data", () => {
  assert.equal(player.readSession(memoryStorage()), null);
  for (const raw of ["", "{", "null", "[]", "123", '"string"', "true"]) {
    assert.equal(player.readSession(memoryStorage(raw)), null, raw);
  }
});

test("readSession fills defaults for older partial records", () => {
  assert.deepEqual(player.readSession(memoryStorage("{}")), defaults);
  assert.deepEqual(player.readSession(memoryStorage('{"name":"春の歌","time":12.5}')), {
    ...defaults, name: "春の歌", time: 12.5,
  });
});

test("readSession normalizes invalid values and ignores unknown fields", () => {
  const saved = {
    name: "../bad", time: -5, rate: 50, queue: ["b", "b", 4, "", "a", "../bad", "x\u007fy"],
    mode: "other", stage: "other", displayMode: "translation", showRuby: "false", align: "start", injected: true,
  };
  assert.deepEqual(player.readSession(memoryStorage(JSON.stringify(saved))), {
    ...defaults, rate: 2, queue: ["b", "a"],
  });
});

test("session rate is finite and clamped while time is finite and nonnegative", () => {
  for (const [time, rate, expectedTime, expectedRate] of [
    [12.75, 1.25, 12.75, 1.25], [0, 0, 0, 0.5], [-1, -4, 0, 0.5],
    ["12", "1.5", 0, 1], [null, null, 0, 1], [Infinity, Infinity, 0, 1],
    [NaN, NaN, 0, 1],
  ]) {
    const storage = memoryStorage();
    assert.equal(player.writeSession(storage, { time, rate }), true);
    const saved = player.readSession(storage);
    assert.equal(saved.time, expectedTime);
    assert.equal(saved.rate, expectedRate);
  }
});

test("session persistence round-trips every playback mode and lyric preference", () => {
  const storage = memoryStorage();
  for (const mode of ["sequence", "repeat-all", "repeat-one", "shuffle"]) {
    for (const displayMode of ["both", "original_roman", "original"]) {
      for (const align of ["left", "center", "right"]) {
        const session = { name: "春の歌", time: 36.25, rate: 0.75, queue: ["second", "春の歌"], mode, stage: "lyrics", displayMode, showRuby: false, align };
        assert.equal(player.writeSession(storage, session), true);
        assert.deepEqual(player.readSession(storage), session);
      }
    }
  }
});

test("session queues retain at most 2000 unique valid names in input order", () => {
  const queue = ["", "first", "first", ...Array.from({ length: 2200 }, (_, index) => `song-${index}`)];
  const storage = memoryStorage(JSON.stringify({ queue }));
  const session = player.readSession(storage);
  assert.equal(session.queue.length, 2000);
  assert.deepEqual(session.queue.slice(0, 3), ["first", "song-0", "song-1"]);
  assert.equal(session.queue.at(-1), "song-1998");
  assert.equal(player.writeSession(storage, { queue }), true);
  assert.equal(JSON.parse(storage.getItem(SESSION_KEY)).queue.length, 2000);
});

test("writes persist only normalized known fields without changing the caller's snapshot", () => {
  const snapshot = Object.freeze({ name: "song", queue: Object.freeze(["song", "song"]), rate: 8, extra: "ignored" });
  const storage = memoryStorage();
  assert.equal(player.writeSession(storage, snapshot), true);
  assert.deepEqual(JSON.parse(storage.getItem(SESSION_KEY)), { ...defaults, name: "song", queue: ["song"], rate: 2 });
  assert.equal(snapshot.rate, 8);
  assert.deepEqual(snapshot.queue, ["song", "song"]);
});

test("unavailable storage, denied access and quota failures never throw", () => {
  const denied = {
    getItem() { throw new Error("SecurityError"); },
    setItem() { throw new Error("QuotaExceededError"); },
  };
  const deniedProperties = Object.defineProperties({}, {
    getItem: { get() { throw new Error("SecurityError"); } },
    setItem: { get() { throw new Error("SecurityError"); } },
  });
  for (const storage of [null, undefined, {}, denied, deniedProperties]) {
    assert.equal(player.readSession(storage), null);
    assert.equal(player.writeSession(storage, defaults), false);
  }
});

test("invalid snapshots fail without overwriting a valid saved session", () => {
  const storage = memoryStorage('{"name":"kept"}');
  const brokenSnapshot = Object.defineProperty({}, "name", { get() { throw new Error("bad snapshot"); } });
  for (const snapshot of [null, undefined, [], "song", 5, brokenSnapshot]) {
    assert.equal(player.writeSession(storage, snapshot), false);
    assert.equal(player.readSession(storage).name, "kept");
  }
});
