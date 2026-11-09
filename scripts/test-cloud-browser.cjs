/* Isolated frontend contract tests: every request is intercepted before navigation. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const song = (id, title = id) => ({ id, type: 'music', title, subtitle: 'QA Artist', cover: '', song: { id, name: title, artist: 'QA Artist', album: 'QA Album', duration: 120000 } });
const playlist = (id, owned = true) => ({ id, type: 'playlist', title: 'QA Playlist ' + id, subtitle: 'QA Creator', cover: '', count: 2, owned });
const pageData = (items, offset = 0, more = false) => ({ items, songs: items.map((x) => x.song).filter(Boolean), total: 3, offset, limit: 20, more });
const local = [{ name: 'qa-local', title: 'QA Local', artist: 'QA Artist', album: 'QA Album', has_audio: false, audio_playable: false, has_lyrics: true, lyrics: [{ time: 0, original: 'QA lyric', translation: '' }] }];
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : fs.existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}) });
  let failed = 0;
  async function test(name, run) {
    const context = await browser.newContext({ viewport: { width: 360, height: 760 }, reducedMotion: 'reduce' });
    context.setDefaultTimeout(2500);
    const errors = [], writes = [];
    const fixture = { account: { connected: true, profile: { nickname: 'QA Account' }, ...pageData([playlist('one'), playlist('two', false)]) }, search: (url) => pageData([song(url.searchParams.get('q'))]), detail: (url) => ({ kind: url.searchParams.get('kind'), id: url.searchParams.get('id'), title: 'QA Detail ' + url.searchParams.get('id'), subtitle: 'QA Artist', cover: '', description: 'QA fixture', ...pageData([song('selected')]) }) };
    await context.route('**/*', async (route) => {
      const request = route.request(), url = new URL(request.url());
      let result;
      if (url.pathname.startsWith('/api/')) {
        if (request.method() !== 'GET') writes.push({ path: url.pathname, body: request.postDataJSON() });
        if (url.pathname === '/api/songs') result = local;
        else if (url.pathname.startsWith('/api/songs/')) result = local[0];
        else if (url.pathname === '/api/convert-jobs') result = [];
        else if (url.pathname === '/api/lyrics-search') result = fixture.lyrics ? await fixture.lyrics(request.postDataJSON()) : { results: [], errors: {} };
        else if (url.pathname === '/api/netease/account/playlists') result = typeof fixture.account === 'function' ? await fixture.account(url) : fixture.account;
        else if (url.pathname === '/api/netease/search') result = await fixture.search(url);
        else if (url.pathname === '/api/netease/catalog/detail') result = await fixture.detail(url);
        else if (url.pathname === '/api/netease/download') result = { error: 'QA download unavailable', _status: 403 };
        else result = {};
        await route.fulfill({ status: result._status || 200, json: result }); return;
      }
      const file = url.pathname === '/' ? path.join(root, 'templates/index.html') : path.join(root, url.pathname);
      if (!file.startsWith(root + '/') || !fs.existsSync(file) || !fs.statSync(file).isFile()) { await route.fulfill({ status: 404, body: '' }); return; }
      const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' }[path.extname(file)] || 'text/plain';
      await route.fulfill({ body: fs.readFileSync(file), contentType: mime });
    });
    const page = await context.newPage(); page.on('pageerror', (error) => errors.push(error.message));
    try { await page.goto('http://qa.invalid/'); await page.waitForFunction(() => document.getElementById('miniTitle').textContent === 'QA Local'); await run({ page, fixture, writes }); assert.deepEqual(errors, []); console.log('PASS ' + name); }
    catch (error) { failed++; console.error('FAIL ' + name + ': ' + error.message); }
    finally { await context.close(); }
  }
  await test('root prompts and standalone import removed; local detail retains filters, rows and repair', async ({ page }) => {
    assert.equal(await page.locator('.root-prompt').count(), 0);
    for (const route of ['mine', 'search', 'library']) {
      await page.evaluate((route) => window.UtaShell.navigate(route), route);
      assert.equal(await page.locator('[data-open="import"]:visible, #openImport:visible, #openPlaylistTools:visible').count(), 0);
    }
    assert.equal(await page.locator('#bottomNav').isVisible(), false);
    assert.equal(await page.locator('.library-item .song-cover').isVisible(), true, 'local playlist rows must retain visible 44px artwork');
    await page.locator('#libraryFilterToggle').click();
    await page.locator('#librarySearchInput').fill('absent'); assert.equal(await page.locator('.library-item').count(), 0);
    await page.locator('#clearLibraryFilters').click(); assert.equal(await page.locator('.library-item').count(), 1);
    await page.locator('.library-item-main').click(); assert.equal(await page.locator('#lyricsStage').isVisible(), true);
  });
  await test('latest query/category wins and pagination deduplicates', async ({ page, fixture }) => {
    let oldDone = false;
    fixture.search = async (url) => { const q = url.searchParams.get('q'), offset = Number(url.searchParams.get('offset')); if (q === 'old') { await pause(250); oldDone = true; return pageData([song('stale')]); } return offset ? pageData([playlist('one'), playlist('three')], 20) : pageData(url.searchParams.get('kind') === 'playlist' ? [playlist('one')] : [song('new')], 0, true); };
    await page.evaluate(() => window.UtaShell.navigate('search'));
    await page.locator('#searchQueryInput').fill('old'); await page.locator('#searchLyrics').click();
    await page.locator('#searchQueryInput').fill('new'); await page.locator('#searchLyrics').click();
    await page.locator('[data-search-tab="playlist"]').click();
    await page.waitForSelector('#catalogResults [data-catalog-id="one"]');
    const tabs = await page.locator('.search-tabs').boundingBox();
    assert.equal(tabs.y, 47); assert.equal(tabs.height, 28);
    const firstArt = await page.locator('#catalogResults .catalog-cover').first().boundingBox();
    assert.equal(firstArt.x, 16); assert.equal(firstArt.height, 48); assert.equal(Math.round(firstArt.y), 89);
    while (!oldDone) await pause(20); await pause(30);
    assert.equal(await page.locator('#catalogResults [data-catalog-id="stale"]').count(), 0);
    await page.locator('#catalogSearchMore').click(); await page.waitForSelector('#catalogResults [data-catalog-id="three"]');
    assert.equal(await page.locator('#catalogResults [data-catalog-id="one"]').count(), 1);
    assert.equal(await page.locator('#catalogSearchMore').isVisible(), false);
  });
  await test('account errors differ from empty/disconnected and retry restores readonly owned groups', async ({ page, fixture, writes }) => {
    fixture.account = { connected: false, items: [] };
    await page.locator('[data-page="mine"]').last().click(); await page.waitForFunction(() => document.getElementById('accountStatus').dataset.state === 'disconnected');
    fixture.account = { error: 'QA network unavailable', code: 'upstream_unavailable', _status: 502 };
    await page.locator('#accountRetry').click(); await page.waitForFunction(() => document.getElementById('accountStatus').dataset.state === 'error');
    assert.match(await page.locator('#accountStatus').textContent(), /QA network/);
    fixture.account = { connected: true, profile: {}, ...pageData([]) };
    await page.locator('#accountRetry').click(); await page.waitForFunction(() => document.getElementById('accountStatus').dataset.state === 'empty');
    fixture.account = { connected: true, profile: {}, ...pageData([playlist('one'), playlist('two', false)]) };
    await page.locator('#accountRetry').click(); await page.waitForSelector('#accountPlaylists [data-catalog-id="one"]');
    await page.locator('[data-account-filter="collected"]').click(); assert.equal(await page.locator('#accountPlaylists [data-catalog-id="one"]').count(), 0); assert.equal(await page.locator('#accountPlaylists [data-catalog-id="two"]').count(), 1);
    assert.deepEqual(writes, []);
  });
  await test('detail race, Back/Forward and refresh retain identity without selecting a local track', async ({ page, fixture }) => {
    fixture.detail = async (url) => { const id = url.searchParams.get('id'); if (id === 'one') await pause(160); return { kind: 'playlist', id, title: 'QA Detail ' + id, ...pageData([song(id)]) }; };
    await page.evaluate(() => window.UtaShell.navigate('mine')); await page.waitForSelector('#accountPlaylists [data-catalog-id="one"]');
    await page.locator('#accountPlaylists [data-catalog-id="one"]').click();
    await page.evaluate(() => window.UtaCloud.open({ type: 'playlist', id: 'two' }));
    await page.waitForFunction(() => document.getElementById('catalogTitle').textContent === 'QA Detail two'); await pause(200);
    assert.equal(await page.locator('#catalogTitle').textContent(), 'QA Detail two'); assert.equal(await page.locator('#miniTitle').textContent(), 'QA Local');
    await page.locator('#catalogBack').click(); await page.waitForFunction(() => document.getElementById('catalogTitle').textContent === 'QA Detail one');
    await page.locator('#catalogBack').click(); await page.waitForSelector('#mineView:visible');
    await page.goForward(); await page.waitForSelector('#catalogView:visible'); await page.reload(); await page.waitForFunction(() => document.getElementById('catalogTitle').textContent === 'QA Detail one');
  });
  await test('selected song download keeps captured target when query changes', async ({ page, writes }) => {
    await page.evaluate(() => window.UtaShell.navigate('search')); await page.locator('#searchQueryInput').fill('chosen'); await page.locator('#searchLyrics').click(); await page.waitForSelector('#neteaseResults .netease-result'); await page.locator('#neteaseResults .netease-result').click();
    await page.evaluate(() => window.searchNeteaseSongs('replacement')); await page.locator('#neteaseDownload').click();
    await page.waitForFunction(() => document.getElementById('downloadStatus').textContent.includes('QA download unavailable'));
    assert.equal(writes.find((x) => x.path === '/api/netease/download').body.id, 'chosen'); assert.equal(await page.locator('#neteaseDownload').isEnabled(), true);
  });
  await test('320/360/390 layout has bounded rows, correct playlist anchors and sticky collapse', async ({ page, fixture }) => {
    await page.evaluate(() => { window.__appearances = []; window.UtaPracticeAndroid = { setPageAppearance: (page) => window.__appearances.push(page) }; });
    fixture.detail = () => ({ kind: 'playlist', id: 'long', title: 'QA Long Playlist', ...pageData(Array.from({ length: 30 }, (_, i) => song('song-' + i, 'A long QA title '.repeat(8)))) });
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 760 }); await page.evaluate(() => window.UtaCloud.open({ type: 'playlist', id: 'long' })); await page.waitForSelector('#catalogItems .catalog-item');
      assert.equal(await page.locator('#catalogQueue use').getAttribute('href'), '#i-more');
      assert.equal(await page.locator('#catalogQueue .icon').evaluate((icon) => getComputedStyle(icon).transform), 'matrix(0, 1, -1, 0, 0, 0)');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const box = await page.locator('#catalogItems .catalog-cover').first().boundingBox(); assert.equal(box.width, 44); assert.equal(Math.round(box.y), 323);
      await page.evaluate(() => window.scrollTo(0, 350)); await pause(100);
      const bar = await page.locator('#catalogView .playlist-toolbar').boundingBox(); assert.equal(Math.round(bar.y), 44);
      assert.equal(await page.evaluate(() => window.__appearances.at(-1)), 'playlist-collapsed');
      await page.evaluate(() => window.UtaShell.navigate('mine'));
      await page.waitForSelector('#mineView:visible');
      assert.equal(await page.evaluate(() => window.__appearances.at(-1)), 'mine', 'leaving a collapsed playlist must restore the destination system bars');
      await page.evaluate(() => window.UtaCloud.open({ type: 'playlist', id: 'long' }));
      await page.waitForSelector('#catalogItems .catalog-item');
    }
    if (process.env.SCREENSHOT_DIR) { fs.mkdirSync(process.env.SCREENSHOT_DIR, { recursive: true }); await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'qa-cloud-detail.png') }); }
  });

  await test('music network failures stay visible alongside lyric results; stale lyric responses cannot replace current query', async ({ page, fixture }) => {
    fixture.search = () => ({ error: 'QA music failed', _status: 502 });
    let oldDone = false;
    fixture.lyrics = async (body) => { if (body.song_name === 'old') { await pause(220); oldDone = true; } return { results: [{ id: body.song_name, title: body.song_name, artist: 'QA', provider: 'netease' }], errors: {} }; };
    await page.evaluate(() => window.UtaShell.navigate('search'));
    await page.locator('#searchQueryInput').fill('old'); await page.locator('#searchLyrics').click();
    await page.locator('#searchQueryInput').fill('new'); await page.locator('#searchLyrics').click();
    await page.waitForSelector('#searchResults .search-result');
    while (!oldDone) await pause(20); await pause(30);
    assert.match(await page.locator('#searchResults').textContent(), /new/); assert.doesNotMatch(await page.locator('#searchResults').textContent(), /old/);
    assert.equal(await page.locator('#neteaseResultStatus').isVisible(), true, 'music error must not be hidden by successful lyric results');
    assert.match(await page.locator('#neteaseResultStatus').textContent(), /QA music failed/);
    fixture.search = () => pageData([]); await page.locator('#catalogSearchRetry').click();
    await page.waitForFunction(() => document.getElementById('neteaseResultStatus').textContent.includes('没有找到结果'));
  });
  await test('account/detail pages deduplicate, surface retry errors and selected detail song downloads explicitly', async ({ page, fixture, writes }) => {
    fixture.account = (url) => ({ connected: true, profile: {}, ...pageData(Number(url.searchParams.get('offset')) ? [playlist('one'), playlist('two')] : [playlist('one')], Number(url.searchParams.get('offset')), !Number(url.searchParams.get('offset'))) });
    fixture.detail = () => ({ error: 'QA detail unavailable', _status: 403 });
    await page.evaluate(() => window.UtaShell.navigate('mine')); await page.waitForSelector('#accountPlaylists [data-catalog-id="one"]');
    await page.locator('#accountMore').click(); await page.waitForSelector('#accountPlaylists [data-catalog-id="two"]'); assert.equal(await page.locator('#accountPlaylists [data-catalog-id="one"]').count(), 1);
    await page.locator('#accountPlaylists [data-catalog-id="one"]').click(); await page.waitForSelector('#catalogRetry:visible'); assert.match(await page.locator('#catalogStatus').textContent(), /QA detail unavailable/);
    fixture.detail = (url) => ({ kind: 'playlist', id: 'one', title: 'QA Detail', ...pageData(Number(url.searchParams.get('offset')) ? [song('selected'), song('next')] : [song('selected')], Number(url.searchParams.get('offset')), !Number(url.searchParams.get('offset'))) });
    await page.locator('#catalogRetry').click(); await page.waitForSelector('#catalogItems [data-catalog-id="selected"]'); await page.locator('#catalogMore').click(); await page.waitForSelector('#catalogItems [data-catalog-id="next"]');
    assert.equal(await page.locator('#catalogItems [data-catalog-id="selected"]').count(), 1); assert.deepEqual(writes, []);
    await page.locator('#catalogItems [data-catalog-id="selected"]').click(); await page.evaluate(() => window.searchNeteaseSongs('different'));
    await page.locator('#neteaseDownload').click(); await page.waitForFunction(() => document.getElementById('downloadStatus').textContent.includes('QA download unavailable'));
    assert.equal(writes.find((x) => x.path === '/api/netease/download').body.id, 'selected');
  });
  await browser.close(); if (failed) process.exitCode = 1;
})().catch((error) => { console.error(error); process.exitCode = 1; });
