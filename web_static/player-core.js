/* Shared queue policy and best-effort local playback persistence. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.UtaPlayer = api;
})(typeof window === "undefined" ? null : window, function () {
  "use strict";

  const MODES = Object.freeze(["sequence", "repeat-all", "repeat-one", "shuffle"]);
  const SESSION_KEY = "utapractice.player.v1";
  const SESSION_QUEUE_LIMIT = 2000;

  // Names are opaque server file keys: preserve Unicode and punctuation exactly.
  function validName(name) {
    return typeof name === "string" && name.trim().length > 0
      && name.trim() !== "." && name.trim() !== ".."
      && !/[\\/\u0000-\u001f\u007f]/.test(name);
  }

  function uniqueNames(names, limit = Infinity) {
    const result = [];
    const seen = new Set();
    if (!Array.isArray(names)) return result;
    for (const name of names) {
      if (!validName(name) || seen.has(name)) continue;
      seen.add(name);
      result.push(name);
      if (result.length >= limit) break;
    }
    return result;
  }

  function buildQueue(songs) {
    if (!Array.isArray(songs)) return [];
    return uniqueNames(songs.filter((song) => song && (
      (song.has_audio && song.audio_playable !== false)
      || (song.remote_has_audio && song.remote_audio_playable !== false)
    )).map((song) => song.name));
  }

  function reconcileQueue(queue, songs) {
    const playable = new Set(buildQueue(songs));
    return uniqueNames(queue).filter((name) => playable.has(name));
  }

  function nextTrack({ queue, current, mode = "sequence", direction = 1, ended = false, random = Math.random } = {}) {
    const names = uniqueNames(queue);
    if (!names.length) return null;
    const step = direction < 0 ? -1 : 1;
    const index = names.indexOf(current);
    if (index < 0) return step < 0 ? names[names.length - 1] : names[0];
    if (mode === "repeat-one" && ended) return current;
    if (mode === "shuffle") {
      const alternatives = names.filter((name) => name !== current);
      if (!alternatives.length) return current;
      return alternatives[Math.floor(random() * alternatives.length)] || alternatives[0];
    }
    const next = index + step;
    if (mode === "repeat-all" || mode === "repeat-one") {
      return names[(next + names.length) % names.length];
    }
    return names[next] || null;
  }

  function normalizeSession(snapshot) {
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
    return {
      name: validName(snapshot.name) ? snapshot.name : null,
      time: Number.isFinite(snapshot.time) ? Math.max(0, snapshot.time) : 0,
      rate: Number.isFinite(snapshot.rate) ? Math.min(2, Math.max(0.5, snapshot.rate)) : 1,
      queue: uniqueNames(snapshot.queue, SESSION_QUEUE_LIMIT),
      mode: MODES.includes(snapshot.mode) ? snapshot.mode : "sequence",
      stage: snapshot.stage === "lyrics" ? "lyrics" : "record",
      displayMode: ["both", "original_roman", "original"].includes(snapshot.displayMode) ? snapshot.displayMode : "both",
      showRuby: typeof snapshot.showRuby === "boolean" ? snapshot.showRuby : true,
      align: ["left", "center", "right"].includes(snapshot.align) ? snapshot.align : "center",
    };
  }

  function readSession(storage) {
    try {
      return normalizeSession(JSON.parse(storage.getItem(SESSION_KEY)));
    } catch {
      return null;
    }
  }

  function writeSession(storage, snapshot) {
    try {
      const normalized = normalizeSession(snapshot);
      if (!normalized) return false;
      storage.setItem(SESSION_KEY, JSON.stringify(normalized));
      return true;
    } catch {
      return false;
    }
  }

  return { MODES, buildQueue, reconcileQueue, nextTrack, readSession, writeSession };
});
