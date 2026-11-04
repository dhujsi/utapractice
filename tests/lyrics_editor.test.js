const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');

function editorHarness() {
  const listeners = new Map();
  const element = (id) => ({
    value: '', textContent: '', disabled: false, open: false,
    addEventListener(type, handler) { listeners.set(`${id}:${type}`, handler); },
    showModal() { this.open = true; },
    close() { this.open = false; listeners.get(`${id}:close`)?.(); },
  });
  const els = Object.fromEntries(['editLyrics', 'saveLyrics', 'lyricsEditor', 'lyricsDialog', 'editorError'].map((id) => [id, element(id)]));
  const state = { current: null, lyrics: [] };
  const requests = [];
  let renders = 0;
  const context = vm.createContext({
    state, els, document: { addEventListener() {} },
    renderLyrics: () => { renders++; }, showToast() {},
    requestJson: (url, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject })),
  });
  const source = readFileSync('web_static/app.js', 'utf8');
  // Execute the real editor listeners, with DOM and network boundaries controlled.
  vm.runInContext(source.slice(source.indexOf('document.addEventListener("keydown"'), source.indexOf('els.confirmRename?.addEventListener')), context);
  function select(name) {
    state.current = { name, has_lyrics: true, lyrics_type: 'json' };
    state.lyrics = [{ time: 0, original_html: `${name} lyrics` }];
  }
  const click = (id) => listeners.get(`${id}:click`)();
  return { state, els, requests, select, click, get renders() { return renders; } };
}

test('saving an editor opened for A still writes A after playback advances to B', async () => {
  const app = editorHarness();
  app.select('A'); app.click('editLyrics'); app.select('B');
  const save = app.click('saveLyrics');
  assert.equal(app.requests[0].url, '/api/songs/A/lyrics');
  assert.deepEqual(JSON.parse(app.requests[0].options.body), [{ time: 0, original_html: 'A lyrics' }]);
  app.requests[0].resolve({ ok: true }); await save;
  assert.deepEqual(app.state.lyrics, [{ time: 0, original_html: 'B lyrics' }]);
  assert.equal(app.renders, 0);
});

test('a save response for A cannot replace B lyrics after playback advances during the request', async () => {
  const app = editorHarness();
  app.select('A'); app.click('editLyrics');
  const save = app.click('saveLyrics');
  app.select('B');
  app.requests[0].resolve({ ok: true }); await save;
  assert.equal(app.state.current.name, 'B');
  assert.deepEqual(app.state.lyrics, [{ time: 0, original_html: 'B lyrics' }]);
  assert.equal(app.renders, 0);
});

for (const failed of [false, true]) {
  test(`an old save ${failed ? 'failure' : 'success'} leaves a newly opened editor intact`, async () => {
    const app = editorHarness();
    app.select('A'); app.click('editLyrics');
    const save = app.click('saveLyrics');
    app.els.lyricsDialog.close();
    app.select('B'); app.click('editLyrics');
    if (failed) app.requests[0].reject(new Error('old save failed'));
    else app.requests[0].resolve({ ok: true });
    await save;
    assert.equal(app.els.lyricsDialog.open, true);
    assert.equal(app.els.editorError.textContent, '');
    assert.equal(app.els.saveLyrics.disabled, false);
    assert.match(app.els.lyricsEditor.value, /B lyrics/);
  });
}

test('closing the editor discards its target and prevents a stale save action', async () => {
  const app = editorHarness();
  app.select('A'); app.click('editLyrics'); app.els.lyricsDialog.close();
  const save = app.click('saveLyrics');
  assert.equal(app.requests.length, 0);
  await save;
});

test('a current-song save updates lyrics and closes only after the response succeeds', async () => {
  const app = editorHarness();
  app.select('A'); app.click('editLyrics');
  app.els.lyricsEditor.value = '[{"time":2,"original_html":"Edited"}]';
  const save = app.click('saveLyrics');
  assert.equal(app.els.lyricsDialog.open, true);
  assert.equal(app.els.saveLyrics.disabled, true);
  const duplicate = app.click('saveLyrics');
  assert.equal(app.requests.length, 1);
  await duplicate;
  app.requests[0].resolve({ ok: true }); await save;
  assert.equal(JSON.stringify(app.state.lyrics), '[{"time":2,"original_html":"Edited"}]');
  assert.equal(app.renders, 1);
  assert.equal(app.els.lyricsDialog.open, false);
});

test('a failed save keeps the draft available for retry', async () => {
  const app = editorHarness();
  app.select('A'); app.click('editLyrics');
  const save = app.click('saveLyrics');
  app.requests[0].reject(new Error('connection lost')); await save;
  assert.equal(app.els.lyricsDialog.open, true);
  assert.match(app.els.editorError.textContent, /connection lost/);
  assert.equal(app.els.saveLyrics.disabled, false);
  const retry = app.click('saveLyrics');
  assert.equal(app.requests[1].url, '/api/songs/A/lyrics');
  app.requests[1].resolve({ ok: true }); await retry;
  assert.equal(app.els.lyricsDialog.open, false);
});

test('invalid JSON stays editable without making a save request', async () => {
  const app = editorHarness();
  app.select('A'); app.click('editLyrics');
  app.els.lyricsEditor.value = '{';
  await app.click('saveLyrics');
  assert.equal(app.requests.length, 0);
  assert.equal(app.els.lyricsDialog.open, true);
  assert.equal(app.els.saveLyrics.disabled, false);
  assert.ok(app.els.editorError.textContent);
});
