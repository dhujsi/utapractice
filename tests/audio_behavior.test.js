const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');

class Node {
  constructor(tagName = 'DIV') {
    this.tagName = tagName.toUpperCase();
    this.listeners = new Map();
    this.dataset = {};
    this.style = { setProperty(name, value) { this[name] = value; } };
    this.children = [];
    this.attributes = {};
    this.value = '';
    this.hidden = false;
    this.textContent = '';
    this.scrolls = [];
    const classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
      toggle: (name, force) => {
        const on = force === undefined ? !classes.has(name) : force;
        if (on) classes.add(name); else classes.delete(name);
        return on;
      },
    };
  }
  set innerHTML(value) { this.html = value; this.children = []; }
  get innerHTML() { return this.html || ''; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes.flatMap((node) => node.tagName === '#FRAGMENT' ? node.children : [node]); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; if (name === 'src') this.src = ''; }
  querySelectorAll(selector) {
    if (selector === '.lyric-line') return this.children.filter((node) => node.className === 'lyric-line');
    return [];
  }
  closest(selector) {
    if (this.tagName === 'INPUT' && this.type === 'range' && selector.includes('input[type="range"]')) return this;
    if (this.attributes.role === 'slider' && selector.includes('[role="slider"]')) return this;
    return null;
  }
  contains(node) { return this.children.includes(node); }
  addEventListener(type, callback, options = {}) {
    const entries = this.listeners.get(type) || [];
    entries.push({ callback, once: options.once });
    this.listeners.set(type, entries);
  }
  removeEventListener(type, callback) {
    this.listeners.set(type, (this.listeners.get(type) || []).filter((entry) => entry.callback !== callback));
  }
  dispatchEvent(event) {
    event.target ||= this;
    event.preventDefault ||= () => { event.defaultPrevented = true; };
    event.stopPropagation ||= () => {};
    for (const entry of [...(this.listeners.get(event.type) || [])]) {
      if (entry.once) this.removeEventListener(event.type, entry.callback);
      entry.callback(event);
    }
    return !event.defaultPrevented;
  }
  click() { this.dispatchEvent({ type: 'click' }); }
  scrollIntoView(options) { this.scrolls.push(options); }
}

class AudioNode extends Node {
  constructor() {
    super('audio');
    this.src = '';
    this.currentTime = 0;
    this.playbackRate = 1;
    this.defaultPlaybackRate = 1;
    this.paused = true;
    this.readyState = 0;
    this.duration = NaN;
    this.playCalls = 0;
    this.loadCalls = 0;
  }
  load() {
    this.loadCalls += 1;
    this.error = null;
    this.paused = true;
    this.currentTime = 0;
    this.playbackRate = this.defaultPlaybackRate;
    this.readyState = 0;
    this.duration = NaN;
  }
  play() {
    this.playCalls += 1;
    this.paused = false;
    this.dispatchEvent({ type: 'play' });
    return Promise.resolve();
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.dispatchEvent({ type: 'pause' });
  }
  metadata(duration = 120) {
    this.duration = duration;
    this.readyState = 1;
    this.dispatchEvent({ type: 'loadedmetadata' });
  }
}

