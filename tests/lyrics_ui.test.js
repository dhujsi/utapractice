const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function downloadPreviewHarness() {
  const nodes = new Map();
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', checked: false, hidden: false, disabled: false, textContent: '', dataset: {},
      listeners: new Map(), children: [],
      addEventListener(event, handler) { this.listeners.set(event, handler); },
      replaceChildren(...items) { this.children = items; },
      append(...items) { this.children.push(...items); },
      scrollIntoView() {},
    });
    return nodes.get(id);
  }
  const download = deferred();
  const fromSong = deferred();
  const fromSongStarted = deferred();
  const messages = [];
  const rendered = [];
  const workspace = {
    song_name: 'downloaded A', artist: 'artist A',
    original_lrc: '[00:00]君', translation_lrc: '', roman_lrc: '[00:00]kimi',
    line_rows: [{ time: 0, original: '君', translation: '', roman: 'kimi' }],
  };
  const els = Object.fromEntries([
    'workspaceSongName', 'workspaceArtist', 'workspaceEditorSong',
    'workspaceOriginalLrc', 'workspaceTranslationLrc', 'workspaceRomanLrc',
  ].map((id) => [id, element(id)]));
  Object.assign(els, {
    previewReading: { checked: true }, download: {}, search: {}, quality: { value: 'standard' },
    downloadStatus: element('downloadStatus'),
  });
  const context = vm.createContext({
    window: { UtaRuby: require('../web_static/lyrics-ruby.js') },
    document: { getElementById: element, createElement: () => ({ textContent: '' }) },
    state: { results: [{ id: 1, name: 'A', artist: 'artist A' }], selectedId: 1, selectedSong: { id: 1, name: 'A', artist: 'artist A' }, workspace: {} },
    els,
    setResultStatus: (message) => messages.push(message), showToast() {},
    setWorkspaceStatus() {}, renderMergedRows() {},
    renderGenerated: (lyrics) => rendered.push(lyrics),
    refreshSongsAfterLibraryMutation: async () => {},
    bridgeRequest: (url, options) => {
      assert.equal(url, '/api/netease/download');
      assert.equal(JSON.parse(options.body).id, 1);
      return download.promise;
    },
    requestJson: (url) => {
      assert.equal(url, '/api/lyrics-workspace/downloaded%20A/from-song');
      fromSongStarted.resolve();
      return fromSong.promise;
    },
  });
  // Execute the real modules and the real workspace population function;
  // only the DOM and asynchronous network boundaries are controlled.
  const app = fs.readFileSync('web_static/app.js', 'utf8');
  vm.runInContext(app.slice(app.indexOf('function populateWorkspace('), app.indexOf('function renderPreview(')), context);
  vm.runInContext(fs.readFileSync('web_static/lyrics-ui.js', 'utf8'), context);
  const netease = fs.readFileSync('web_static/netease.js', 'utf8');
  vm.runInContext(netease.slice(netease.indexOf('  function setDownloadStatus('), netease.indexOf('  function setNoScanStatus(')), context);
  vm.runInContext(netease.slice(netease.indexOf('  async function downloadSelected()'), netease.indexOf('  function setPlaylistStatus(')), context);

  function editDraft() {
    els.workspaceSongName.value = 'B';
    els.workspaceOriginalLrc.value = 'new manual lyrics';
    els.workspaceOriginalLrc.listeners.get('input')();
  }
  return {
    els, element, messages, rendered, editDraft,
    start: () => context.downloadSelected(),
    finishDownload: () => download.resolve({ song_name: workspace.song_name, lyrics_saved: true, original_lrc: workspace.original_lrc }),
    fromSongStarted: fromSongStarted.promise,
    finishFromSong: () => fromSong.resolve(workspace),
  };
}

test('unchanged editor receives the downloaded song local-reading preview', async () => {
  const app = downloadPreviewHarness();
  const pending = app.start();
  app.finishDownload();
  await app.fromSongStarted;
  app.finishFromSong();
  await pending;
  assert.equal(app.els.workspaceSongName.value, 'downloaded A');
  assert.equal(app.els.workspaceOriginalLrc.value, '[00:00]君');
  assert.equal(app.element('applyLocalRuby').hidden, false);
  assert.equal(app.element('applyLocalRuby').disabled, false);
  assert.match(app.rendered.at(-1)[0].original_html, /<ruby>君<rt>きみ<\/rt><\/ruby>/);
});

for (const phase of ['download', 'from-song']) {
  test(`editing during ${phase} keeps the new draft when an old local-reading preview returns`, async () => {
    const app = downloadPreviewHarness();
    const pending = app.start();
    if (phase === 'download') app.editDraft();
    app.finishDownload();
    await app.fromSongStarted;
    if (phase === 'from-song') app.editDraft();
    app.finishFromSong();
    await pending;
    assert.equal(app.els.workspaceSongName.value, 'B');
    assert.equal(app.els.workspaceOriginalLrc.value, 'new manual lyrics');
    assert.equal(app.rendered.length, 0);
    assert.equal(app.element('applyLocalRuby').hidden, true);
    assert.equal(app.els.download.disabled, false);
    assert.equal(app.els.search.disabled, false);
  });
}