function harness({ android, shell = false } = {}) {
  const nodes = new Map();
  const audio = new AudioNode();
  nodes.set('audio', audio);
  const document = new Node();
  document.body = new Node('body');
  document.documentElement = new Node();
  document.readyState = 'loading';
  document.getElementById = (id) => {
    if (!nodes.has(id)) nodes.set(id, new Node());
    return nodes.get(id);
  };
  document.querySelector = (selector) => document.getElementById(selector);
  document.querySelectorAll = () => [];
  document.createDocumentFragment = () => new Node('#fragment');
  document.createElement = (tag) => {
    const node = new Node(tag);
    if (tag === 'template') node.content = new Node();
    return node;
  };
  const window = new Node();
  window.matchMedia = () => ({ matches: true });
  window.location = { origin: 'http://localhost' };
  if (android) window.UtaPracticeAndroid = android;
  const requests = [];
  const timers = [];
  const context = vm.createContext({
    document, window, console, URL, FormData, navigator: {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    setTimeout: (callback) => { timers.push(callback); return timers.length; },
    clearTimeout: () => {},
    requestAnimationFrame: (callback) => { timers.push(callback); return timers.length; },
    MutationObserver: class { observe() {} },
    fetch: (url, options) => new Promise((resolve, reject) => {
      requests.push({ url, options, reject, resolve: (body, ok = true) => resolve({ ok, json: async () => body }) });
    }),
  });
  const source = readFileSync('web_static/app.js', 'utf8');
  // Execute production declarations and listeners; bootstrap requests are unrelated to each fixture.
  vm.runInContext(source.slice(0, source.lastIndexOf('\ninitAndroidBridge();')), context);
  if (shell) {
    vm.runInContext(readFileSync('web_static/player-core.js', 'utf8'), context);
    vm.runInContext(readFileSync('web_static/player-ui.js', 'utf8'), context);
  }
  const evaluate = (code) => vm.runInContext(code, context);
  return { audio, nodes, window, document, requests, timers, evaluate, state: evaluate('state') };
}

function song(name, extra = {}) {
  return { name, title: name, artists: ['Artist'], has_audio: true, audio_playable: true,
    has_lyrics: true, lyrics_type: 'json', saved_key: 0, lyrics: [{ time: 0, original_html: 'First' }, { time: 20, original_html: 'Second' }], ...extra };
}

async function load(app, name, options = '{}', extra = {}) {
  const result = app.evaluate(`loadSong(${JSON.stringify(name)}, ${options})`);
  app.requests.at(-1).resolve(song(name, extra));
  await result;
  return result;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('newer song selection commits while a slower earlier response becomes stale', async () => {
  const app = harness();
  const changes = [];
  app.window.addEventListener('utapractice:songchange', (event) => changes.push(event.detail.song.name));
  const first = app.evaluate('loadSong("first")');
  const second = app.evaluate('loadSong("second")');
  app.requests[1].resolve(song('second'));
  assert.equal((await second)?.name, 'second');
  app.requests[0].resolve(song('first'));
  assert.equal(await first, null);
  assert.equal(app.state.current.name, 'second');
  assert.match(app.audio.src, /second\/audio/);
  assert.deepEqual(changes, ['second']);
});

test('failed stale song request cannot replace the current selection or raise an obsolete error', async () => {
  const app = harness();
  const first = app.evaluate('loadSong("first")');
  const second = app.evaluate('loadSong("second")');
  app.requests[1].resolve(song('second'));
  await second;
  app.requests[0].reject(new Error('old request failed'));
  assert.equal(await first, null);
  assert.equal(app.state.current.name, 'second');
});

test('a failed latest request preserves the loaded song and rejects for visible error handling', async () => {
  const app = harness();
  await load(app, 'first');
  const next = app.evaluate('loadSong("missing")');
  app.requests.at(-1).resolve({ error: 'not found' }, false);
  await assert.rejects(next, /not found/);
  assert.equal(app.state.current.name, 'first');
});

test('deferred Android audio preserves requested seek, speed, playback and A-B without reloading the song', async () => {
  let available = false;
  const app = harness({ android: { audioUrl: () => available ? 'http://127.0.0.1/audio' : '', ensureAudio() {} } });
  await load(app, 'remote', '{play: true, time: 37, rate: 0.8}', { has_audio: false, remote_has_audio: true });
  app.state.ab = { a: 30, b: 50 };
  assert.equal(app.evaluate('isPlaybackRequested()'), true);
  available = true;
  app.window.dispatchEvent({ type: 'utapractice-android', detail: { channel: 'audio', status: 'done', song_name: 'remote' } });
  await tick();
  app.audio.metadata();
  assert.equal(app.requests.length, 1, 'completion must not issue a song/library reload');
  assert.equal(app.audio.currentTime, 37);
  assert.equal(app.audio.playbackRate, 0.8);
  assert.equal(app.audio.paused, false);
  assert.deepEqual(app.state.ab, { a: 30, b: 50 });
});

test('pausing and seeking during a download cancels autoplay and keeps the latest position', async () => {
  let available = false;
  const app = harness({ android: { audioUrl: () => available ? '/cached' : '', ensureAudio() {} } });
  await load(app, 'remote', '{play: true, time: 10}', { has_audio: false, remote_has_audio: true });
  app.evaluate('seekAudioTo(42); pauseCurrentAudio()');
  assert.equal(app.evaluate('isPlaybackRequested()'), false);
  available = true;
  app.window.dispatchEvent({ type: 'utapractice-android', detail: { channel: 'audio', status: 'done', song_name: 'remote' } });
  app.audio.metadata();
  assert.equal(app.audio.currentTime, 42);
  assert.equal(app.audio.paused, true);
  assert.equal(app.audio.playCalls, 0);
});

test('changing the key during a download waits for matching audio and retains playback intent', async () => {
  let cachedKey = null;
  const ensured = [];
  const app = harness({ android: {
    audioUrl: (name, key) => key === cachedKey ? `/cached-${key}` : '',
    ensureAudio: (name, key) => ensured.push([name, key]),
  } });
  await load(app, 'remote', '{play: true, time: 17, rate: 0.9}', { has_audio: false, remote_has_audio: true });
  app.nodes.get('keySlider').value = '2';
  app.evaluate('syncAudioSource()');
  cachedKey = '0';
  app.window.dispatchEvent({ type: 'utapractice-android', detail: { channel: 'audio', status: 'done', song_name: 'remote' } });
  await tick();
  assert.equal(app.audio.src, '', 'wrong-key completion cannot attach its cached audio');
  assert.equal(app.evaluate('isPlaybackRequested()'), true);
  cachedKey = '2';
  app.window.dispatchEvent({ type: 'utapractice-android', detail: { channel: 'audio', status: 'done', song_name: 'remote' } });
  app.audio.metadata();
  assert.equal(app.audio.src, '/cached-2');
  assert.equal(app.audio.currentTime, 17);
  assert.equal(app.audio.playbackRate, 0.9);
  assert.equal(app.audio.paused, false);
  assert.ok(ensured.some(([, key]) => key === '2'));
});

test('stale download and metadata completion cannot change a newly selected song', async () => {
  const app = harness({ android: { audioUrl: (name) => name === 'remote' ? '' : '/local', ensureAudio() {} } });
  await load(app, 'remote', '{play: true, time: 37}', { has_audio: false, remote_has_audio: true });
  await load(app, 'local');
  app.window.dispatchEvent({ type: 'utapractice-android', detail: { channel: 'audio', status: 'done', song_name: 'remote' } });
  app.audio.metadata();
  assert.equal(app.state.current.name, 'local');
  assert.equal(app.audio.currentTime, 0);
  assert.equal(app.audio.paused, true);
  assert.equal(app.requests.length, 2);
});

test('source replacement preserves playback rate and time through metadata loading', async () => {
  const app = harness();
  await load(app, 'local');
  app.audio.metadata();
  app.audio.currentTime = 41;
  app.audio.playbackRate = 0.8;
  await app.audio.play();
  app.nodes.get('keySlider').value = '-1';
  app.evaluate('syncAudioSource()');
  app.audio.metadata();
  assert.equal(app.audio.currentTime, 41);
  assert.equal(app.audio.playbackRate, 0.8);
  assert.equal(app.audio.paused, false);
});

test('latest seek wins while metadata is loading and pausing cancels its deferred play', async () => {
  const app = harness();
  await load(app, 'local');
  app.evaluate('seekAudioTo(10, {play:true}); seekAudioTo(45); pauseCurrentAudio()');
  app.audio.metadata();
  assert.equal(app.audio.currentTime, 45);
  assert.equal(app.audio.paused, true);
});

test('paused seek beyond B remains paused without jumping back to A', async () => {
  const app = harness();
  await load(app, 'local');
  app.audio.metadata();
  app.state.ab = { a: 10, b: 20 };
  app.audio.currentTime = 35;
  assert.equal(app.evaluate('enforceABLoop()'), false);
  app.audio.dispatchEvent({ type: 'timeupdate' });
  app.window.UtaPracticeKeepAliveTick();
  assert.equal(app.audio.currentTime, 35);
  assert.equal(app.audio.paused, true);
  assert.equal(app.audio.playCalls, 0);
});

test('playing A-B loop still returns to A', async () => {
  const app = harness();
  await load(app, 'local');
  app.audio.metadata();
  app.state.ab = { a: 10, b: 20 };
  await app.audio.play();
  app.audio.currentTime = 21;
  assert.equal(app.evaluate('enforceABLoop()'), true);
  assert.equal(app.audio.currentTime, 10);
  assert.equal(app.audio.paused, false);
});

test('lyric keyboard seek works and manual scrolling suspends following until resumed', async () => {
  const app = harness();
  await load(app, 'local');
  app.audio.metadata();
  const lyrics = app.nodes.get('lyrics');
  const [first, second] = lyrics.children;
  assert.equal(second.tabIndex, 0);
  assert.equal(second.getAttribute('role'), 'button');
  lyrics.querySelectorAll = () => { throw new Error('highlight must use cached lyric nodes'); };
  app.evaluate('highlightCurrentLyric()');
  assert.equal(first.scrolls.length, 1);
  lyrics.dispatchEvent({ type: 'wheel' });
  app.audio.currentTime = 23;
  app.evaluate('highlightCurrentLyric()');
  assert.equal(second.classList.contains('active'), true);
  assert.equal(second.scrolls.length, 0);
  assert.equal(app.nodes.get('resumeLyrics').hidden, false);
  app.nodes.get('resumeLyrics').click();
  assert.equal(second.scrolls.length, 1);
  assert.equal(app.nodes.get('resumeLyrics').hidden, true);
  second.dispatchEvent({ type: 'keydown', key: 'Enter' });
  assert.equal(app.audio.currentTime, 20);
  assert.equal(app.audio.paused, false);
});

test('speed changes while audio is preparing survive metadata readiness', async () => {
  const app = harness();
  await load(app, 'local', '{play:true}');
  app.audio.playbackRate = 0.5;
  app.audio.dispatchEvent({ type: 'ratechange' });
  app.audio.metadata();
  assert.equal(app.audio.playbackRate, 0.5);
  assert.equal(app.audio.paused, false);
});

test('media errors cancel pending autoplay and publish the stopped intent', async () => {
  const app = harness();
  await load(app, 'local', '{play:true}');
  let playing;
  app.window.addEventListener('utapractice:playbackchange', (event) => { playing = event.detail.playing; });
  app.audio.error = { code: 3 };
  app.audio.dispatchEvent({ type: 'error' });
  assert.equal(app.evaluate('isPlaybackRequested()'), false);
  assert.equal(playing, false);
  assert.match(app.nodes.get('songAvailability').textContent, /播放失败/);
});

test('a rejected play request displays the playback error and leaves playback stopped', async () => {
  const app = harness();
  await load(app, 'local');
  app.audio.metadata();
  app.audio.play = () => Promise.reject(new Error('Playback blocked'));
  app.evaluate('playCurrentAudio()');
  await tick();
  assert.equal(app.evaluate('isPlaybackRequested()'), false);
  assert.equal(app.audio.paused, true);
  assert.match(app.nodes.get('songAvailability').textContent, /Playback blocked/);
  assert.match(app.nodes.get('toast').textContent, /Playback blocked/);
});

test('retrying an audio error before metadata reloads the source and resumes the requested position', async () => {
  const app = harness();
  await load(app, 'local', '{ play: true, time: 37, rate: 0.8 }');
  app.audio.error = { code: 2 };
  app.audio.dispatchEvent({ type: 'error' });
  assert.equal(app.evaluate('isPlaybackRequested()'), false);
  const previousLoads = app.audio.loadCalls;
  app.evaluate('playCurrentAudio()');
  assert.ok(app.audio.loadCalls > previousLoads, 'retry must restart media loading after the failed request');
  assert.equal(app.audio.error, null);
  app.audio.metadata();
  assert.equal(app.audio.currentTime, 37);
  assert.equal(app.audio.playbackRate, 0.8);
  assert.equal(app.audio.paused, false);
  assert.equal(app.requests.length, 1, 'retry must preserve the song without refetching its document');
});

test('refreshing another library song leaves the current audio and playback unchanged', async () => {
  const app = harness();
  await load(app, 'current', '{ play: true, time: 37, rate: 0.8 }');
  app.audio.metadata();
  app.state.ab = { a: 30, b: 50 };
  const current = app.state.current;
  const source = app.audio.src;
  const playCalls = app.audio.playCalls;
  const refresh = app.evaluate('refreshSongsAfterLibraryMutation("other")');
  assert.equal(app.requests.at(-1).url, '/api/songs');
  app.requests.at(-1).resolve([song('current'), song('other')]);
  await tick();
  assert.equal(app.requests.length, 2, 'unrelated imports must not reload the current song');
  await refresh;
  assert.equal(app.state.current, current);
  assert.equal(app.audio.src, source);
  assert.equal(app.audio.currentTime, 37);
  assert.equal(app.audio.playbackRate, 0.8);
  assert.equal(app.audio.paused, false);
  assert.equal(app.audio.playCalls, playCalls);
  assert.deepEqual(app.state.ab, { a: 30, b: 50 });
});

for (const play of [true, false]) {
  test(`refreshing the current song preserves position, speed and A-B while ${play ? 'playing' : 'paused'}`, async () => {
    const app = harness();
    await load(app, 'current', `{ play: ${play}, time: 37, rate: 0.8 }`);
    app.audio.metadata();
    app.state.ab = { a: 30, b: 50 };
    const refresh = app.evaluate('refreshSongsAfterLibraryMutation("current")');
    assert.equal(app.requests.at(-1).url, '/api/songs');
    // Listening can advance while the library request is in flight.
    app.audio.currentTime = 41;
    app.requests.at(-1).resolve([song('current')]);
    await tick();
    assert.equal(app.requests.at(-1).url, '/api/songs/current');
    app.requests.at(-1).resolve(song('current', { title: 'Updated title' }));
    await refresh;
    app.audio.metadata();
    assert.equal(app.state.current.title, 'Updated title');
    assert.equal(app.audio.currentTime, 41);
    assert.equal(app.audio.playbackRate, 0.8);
    assert.equal(app.audio.paused, !play);
    assert.deepEqual({ ...app.state.ab }, { a: 30, b: 50 });
  });
}

for (const selectedFirst of [true, false]) {
  test(`a library refresh cannot supersede a newer ${selectedFirst ? 'loaded' : 'pending'} user selection`, async () => {
    const app = harness();
    await load(app, 'first');
    const refresh = app.evaluate('refreshSongsAfterLibraryMutation("first")');
    const libraryRequest = app.requests.at(-1);
    assert.equal(libraryRequest.url, '/api/songs');
    const selection = app.evaluate('loadSong("second", { play: true, time: 19, rate: 0.9 })');
    const selectionRequest = app.requests.at(-1);
    assert.equal(selectionRequest.url, '/api/songs/second');
    if (selectedFirst) {
      selectionRequest.resolve(song('second'));
      await selection;
    }
    libraryRequest.resolve([song('first'), song('second')]);
    await tick();
    assert.equal(app.requests.length, 3, 'refresh must not start another song load');
    await refresh;
    if (!selectedFirst) {
      selectionRequest.resolve(song('second'));
      await selection;
    }
    app.audio.metadata();
    assert.equal(app.state.current.name, 'second');
    assert.match(app.audio.src, /second\/audio/);
    assert.equal(app.audio.currentTime, 19);
    assert.equal(app.audio.playbackRate, 0.9);
    assert.equal(app.audio.paused, false);
  });
}

test('a metadata response for the previous song updates only its library entry', async () => {
  const app = harness();
  app.state.songs = [song('first', { learned: false }), song('second', { learned: false })];
  await load(app, 'first', '{}', { learned: false });
  const save = app.evaluate('saveMeta({ learned: true }, "saved")');
  const request = app.requests.at(-1);
  assert.equal(request.url, '/api/songs/first/meta');
  assert.equal(request.options.method, 'POST');
  assert.deepEqual(JSON.parse(request.options.body), { learned: true });
  await load(app, 'second', '{ play: true, time: 17 }', { learned: false });
  app.audio.metadata();
  request.resolve({ info: { learned: true, range: 'first song only' } });
  await save;
  assert.equal(app.state.current.name, 'second');
  assert.equal(app.state.current.learned, false);
  assert.equal(app.state.current.range, undefined);
  assert.equal(app.nodes.get('learnedInput').checked, false);
  assert.equal(app.state.songs[0].learned, true);
  assert.equal(app.state.songs[0].range, 'first song only');
  assert.equal(app.state.songs[1].learned, false);
  assert.equal(app.audio.currentTime, 17);
  assert.equal(app.audio.paused, false);
});

for (const success of [true, false]) {
  test(`learned button ${success ? 'applies metadata only after a successful save' : 'leaves metadata unchanged when saving fails'}`, async () => {
    const app = harness({ shell: true });
    app.state.songs = [song('current', { learned: false })];
    await load(app, 'current', '{}', { learned: false });
    const button = app.nodes.get('markLearned');
    button.click();
    const request = app.requests.at(-1);
    assert.equal(request.url, '/api/songs/current/meta');
    assert.deepEqual(JSON.parse(request.options.body), { learned: true });
    assert.equal(app.state.current.learned, false, 'pending metadata must not change the current song');
    assert.equal(app.state.songs[0].learned, false);
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.equal(button.disabled, true);
    request.resolve(success ? { info: { learned: true } } : { error: 'save failed' }, success);
    await tick();
    assert.equal(app.state.current.learned, success);
    assert.equal(app.state.songs[0].learned, success);
    assert.equal(app.nodes.get('learnedInput').checked, success);
    assert.equal(button.getAttribute('aria-pressed'), String(success));
    assert.equal(button.disabled, false);
    if (!success) assert.match(app.nodes.get('toast').textContent, /save failed/);
  });
}

test('unsupported audio shows its error and never attaches or plays a source', async () => {
  const app = harness();
  await load(app, 'unsupported', '{ play: true }', { audio_playable: false, audio_error: 'Unsupported codec' });
  assert.equal(app.audio.src, '');
  assert.equal(app.audio.playCalls, 0);
  assert.equal(app.evaluate('isPlaybackRequested()'), false);
  assert.equal(app.nodes.get('controls').hidden, true);
  assert.match(app.nodes.get('songAvailability').textContent, /Unsupported codec/);
});
