/* Reproducible browser regression against a disposable Flask library. No user data is touched. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const net = require("node:net");
const { chromium } = require("playwright");
async function clickRoot(page, name) {
  if (await page.locator("#libraryView").isVisible()) {
    await page.locator("#libraryBack").click();
    await page.waitForSelector("#mineView:visible");
  }
  await page.locator(`#bottomNav [data-page="${name}"]`).click();
}

const root = path.resolve(__dirname, "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "uta-browser-"));
const python = process.env.UTA_PYTHON || (fs.existsSync(path.join(root, ".venv/bin/python")) ? path.join(root, ".venv/bin/python") : "python3");
let server;
let browser;
const checks = [];
const pass = (label) => { checks.push(label); console.log(`PASS ${label}`); };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function availablePort() {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on("error", reject);
    socket.listen(0, "127.0.0.1", () => { const port = socket.address().port; socket.close(() => resolve(port)); });
  });
}

(async () => {
  const fixture = spawnSync(python, ["-c", `
import json, pathlib, sys, wave
p = pathlib.Path(sys.argv[1]) / 'songs'
p.mkdir(parents=True)
for key, title, audio in [('alpha','晨间练习',True),('beta','夜色中的歌',True),('lyrics','只有歌词的歌曲',False)]:
    doc = {'schema_version':1,'title':title,'artists':['测试歌手'],'album':'回归测试','lyrics':[{'time':i*3,'original_html':'第 '+str(i+1)+' 句歌词','translation':'一起练习这一句'} for i in range(10)]}
    if key == 'alpha':
        doc['lyrics'][0]['original_html'] = '<ruby>君<rt>きみ</rt></ruby>と歩く遠い空の下、何度でも歌を口ずさむ。' * 3
        doc['lyrics'][0]['translation'] = '在遥远的天空下与你一起走过，让这首歌慢慢留在心里。' * 2
    (p / (key+'.json')).write_text(json.dumps(doc,ensure_ascii=False),encoding='utf8')
    if audio:
        with wave.open(str(p / (key+'.wav')),'wb') as w:
            w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(bytes(8000*2*30))
`, data], { encoding: "utf8" });
  assert.equal(fixture.status, 0, fixture.stderr);
  const port = await availablePort();
  const url = `http://127.0.0.1:${port}`;
  server = spawn(python, ["-c", `from web_app import app; app.run(host='127.0.0.1',port=${port},threaded=True,use_reloader=False)`], {
    cwd: root, env: { ...process.env, DATA_DIR: data, NETEASE_BRIDGE_BASE: "http://127.0.0.1:9" }, stdio: ["ignore", "pipe", "pipe"],
  });
  let serverLog = "";
  server.stderr.on("data", (chunk) => { serverLog = (serverLog + chunk).slice(-4000); });
  let started = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode != null) throw new Error(`Flask failed: ${serverLog}`);
    try { if ((await fetch(`${url}/api/songs`)).ok) { started = true; break; } } catch {}
    await wait(100);
  }
  assert.ok(started, `Flask startup timed out: ${serverLog}`);
  const launch = { headless: true };
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) launch.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  else if (fs.existsSync("/usr/bin/google-chrome")) launch.channel = "chrome";
  browser = await chromium.launch(launch);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });
  context.setDefaultTimeout(10000);
  context.setDefaultNavigationTimeout(15000);
  // The optional online bridge is not part of this local-player suite.
  await context.route("**/api/netease/**", (route) => route.fulfill({ json: { connected: false, tracks: [], jobs: [], error: "测试环境未连接网易云" } }));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById("miniTitle").textContent === "晨间练习");
  {
    assert.equal(await page.locator("#appShell").getAttribute("data-page"), "home", "fresh launch must open the actual home root");
    assert.equal(await page.locator("#homeView").isVisible(), true);
    assert.deepEqual(await page.locator("#bottomNav button").allTextContents(), ["首页", "搜索", "我的"]);
    await clickRoot(page, "mine");
    assert.equal(await page.locator("#mineView").isVisible(), true);
    await page.locator("#mineLocal").click();
    assert.equal(await page.locator("#libraryView").isVisible(), true);
    await page.locator("#libraryBack").click();
    await page.waitForSelector("#mineView:visible");
    await page.locator("#mineLocal").click();
    pass("home, mine and local library are distinct reachable routes");
  }
  await page.waitForSelector(".library-item");
  await page.waitForFunction(() => document.getElementById("miniTitle").textContent === "晨间练习");
  assert.equal(await page.locator(".library-item").count(), 3);
  assert.equal(await page.locator("#audio").count(), 1);
  assert.equal(await page.locator("#playerView").isVisible(), false);
  assert.equal(await page.locator("#bottomNav").isVisible(), false);
  pass("mobile library uses real API data and one shared audio element");
  await page.locator("#libraryFilterToggle").click();
  await page.locator("#librarySearchInput").fill("夜色");
  assert.equal(await page.locator(".library-item").count(), 1);
  await page.locator("#librarySearchInput").fill("");
  await page.locator('.library-item-main[aria-label*="晨间练习"]').click();
  await page.waitForFunction(() => !document.getElementById("audio").paused && document.getElementById("audio").duration > 0);
  assert.equal(await page.locator("#playerView").isVisible(), true);
  assert.equal(await page.locator("#bottomNav").isVisible(), false);
  pass("song selection starts actual audio and opens full player");
  await page.locator("#playButton").click();
  await page.waitForFunction(() => document.getElementById("audio").paused);
  await page.locator("#playerTimeline").focus();
  await page.keyboard.press("Home");
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  assert.ok(await page.locator("#audio").evaluate((audio) => audio.currentTime > 0 && audio.paused));
  pass("keyboard seek updates time without resuming paused audio");
  assert.equal(await page.locator("#lyricsStage").isVisible(), true, "selecting a track opens lyrics directly");
  assert.equal(await page.locator("#playerStageTabs").count(), 0, "player has no separate record/lyrics mode");
  assert.equal(await page.locator("#playerView #markLearned").count(), 0, "learning state is a secondary song action");
  assert.equal(await page.locator("#lyricsStage").isVisible(), true);
  await page.locator("#playerInfo").click();
  assert.equal(await page.locator("#songInfoDialog").isVisible(), true);
  assert.equal(await page.locator("#infoSongTitle").textContent(), "晨间练习");
  await page.locator("#closeSongInfo").click();
  await page.locator("#togglePlayerRuby").click();
  assert.equal(await page.locator("#rubyToggle").isChecked(), false);
  await page.locator("#togglePlayerRuby").click();
  assert.equal(await page.locator("#rubyToggle").isChecked(), true);
  await page.locator("#playerPitch").click();
  assert.equal(await page.locator("#practiceSettingsDialog").isVisible(), true);
  assert.equal(await page.locator("#keyField").getAttribute("open"), "");
  await page.locator("#closePracticeSettings").click();
  pass("player footer opens real metadata and pitch controls; lyric icon toggles ruby");
  await page.locator(".lyric-line").nth(2).focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.getElementById("audio").currentTime >= 6 && !document.getElementById("audio").paused).catch(async (error) => {
    console.log("Lyric seek diagnostics", await page.evaluate(() => ({
      focus: document.activeElement.id || document.activeElement.tagName, dialogs: Array.from(document.querySelectorAll("dialog[open]")).map((d) => d.id),
      currentTime: document.getElementById("audio").currentTime, paused: document.getElementById("audio").paused,
      mediaError: document.getElementById("audio").error?.code,
    })));
    throw error;
  });
  pass("lyrics are keyboard-accessible and seek to their timestamp");
  await page.locator("#playerBack").click();
  await page.waitForSelector("#libraryView:visible");
  assert.equal(await page.locator("#miniPlayer").isVisible(), true);
  assert.equal(await page.locator("#audio").evaluate((audio) => audio.paused), false);
  await clickRoot(page, "mine");
  await page.locator("#mineMenu").click();
  assert.equal(await page.locator("#settingsView").isVisible(), true);
  assert.equal(await page.locator("#settingsAiPanel").count(), 1);
  await page.locator("#settingsAiPanel > summary").click();
  assert.equal(await page.locator("#settingsHeading").textContent(), "AI 服务设置");
  assert.equal(await page.locator("#settingsNeteasePanel").isVisible(), false);
  assert.equal(await page.locator("#aiSettingsForm").isVisible(), true);
  await page.locator("#settingsBack").click();
  await page.waitForFunction(() => document.getElementById("settingsHeading").textContent === "设置");
  assert.equal(await page.locator("#settingsNeteasePanel").isVisible(), true);
  await page.goForward();
  await page.waitForFunction(() => document.getElementById("settingsHeading").textContent === "AI 服务设置");
  await page.locator("#settingsBack").click();
  await page.waitForFunction(() => document.getElementById("settingsHeading").textContent === "设置");
  await page.locator("#settingsBack").click();
  await page.waitForSelector("#mineView:visible");
  await page.locator("#mineLocal").click();
  await page.locator("#miniPlay").click();
  assert.equal(await page.locator("#audio").evaluate((audio) => audio.paused), true);
  pass("playback survives page changes and mini-player controls it");
  await page.locator("#miniQueue").click();
  assert.equal(await page.locator("#queueDialog").isVisible(), true);
  assert.equal(await page.locator(".queue-item").count(), 2);
  await page.locator(".queue-move").nth(1).click();
  assert.match(await page.locator(".queue-item").first().textContent(), /夜色中的歌/);
  assert.equal(await page.locator("#miniTitle").textContent(), "晨间练习");
  await page.locator("#queueReverse").click();
  assert.match(await page.locator(".queue-item").first().textContent(), /晨间练习/);
  pass("queue reorder and reverse change sequence without switching the current song");
  await page.locator("#clearQueue").click();
  assert.equal(await page.locator("#confirmDialog").isVisible(), true);
  await page.evaluate(() => window.UtaShell.handleBack());
  assert.equal(await page.locator("#confirmDialog").isVisible(), false);
  assert.equal(await page.locator("#queueDialog").isVisible(), true, "Back must close the confirmation before its parent queue");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#queueDialog").isVisible(), false);
  await clickRoot(page, "mine");
  await page.locator("#mineLocal").click();
  assert.equal(await page.locator("#openImport:visible").count(), 0);
  await page.evaluate(() => { setImportPanel("audio"); document.getElementById("importDialog").showModal(); });
  assert.equal(await page.locator("#importDialog").isVisible(), true);
  assert.equal(await page.locator("#audioUploadInput").isVisible(), true);
  await page.locator("#addLyricsButton").click();
  assert.equal(await page.locator("#lyricsUploadInput").isVisible(), true);
  await page.locator("#closeImport").click();
  pass("queue and import sheets open, switch and dismiss correctly");
  await page.locator("#miniOpen").click();
  await page.locator("#openPracticeSettings").click();
  await page.locator("#learnedInput").check();
  await page.waitForFunction(() => document.getElementById("markLearned").getAttribute("aria-pressed") === "true");
  await page.locator("#closePracticeSettings").click();
  await page.locator("#openQueue").click();
  await page.goBack();
  assert.equal(await page.locator("#queueDialog").isVisible(), false);
  assert.equal(await page.locator("#libraryView").isVisible(), true);
  pass("metadata updates reach paused player and browser Back closes its sheet");
  await page.locator('.library-item[data-song-name="beta"] .library-item-more').click();
  await page.locator("#markLearned").click();
  await page.waitForSelector('.library-item[data-song-name="beta"] .song-badge');
  assert.equal(await page.locator('.library-item[data-song-name="alpha"] .song-badge').count(), 1, "marking another song must preserve the current song's state");
  assert.equal(await page.locator("#miniTitle").textContent(), "晨间练习");
  assert.equal(await page.locator("#audio").evaluate((a) => a.paused), true);
  await page.keyboard.press("Escape");
  pass("song menu updates its own learning state without switching the current track");
  await page.locator('.library-item[data-song-name="beta"] .library-item-more').click();
  await page.locator("#menuPlayNext").click();
  await page.locator("#miniOpen").click();
  await page.locator("#nextTrack").click();
  await page.waitForFunction(() => document.getElementById("playerTitle").textContent === "夜色中的歌");
  await page.locator("#playButton").click();
  await page.waitForFunction(() => document.getElementById("audio").paused);
  pass("song action menu queues next track and next transport selects it");
  await page.locator("#playerTimeline").focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  const position = await page.locator("#audio").evaluate((audio) => audio.currentTime);
  await page.reload();
  await page.waitForFunction(() => document.getElementById("miniTitle").textContent === "夜色中的歌" && document.getElementById("audio").readyState >= 1);
  assert.equal(await page.locator("#audio").evaluate((audio) => audio.paused), true);
  assert.ok(Math.abs(await page.locator("#audio").evaluate((audio) => audio.currentTime) - position) < 0.5);
  pass("reload restores track and position while remaining paused");
  await clickRoot(page, "mine");
  await page.locator("#mineLocal").click();
  await page.locator("#miniOpen").click();
  assert.equal(await page.evaluate(() => window.UtaShell.handleBack()), true);
  await page.waitForSelector("#libraryView:visible");
  await page.locator("#miniOpen").click();
  await page.locator("#playerBack").click();
  await page.waitForSelector("#libraryView:visible");
  await clickRoot(page, "home");
  assert.equal(await page.evaluate(() => window.UtaShell.handleBack()), false);
  await clickRoot(page, "mine");
  await page.locator("#mineLocal").click();
  pass("Android Back and player Back share history without reopening stale pages");
  await page.locator('.library-item[data-song-name="beta"] .library-item-more').click();
  await page.locator("#menuRename").click();
  await page.locator("#renameSongInput").fill("beta-renamed");
  await page.locator("#confirmRename").click();
  await page.waitForFunction(() => document.getElementById("songSelect").value === "beta-renamed");
  await page.waitForFunction(() => document.getElementById("audio").readyState >= 1);
  const renamed = await page.evaluate(() => JSON.parse(localStorage.getItem("utapractice.player.v1")));
  assert.deepEqual(renamed.queue, ["alpha", "beta-renamed"]);
  assert.equal(renamed.name, "beta-renamed");
  assert.ok(Math.abs(await page.locator("#audio").evaluate((audio) => audio.currentTime) - position) < 0.5);
  assert.equal(await page.locator("#audio").evaluate((audio) => audio.paused), true);
  pass("renaming the current song preserves queue position and paused playback position");
  let lyricRoutes = [];
  let allLyricsRequested;
  const lyricsRequested = new Promise((resolve) => { allLyricsRequested = resolve; });
  await page.route("**/api/songs/lyrics", (route) => { lyricRoutes.push(route); if (lyricRoutes.length === 2) allLyricsRequested(); });
  await page.evaluate(() => { window.testSongLoads = [window.UtaShell.selectSong("lyrics"), window.UtaShell.selectSong("lyrics")]; });
  await Promise.race([lyricsRequested, wait(10000).then(() => { throw new Error("Concurrent song requests were not issued"); })]);
  await page.locator("#audio").evaluate((audio) => audio.dispatchEvent(new Event("ended")));
  await lyricRoutes[0].continue();
  await page.evaluate(() => window.testSongLoads[0]);
  assert.equal(await page.locator("#playerView").getAttribute("aria-busy"), "true");
  await lyricRoutes[1].continue();
  await page.evaluate(() => window.testSongLoads[1]);
  await page.unroute("**/api/songs/lyrics");
  assert.equal(await page.locator("#playButton").isEnabled(), false);
  assert.equal(await page.locator("#lyricsStage").isVisible(), true);
  pass("same-name selections and old audio endings retain newest loading state and lyrics-only view");
  await page.locator("#playerBack").click();
  for (const size of [{ width: 320, height: 568 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `horizontal overflow at ${size.width}`);
  }
  pass("library has no horizontal overflow at 320, 768 and 1440 pixels");
  await page.setViewportSize({ width: 390, height: 844 });
  // Seed after the outgoing document's pagehide persistence, before the new app starts.
  await page.addInitScript(() => localStorage.setItem("utapractice.player.v1", JSON.stringify({ name: "alpha", time: 12, rate: 0.8, queue: [], stage: "record", mode: "sequence" })));
  let audioRoute;
  let audioRequested;
  const pendingAudio = new Promise((resolve) => { audioRequested = resolve; });
  await page.route("**/api/songs/alpha/audio?*", (route) => { audioRoute = route; audioRequested(); });
  await page.reload({ waitUntil: "domcontentloaded" });
  await Promise.race([pendingAudio, wait(10000).then(() => { throw new Error("Restored audio was not requested"); })]);
  await page.waitForFunction(() => document.getElementById("miniTitle").textContent === "晨间练习");
  await page.locator("#miniQueue").click();
  assert.equal(await page.locator(".queue-item").count(), 0);
  await page.keyboard.press("Escape");
  await page.locator("#miniOpen").click();
  await page.locator("#playMode").click();
  const savedPending = await page.evaluate(() => JSON.parse(localStorage.getItem("utapractice.player.v1")));
  assert.equal(savedPending.time, 12);
  assert.equal(savedPending.rate, 0.8);
  assert.deepEqual(savedPending.queue, []);
  await audioRoute.continue();
  await page.unroute("**/api/songs/alpha/audio?*");
  await page.waitForFunction(() => document.getElementById("audio").readyState >= 1);
  pass("empty queues and pending metadata time/rate survive session restoration");
  await page.locator("#playerBack").click();
  const screenshotDir = process.env.UTA_SCREENSHOT_DIR;
  if (screenshotDir) { fs.mkdirSync(screenshotDir, { recursive: true }); await page.screenshot({ path: path.join(screenshotDir, "mobile-library.png") }); }
  assert.deepEqual(errors, []);
  pass("no uncaught browser errors");
  const readingPage = await context.newPage();
  readingPage.on("pageerror", (error) => errors.push(error.message));
  const aiRequests = [];
  readingPage.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/api/convert-jobs")) aiRequests.push(request.url()); });
  await readingPage.goto(url);
  await readingPage.waitForSelector("#homeView:visible");
  await clickRoot(readingPage, "search");
  assert.equal(await readingPage.locator("#searchDiscovery").isVisible(), true);
  assert.equal(await readingPage.locator(".search-tabs").isVisible(), false);
  assert.equal(await readingPage.locator("#searchFilterRow").isVisible(), false);
  await readingPage.locator("#openSearchTools").click();
  await readingPage.locator("#openLyricsWorkshop").click();
  await readingPage.locator("#workspaceSongName").fill("local-ruby-example");
  const originals = "[00:00.00]君が好き\n[00:05.00]青い空\n[00:10.00]未来へ";
  await readingPage.locator("#workspaceOriginalLrc").fill(originals);
  await readingPage.locator("#workspaceRomanLrc").fill("[00:00.00]kimi ga suki\n[00:05.00]aoi sora");
  await readingPage.locator("#generateWorkspaceRuby").click();
  await readingPage.waitForFunction(() => document.getElementById("localRubyStatus").textContent.includes("2 行已注音"));
  assert.ok((await readingPage.locator("#generatedPreviewBox ruby rt").allTextContents()).includes("きみ"));
  assert.equal(await readingPage.locator("#localRubyWarnings li").count(), 1);
  assert.equal((await fetch(`${url}/api/songs/local-ruby-example`)).status, 404);
  await readingPage.locator("#workspaceOriginalLrc").fill(originals + "\n");
  assert.equal(await readingPage.locator("#applyLocalRuby").isVisible(), false);
  await readingPage.locator("#generateWorkspaceRuby").click();
  await readingPage.waitForSelector("#applyLocalRuby:visible:enabled");
  await readingPage.locator("#applyLocalRuby").click();
  await readingPage.waitForFunction(() => document.getElementById("localRubyStatus").textContent.startsWith("已应用"));
  const localSong = await (await fetch(`${url}/api/songs/local-ruby-example`)).json();
  assert.equal(localSong.lyrics.length, 3);
  assert.match(localSong.lyrics[0].original_html, /<ruby>君<rt>きみ<\/rt><\/ruby>/);
  assert.equal(localSong.lyrics[2].original_html, "未来へ");
  assert.equal(localSong.lyrics[2].time, 10);
  await readingPage.locator("#previewGenerated").click();
  await readingPage.waitForFunction(() => document.getElementById("workspaceStatus").textContent.includes("已载入当前生成结果"));
  await readingPage.locator("#closeLyricsWorkspace").click();
  await clickRoot(readingPage, "mine");
  await readingPage.locator("#mineLocal").click();
  await readingPage.locator('.library-item[data-song-name="local-ruby-example"] .library-item-more').click();
  await readingPage.locator("#menuAnnotate").click();
  await readingPage.waitForFunction(() => document.getElementById("localRubyStatus").textContent.includes("2 行已注音"));
  if (screenshotDir) {
    await readingPage.locator("#localRubyStatus").scrollIntoViewIfNeeded();
    await readingPage.screenshot({ path: path.join(screenshotDir, "local-reading-preview.png") });
  }
  assert.deepEqual(aiRequests, []);
  assert.deepEqual(errors, []);
  pass("local reading preview and apply preserve uncertain lines, reject edited previews and never submit AI jobs");
  await readingPage.locator("#closeLyricsWorkspace").click();
  const queries = [];
  await readingPage.route(/\/api\/netease\/search\?/, (route) => route.fulfill({ json: { songs: [{ id: "qa-search", name: "独立检索结果", artist: "另一歌手", duration: 180 }] } }));
  await readingPage.route("**/api/lyrics-search", (route) => {
    queries.push(route.request().postDataJSON());
    return route.fulfill({ json: { results: [{ title: "独立检索结果", artist: "另一歌手", provider: "netease", id: "qa-search" }], errors: {} } });
  });
  await readingPage.route("**/api/lyrics-preview", (route) => route.fulfill({ json: { original_lrc: "", line_rows: [] } }));
  await readingPage.locator("#searchQueryInput").fill("独立检索");
  await readingPage.locator("#searchLyrics").click();
  await readingPage.waitForSelector("#searchResults .search-result");
  assert.equal(queries[0].song_name, "独立检索");
  assert.equal(await readingPage.locator("#searchDiscovery").isVisible(), false);
  assert.equal(await readingPage.locator("#bottomNav").isVisible(), false);
  assert.equal(await readingPage.locator("#searchLyricsStatus").textContent(), "");
  assert.equal(await readingPage.locator("#searchSummary").textContent(), "1 条结果");
  assert.equal(await readingPage.locator("#lyricsWorkspaceDialog").isVisible(), false, "search must show results without automatically entering the lyric editor");
  await readingPage.waitForSelector("#neteaseResults .netease-result");
  assert.equal(await readingPage.locator("#downloadOptionsDialog").isVisible(), false, "song search must wait for user selection before opening download options");
  await readingPage.locator('[data-search-tab="music"]').click();
  assert.equal(await readingPage.locator("#lyricSearchPane").isVisible(), false);
  assert.equal(await readingPage.locator("#searchFilterRow").isVisible(), false);
  await readingPage.locator('[data-search-tab="lyrics"]').click();
  assert.equal(await readingPage.locator("#musicSearchPane").isVisible(), false);
  await readingPage.locator("#searchFilters").click();
  await readingPage.locator("#openLyricsWorkshop").click();
  assert.equal(await readingPage.locator("#workspaceSongName").inputValue(), "local-ruby-example", "search query must preserve the lyric draft's title");
  pass("music search uses a separate query, preserves the draft and leaves results visible until selected");
  await readingPage.locator("#closeLyricsWorkspace").click();
  await readingPage.locator('[data-search-tab="music"]').click();
  await readingPage.locator("#neteaseResults .netease-result").click();
  assert.equal(await readingPage.locator("#downloadSongTitle").textContent(), "独立检索结果");
  await readingPage.route("**/api/netease/download", (route) => route.fulfill({ status: 500, json: { error: "下载测试失败，请重试" } }));
  await readingPage.locator("#neteaseDownload").click();
  await readingPage.waitForFunction(() => document.getElementById("neteaseResultStatus").textContent.includes("下载测试失败"));
  assert.equal(await readingPage.locator("#downloadStatus").count(), 1, "download failures need a status inside the open modal");
  assert.equal(await readingPage.locator("#downloadStatus").isVisible(), true);
  assert.match(await readingPage.locator("#downloadStatus").textContent(), /下载测试失败/);
  assert.equal(await readingPage.locator("#neteaseDownload").isEnabled(), true);
  await readingPage.locator("#neteaseDownload").click();
  await readingPage.waitForFunction(() => !document.getElementById("neteaseDownload").disabled);
  assert.match(await readingPage.locator("#downloadStatus").textContent(), /下载测试失败/);
  await readingPage.locator("#closeDownloadOptions").click();
  await readingPage.locator('[data-search-tab="lyrics"]').click();
  await readingPage.locator("#searchResults .search-result").click();
  await readingPage.waitForSelector("#lyricsWorkspaceDialog:visible");
  assert.equal(await readingPage.locator("#workspaceSongName").inputValue(), "独立检索结果");
  await readingPage.locator("#closeLyricsWorkspace").click();
  pass("selected results open the correct tool and download failure remains visible with a retry action");
  await readingPage.locator("#searchBack").click();
  await readingPage.waitForSelector("#searchDiscovery:visible");
  assert.equal(await readingPage.locator("#bottomNav").isVisible(), true);
  await readingPage.locator("#searchLyrics").click();
  await readingPage.waitForSelector("#searchResults .search-result:visible");
  assert.equal(await readingPage.locator('[data-search-tab="lyrics"]').getAttribute("aria-selected"), "true");
  pass("search root hides result controls, results hide root navigation, and Back retains the chosen result tab");
  await readingPage.route("**/api/lyrics-workspace/alpha/from-song", (route) => route.fulfill({ status: 500, json: { error: "注音测试失败，请重试" } }));
  await readingPage.evaluate(() => window.UtaShell.selectSong("alpha", { play: false }));
  await readingPage.locator("#playerAnnotate").click();
  await readingPage.waitForFunction(() => document.getElementById("toast").textContent.includes("注音测试失败"));
  assert.deepEqual(errors, [], "a rejected local-reading request must not become an uncaught promise");
  pass("player local-reading failures show the actual error without an uncaught rejection");
  await readingPage.close();
  await page.setViewportSize({ width: 360, height: 616 });
  await page.evaluate(() => window.UtaShell.selectSong("alpha", { play: false }));
  assert.equal(await page.locator("#lyricsStage").isVisible(), true, "selecting a track opens lyrics directly");
  assert.equal(await page.locator("#playerStageTabs").count(), 0, "player has no separate record/lyrics mode");
  assert.equal(await page.locator("#playerView #markLearned").count(), 0, "learning state is a secondary song action");
  await page.waitForFunction(() => document.getElementById("audio").readyState >= 1);
  await wait(150); // Let the pane-opening frame center the restored active line first.
  await page.evaluate(() => {
    const pane = document.getElementById("lyrics");
    const line = pane.children[2];
    pane.scrollTop += line.getBoundingClientRect().top - pane.getBoundingClientRect().bottom + line.offsetHeight / 2 + 34;
  });
  const touch = await context.newCDPSession(page);
  const line = await page.locator(".lyric-line").nth(2).boundingBox();
  const point = { x: line.x + line.width / 2, y: line.y + line.height / 2 };

  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  assert.equal(await page.locator("#resumeLyrics").isVisible(), false, "touchstart must not put an overlay under the finger");
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForFunction(() => { const a = document.getElementById("audio"); return !a.paused && a.currentTime >= 6 && a.currentTime < 9; });
  const pane = await page.locator("#lyrics").boundingBox();
  const start = { x: pane.x + pane.width * .75, y: pane.y + pane.height * .75 };
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
  for (let i = 1; i <= 4; i++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: start.x, y: start.y - i * 20 }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForSelector("#resumeLyrics:visible");
  await page.locator("#playButton").click();
  await page.locator("#resumeLyrics").click();
  pass("touching a lyric seeks without an overlay stealing the tap; swiping reveals resume");
  await page.locator("#playerBack").click();
  if (await page.locator("#libraryView").isVisible()) { await page.locator("#libraryBack").click(); await page.waitForSelector("#mineView:visible"); }
  await page.locator("#audio").evaluate((audio) => { audio.currentTime = 18; });
  assert.ok(await page.evaluate(() => {
    const mini = document.getElementById("miniPlayer").getBoundingClientRect();
    const nav = document.getElementById("bottomNav").getBoundingClientRect();
    return mini.bottom + 4 <= nav.top;
  }), "mini-player must leave a visible gap above navigation");
  assert.ok(await page.locator("#miniPlay").evaluate((button) => {
    const b = button.getBoundingClientRect(), icon = button.querySelector("svg").getBoundingClientRect();
    return Math.abs(b.x + b.width / 2 - icon.x - icon.width / 2) <= .5 && Math.abs(b.y + b.height / 2 - icon.y - icon.height / 2) <= .5;
  }), "mini-player icon must be centered in its touch target");
  await page.locator("#miniOpen").click();
  await page.waitForFunction(() => {
    const active = document.querySelector("#lyrics .active").getBoundingClientRect();
    const pane = document.getElementById("lyrics").getBoundingClientRect();
    return active.top >= pane.top && active.bottom <= pane.bottom;
  });
  pass("reopening the lyrics player centers the current line and mini-player icons stay centered");
  await page.locator("#playerTitle").evaluate((node) => { node.textContent = "夜色中的歌 — 一首用于检查长标题的练习曲".repeat(3); });
  for (const size of [{ width: 360, height: 616 }, { width: 640, height: 336 }, { width: 1024, height: 600 }, { width: 360, height: 480 }]) {
    await page.setViewportSize(size);
    assert.ok(await page.evaluate(() => {
      const title = document.getElementById("playerTitle").getBoundingClientRect();
      const heading = document.querySelector(".player-heading").getBoundingClientRect();
      const pane = document.getElementById("lyrics").getBoundingClientRect();
      const controls = document.getElementById("playerTransport").getBoundingClientRect();
      const tools = document.getElementById("floatingControls").getBoundingClientRect();
      const clearOfTools = pane.bottom <= tools.top + 1 || pane.right <= tools.left + 1;
      return title.left >= heading.left - 1 && title.right <= heading.right + 1 && pane.width > 0 && pane.height >= Math.min(innerHeight * .5, 200) && controls.bottom <= innerHeight && controls.right <= innerWidth && clearOfTools;
    }), `lyrics/header/transport overflow at ${size.width}x${size.height}`);
    if (size.width === 360 && size.height === 616) assert.ok(await page.locator("#lyrics").evaluate((p) => p.getBoundingClientRect().height >= 340), "lyrics receive the main area of a short mobile screen");
    await page.waitForFunction(() => {
      const active = document.querySelector("#lyrics .active").getBoundingClientRect();
      const pane = document.getElementById("lyrics").getBoundingClientRect();
      return Math.abs(active.y + active.height / 2 - pane.y - pane.height / 2) <= 2;
    }, null, { timeout: 2000 });
  }
  pass("lyrics stay clear of controls with long titles in portrait, landscape and desktop");
  await touch.detach();
  fs.copyFileSync(path.join(data, "songs/alpha.wav"), path.join(data, "songs/waiting.wav"));
  await page.setViewportSize({ width: 360, height: 616 });
  await page.goto(url + "#library");
  await page.reload();
  await page.locator('.library-item[data-song-name="waiting"] .library-item-main').click();
  await page.waitForSelector("#lyrics .empty-state");
  assert.equal(await page.getByRole("button", { name: "添加歌词", exact: true }).isVisible(), true, "empty lyrics must offer a direct way to add them");
  assert.ok(await page.locator("#lyrics button").evaluate((button) => {
    const b = button.getBoundingClientRect(), pane = button.closest(".lyrics").getBoundingClientRect();
    return b.height >= 44 && b.top >= pane.top && b.bottom <= pane.bottom;
  }), "empty-state action must fit within the lyrics area");
  await page.getByRole("button", { name: "添加歌词", exact: true }).click();
  assert.equal(await page.locator("#importDialog").isVisible(), true);
  assert.equal(await page.locator("#lyricsTargetSongSelect").inputValue(), "waiting", "import must target the song that opened the empty player");
  await page.locator("#lyricsTextInput").fill("[00:00.00]现在有歌词了");
  await page.locator("#saveLyricsText").click();
  await page.waitForFunction(() => document.getElementById("lyrics").textContent.includes("现在有歌词了"));
  await page.locator("#closeImport").click();
  assert.equal(await page.locator("#playerTitle").textContent(), "waiting");
  assert.equal(fs.existsSync(path.join(data, "songs/waiting.wav")), true);
  pass("empty lyrics offer an import action that saves to the same song and preserves its audio");
  const emptyDocument = JSON.parse(fs.readFileSync(path.join(data, "songs/waiting.json"), "utf8"));
  emptyDocument.lyrics = [];
  fs.writeFileSync(path.join(data, "songs/waiting.json"), JSON.stringify(emptyDocument));
  await page.goto(url + "#library");
  await page.reload();
  await page.locator('.library-item[data-song-name="waiting"] .library-item-main').click();
  await page.getByRole("button", { name: "编辑歌词", exact: true }).click();
  await page.locator("#lyricsEditor").fill(JSON.stringify([{ time: 0, original_html: "修复空歌词文档" }]));
  await page.locator("#saveLyrics").click();
  await page.waitForFunction(() => document.getElementById("lyrics").textContent.includes("修复空歌词文档"));
  assert.equal(await page.locator("#lyricsDialog").isVisible(), false);
  pass("an existing empty lyrics document opens the editor instead of a conflicting new import");
  assert.deepEqual(errors, []);
  const fontPage = await context.newPage();
  fontPage.on("pageerror", (error) => errors.push(error.message));
  await fontPage.goto(url + "#library");
  await fontPage.waitForSelector('.library-item[data-song-name="alpha"]');
  await fontPage.locator('.library-item[data-song-name="alpha"] .library-item-main').click();
  await fontPage.waitForFunction(() => document.getElementById("audio").readyState >= 1);
  await fontPage.locator("#playButton").click();
  await fontPage.setViewportSize({ width: 360, height: 616 });
  await fontPage.locator("#audio").evaluate((audio) => { audio.currentTime = 0; audio.dispatchEvent(new Event("timeupdate")); });
  const anchors = () => fontPage.evaluate(() => ["playerTimeline", "playerTransport"].map((id) => document.getElementById(id).getBoundingClientRect().y));
  const initialAnchors = await anchors();
  for (const [original, translation, lineHeight] of [[14,10,1.2],[18,12,1.5],[28,20,2]]) {
    await fontPage.locator("#openPracticeSettings").click();
    for (const [id, value] of [["lyricFontSize",original],["translationFontSize",translation],["lyricLineHeight",lineHeight]]) {
      await fontPage.locator("#" + id).evaluate((input, value) => { input.value = String(value); input.dispatchEvent(new Event("input", { bubbles: true })); }, value);
    }
    await fontPage.locator("#closePracticeSettings").click();
    assert.deepEqual(await anchors(), initialAnchors, "changing lyric size must not move fixed playback controls");
    await fontPage.waitForFunction(() => {
      const pane = document.getElementById("lyrics").getBoundingClientRect();
      const active = document.querySelector("#lyrics .active").getBoundingClientRect();
      return Math.abs(active.y + active.height / 2 - pane.y - pane.height / 2) <= 2;
    });
    const metrics = await fontPage.locator(".lyric-line").first().evaluate((line) => ({
      original: parseFloat(getComputedStyle(line).fontSize),
      translation: parseFloat(getComputedStyle(line.querySelector(".translation-text")).fontSize),
      ruby: parseFloat(getComputedStyle(line.querySelector("rt")).fontSize),
      height: line.getBoundingClientRect().height, overflow: line.scrollWidth > line.clientWidth + 1,
    }));
    assert.equal(metrics.original, original); assert.equal(metrics.translation, translation);
    assert.equal(metrics.ruby, original / 2); assert.equal(metrics.overflow, false);
    assert.ok(metrics.height > original * lineHeight * 2, "long ruby text and translation must wrap");
  }
  await fontPage.setViewportSize({ width: 640, height: 336 });
  await fontPage.waitForFunction(() => {
    const pane = document.getElementById("lyrics").getBoundingClientRect();
    const active = document.querySelector("#lyrics .active").getBoundingClientRect();
    const controls = document.getElementById("playerTransport").getBoundingClientRect();
    return Math.abs(active.y + active.height / 2 - pane.y - pane.height / 2) <= 2 && pane.right <= controls.left && controls.bottom <= innerHeight;
  });
  assert.ok(await fontPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await fontPage.setViewportSize({ width: 360, height: 616 });
  await fontPage.locator("#nextTrack").click();
  await fontPage.waitForFunction(() => document.getElementById("playerTitle").textContent !== "晨间练习");
  assert.equal(await fontPage.locator(".lyric-line").first().evaluate((line) => getComputedStyle(line).fontSize), "28px");
  await fontPage.reload();
  await fontPage.waitForFunction(() => document.getElementById("miniTitle").textContent !== "还没有选择歌曲");
  await fontPage.locator("#miniOpen").click();
  assert.equal(await fontPage.locator("#lyricFontSize").inputValue(), "28");
  assert.equal(await fontPage.locator("#translationFontSize").inputValue(), "20");
  assert.equal(await fontPage.locator("#lyricLineHeight").inputValue(), "2");
  await fontPage.evaluate(() => {
    localStorage.setItem("utapractice.lyrics.originalSize", "broken");
    localStorage.setItem("utapractice.lyrics.translationSize", "200");
    localStorage.setItem("utapractice.lyrics.lineHeight", "0");
  });
  await fontPage.reload();
  assert.equal(await fontPage.locator("#lyricFontSize").inputValue(), "18");
  assert.equal(await fontPage.locator("#translationFontSize").inputValue(), "12");
  assert.equal(await fontPage.locator("#lyricLineHeight").inputValue(), "1.5");
  await fontPage.close();
  pass("independent lyric typography wraps ruby, centers the active line, fixes transport and survives track changes/reload with invalid-value fallback");
  const blockedPage = await context.newPage();
  await blockedPage.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("disabled", "SecurityError"); } }));
  blockedPage.on("pageerror", (error) => errors.push(error.message));
  await blockedPage.goto(url + "#library");
  await blockedPage.waitForSelector('.library-item[data-song-name="alpha"]');
  await blockedPage.locator('.library-item[data-song-name="alpha"] .library-item-main').click();
  await blockedPage.locator("#openPracticeSettings").click();
  await blockedPage.locator("#lyricFontSize").evaluate((input) => { input.value = "24"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.equal(await blockedPage.locator(".lyric-line").first().evaluate((line) => getComputedStyle(line).fontSize), "24px");
  await blockedPage.close();
  assert.deepEqual(errors, []);
  pass("disabled storage preserves real navigation, playback and typography controls");
  const historyPage = await context.newPage();
  historyPage.on("pageerror", (error) => errors.push(error.message));
  for (const firstBack of ["toolbar", "android"]) {
    await historyPage.goto(url);
    await historyPage.reload();
    await clickRoot(historyPage, "mine");
    await historyPage.locator("#mineLocal").click();
    if (firstBack === "toolbar") await historyPage.locator("#libraryBack").click();
    else await historyPage.evaluate(() => window.UtaShell.handleBack());
    await historyPage.waitForSelector("#mineView:visible");
    await historyPage.evaluate(() => window.UtaShell.handleBack());
    await historyPage.waitForSelector("#homeView:visible", { timeout: 2000 });
  }
  await historyPage.goto(url + "#library");
  await historyPage.reload();
  await historyPage.locator("#libraryBack").click();
  await historyPage.waitForSelector("#mineView:visible");
  await historyPage.evaluate(() => window.UtaShell.handleBack());
  await historyPage.waitForSelector("#homeView:visible");
  pass("library toolbar and Android Back reuse mine history, with a direct-library fallback to mine then home");
  await clickRoot(historyPage, "search");
  await historyPage.locator("#searchQueryInput").fill("晨间");
  await historyPage.locator("#searchLyrics").click();
  await historyPage.locator('[data-search-tab="lyrics"]').click();
  await historyPage.locator("#miniOpen").click();
  await historyPage.locator("#playerLibrary").click();
  await clickRoot(historyPage, "search");
  await historyPage.waitForSelector("#searchView.has-results:visible");
  await historyPage.locator("#searchBack").click();
  await historyPage.waitForSelector("#searchDiscovery:visible", { timeout: 2000 });
  await historyPage.goForward();
  await historyPage.waitForSelector("#searchView.has-results:visible");
  assert.equal(await historyPage.locator('[data-search-tab="lyrics"]').getAttribute("aria-selected"), "true");
  await historyPage.evaluate(() => window.UtaShell.handleBack());
  await historyPage.waitForSelector("#searchDiscovery:visible");
  await historyPage.goBack();
  await historyPage.waitForSelector("#mineView:visible");
  pass("reentered search results return to search root before mine and preserve Forward and the selected tab");
  const reviewSongs = await (await fetch(`${url}/api/songs`)).json();
  for (const song of reviewSongs) {
    const response = await fetch(`${url}/api/songs/${encodeURIComponent(song.name)}/meta`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ learned: song.name === "alpha" || song.name === "lyrics" }) });
    assert.ok(response.ok, `fixture metadata must save for ${song.name}`);
  }
  await historyPage.goto(url + "#mine");
  await historyPage.reload();
  await historyPage.locator('[data-mine-tab="learned"]').click();
  await historyPage.waitForFunction(() => document.getElementById("mineCollectionCount").textContent === "2 首");
  await historyPage.locator("#mineShuffle").click();
  await historyPage.waitForSelector("#playerView:visible");
  await historyPage.locator("#openQueue").click();
  assert.equal(await historyPage.locator(".queue-item").count(), 1, "learned shuffle must only enqueue playable learned songs");
  const learnedTitle = reviewSongs.find((song) => song.name === "alpha").title;
  assert.equal(await historyPage.locator(".queue-item-main .song-title").textContent(), learnedTitle);
  await historyPage.keyboard.press("Escape");
  await historyPage.locator("#playerBack").click();
  await historyPage.locator('[data-mine-tab="unlearned"]').click();
  await historyPage.locator("#mineShuffle").click();
  await historyPage.locator("#openQueue").click();
  const unlearnedQueue = await historyPage.locator(".queue-item-main .song-title").allTextContents();
  const practiceTitle = reviewSongs.find((song) => song.name !== "alpha" && song.audio_playable).title;
  assert.ok(unlearnedQueue.includes(practiceTitle) && !unlearnedQueue.includes(learnedTitle), "practice shuffle must exclude learned songs");
  await historyPage.keyboard.press("Escape");
  for (const [file, expectedCount] of [["alpha.json", "1 首"], ["lyrics.json", "0 首"]]) {
    const response = await fetch(`${url}/api/songs/${file.slice(0, -5)}/meta`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ learned: false }) });
    assert.ok(response.ok);
    await historyPage.goto(url + "#mine"); await historyPage.reload();
    await historyPage.locator('[data-mine-tab="learned"]').click();
    await historyPage.waitForFunction((count) => document.getElementById("mineCollectionCount").textContent === count, expectedCount);
    assert.equal(await historyPage.locator("#mineShuffle").isEnabled(), false, "a lyrics-only or empty learned collection must disable shuffle");
  }
  pass("mine shuffle follows learned/practice collections and disables collections with no playable audio");
  await historyPage.locator("#mineCollection").click();
  await historyPage.locator("#libraryFilterToggle").click();
  await historyPage.locator("#librarySearchInput").fill("__no_matches__");
  assert.equal(await historyPage.locator(".library-empty-illustration").isVisible(), true);
  await historyPage.locator("#clearLibraryFilters").click();
  assert.equal(await historyPage.locator("#librarySearchInput").inputValue(), "");
  assert.equal(await historyPage.locator('[data-library-filter="all"]').getAttribute("aria-pressed"), "true");
  assert.ok(await historyPage.locator(".library-item").count() >= 3, "clearing the unmatched filter must restore the untouched library");
  await historyPage.close();
  pass("unmatched library shows its empty illustration and clears query and category through a real recovery action");
  const narrowPage = await context.newPage();
  narrowPage.on("pageerror", (error) => errors.push(error.message));
  // The native-only sync field needs the bridge capability; all DOM and API reads remain real.
  await narrowPage.addInitScript(() => {
    let bridgeUrl = "";
    window.UtaPracticeAndroid = {
      getServerUrl: () => "", getNeteaseBridgeUrl: () => bridgeUrl,
      setNeteaseBridgeUrl: (value) => { bridgeUrl = value; },
      apiRequest: () => JSON.stringify({ connected: false, error: "浏览器测试未接入原生网络" }),
    };
  });
  await narrowPage.goto(url + "#mine");
  await narrowPage.locator("#mineMenu").click();
  for (const width of [320, 360]) {
    await narrowPage.setViewportSize({ width, height: 616 });
    for (const [panel, fields] of [["settingsAiPanel", ["baseUrlInput", "apiKeyInput", "modelInput"]], ["apkSyncPanel", ["apkServerUrl"]], ["settingsNeteasePanel", ["neteaseBridgeUrl"]]]) {
      await narrowPage.locator(`#${panel} > summary`).click();
      if (panel === "settingsNeteasePanel") await narrowPage.locator(".netease-connection > summary").click();
      for (const id of fields) {
        const field = await narrowPage.locator("#" + id).evaluate((input) => {
          const label = input.closest(".field").querySelector("span"), range = document.createRange();
          range.selectNodeContents(label);
          const text = range.getBoundingClientRect(), box = label.getBoundingClientRect(), entry = input.getBoundingClientRect();
          return { lines: new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.y))).size, textWidth: text.width, labelWidth: box.width,
            labelRight: box.right, inputLeft: entry.left, inputRight: entry.right, inputWidth: entry.width, viewport: innerWidth };
        });
        assert.equal(field.lines, 1, `${id} label must stay on one readable line at ${width}px: ${JSON.stringify(field)}`);
        assert.ok(field.textWidth <= field.labelWidth + 1 && field.labelRight <= field.inputLeft, `${id} label must fit without overlapping its input`);
        assert.ok(field.inputWidth >= 100 && field.inputRight <= field.viewport - 16, `${id} must retain usable input space`);
      }
      await narrowPage.locator("#settingsBack").click();
    }
  }
  pass("narrow AI, sync and bridge settings keep labels on one line with usable nonoverlapping inputs");
  const longSongPath = path.join(data, "songs/alpha.json");
  const longSong = JSON.parse(fs.readFileSync(longSongPath, "utf8"));
  longSong.title = "夜色中的歌 — 一首用于验证很长标题仍然显示歌手的歌曲";
  longSong.artists = ["测试歌手与特别嘉宾"];
  fs.writeFileSync(longSongPath, JSON.stringify(longSong));
  await narrowPage.goto(url + "#library");
  await narrowPage.reload();
  await narrowPage.locator('.library-item[data-song-name="alpha"] .library-item-main').click();
  await narrowPage.locator("#playButton").click();
  await narrowPage.locator("#playerBack").click();
  for (const width of [320, 360, 390]) {
    await narrowPage.setViewportSize({ width, height: 616 });
    for (const rootPage of ["home", "search", "mine"]) {
      await clickRoot(narrowPage, rootPage);
      const mini = await narrowPage.locator(".mini-copy").evaluate((copy) => {
        const title = document.getElementById("miniTitle"), artist = document.getElementById("miniArtist");
        const bounds = copy.getBoundingClientRect(), titleBox = title.getBoundingClientRect(), artistBox = artist.getBoundingClientRect();
        return { title: title.textContent, artist: artist.textContent, left: bounds.left, right: bounds.right,
          titleLeft: titleBox.left, titleRight: titleBox.right, titleWidth: titleBox.width, artistLeft: artistBox.left, artistRight: artistBox.right,
          artistWidth: artistBox.width, artistFont: parseFloat(getComputedStyle(artist).fontSize), titleY: titleBox.y, artistY: artistBox.y };
      });
      assert.equal(mini.title, longSong.title); assert.equal(mini.artist, longSong.artists[0]);
      assert.ok(mini.artistLeft >= mini.left && mini.artistRight <= mini.right + 1, `artist must remain inside the mini-player on ${rootPage} at ${width}px: ${JSON.stringify(mini)}`);
      assert.ok(mini.artistWidth >= mini.artistFont * 3, "artist must reserve readable space even with an overflowing title");
      assert.ok(mini.titleLeft >= mini.left && mini.titleRight <= mini.artistLeft + 1 && mini.titleWidth >= 40, "title and artist must each retain nonoverlapping visible space");
      assert.ok(Math.abs(mini.titleY - mini.artistY) < 5, "mini title and artist must stay on the same line");
    }
  }
  pass("long mini-player titles retain a separate visible artist on home, search and mine at mobile widths");
  await narrowPage.setViewportSize({ width: 360, height: 616 });
  await narrowPage.locator("#miniOpen").click();
  const checkSheetTitle = async (id) => {
    const title = await narrowPage.locator("#" + id).evaluate((node) => {
      const box = node.getBoundingClientRect(), sheet = node.closest("dialog").getBoundingClientRect(), style = getComputedStyle(node);
      return { size: parseFloat(style.fontSize), weight: Number(style.fontWeight), inset: box.left - sheet.left, right: box.right, sheetRight: sheet.right };
    });
    assert.ok(title.size <= 14 && title.weight <= 400, `${id} must use ordinary sheet typography: ${JSON.stringify(title)}`);
    assert.ok(title.inset >= 17 && title.inset <= 19 && title.right <= title.sheetRight - 17, `${id} must fit the native sheet inset`);
  };
  await narrowPage.locator("#openPracticeSettings").click();
  await checkSheetTitle("practiceSettingsTitle");
  assert.ok(await narrowPage.locator("#songTitle").evaluate((title) => title.getBoundingClientRect().right <= title.closest("dialog").getBoundingClientRect().right - 18), "the long practice song title must ellipsize inside the sheet");
  for (const selector of ["#editLyrics", "#keyField > summary", "#displayMode", "#rubyToggle", "#rangeInput", "#learnedInput"]) {
    const height = await narrowPage.locator(selector).evaluate((node) => (node.closest(".field, .check-row") || node).getBoundingClientRect().height);
    assert.ok(height >= 44 && height <= 49, `${selector} must keep an ordinary touch row instead of a tall outlined block: ${height}`);
  }
  await narrowPage.locator("#keyField > summary").click();
  assert.equal(await narrowPage.locator("#keySlider").isVisible(), true);
  assert.equal(await narrowPage.locator("#saveKey").isEnabled(), true);
  await narrowPage.locator("#editLyrics").click();
  await checkSheetTitle("lyricsDialogTitle");
  await narrowPage.keyboard.press("Escape");
  await narrowPage.locator("#closePracticeSettings").click();
  await narrowPage.locator("#playerInfo").click(); await checkSheetTitle("songInfoHeading");
  await narrowPage.locator("#closeSongInfo").click();
  await narrowPage.locator("#playerMore").click(); await narrowPage.locator("#menuRename").click();
  await checkSheetTitle("renameDialogTitle"); await narrowPage.keyboard.press("Escape");
  await narrowPage.locator("#playerMore").click(); await narrowPage.locator("#menuArchive").click();
  await checkSheetTitle("confirmDialogTitle"); await narrowPage.keyboard.press("Escape");
  await narrowPage.locator("#openQueue").click();
  assert.equal(await narrowPage.locator("#queueDialogTitle").evaluate((node) => getComputedStyle(node).fontSize), "18px");
  assert.equal(await narrowPage.locator("#queueDialogTitle").evaluate((node) => getComputedStyle(node).fontWeight), "700");
  await narrowPage.close();
  assert.deepEqual(errors, []);
  pass("ordinary sheets keep compact regular headings and practice rows while pitch remains usable and queue keeps its own title hierarchy");
  await page.close();
  fs.rmSync(path.join(data, "songs"), { recursive: true });
  fs.mkdirSync(path.join(data, "songs"));
  const emptyPage = await context.newPage();
  await emptyPage.goto(url + "#library");
  await emptyPage.waitForSelector("#libraryEmptyActions:visible");
  assert.equal(await emptyPage.locator(".library-item").count(), 0);
  assert.equal(await emptyPage.locator("#playAll").isEnabled(), false);
  assert.equal(await emptyPage.locator("#miniPlayer").isVisible(), false);
  pass("empty library offers account connection and search without stale restored playback");
  console.log(`\n${checks.length} browser checks passed.`);
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  if (server && server.exitCode == null) { server.kill("SIGTERM"); await new Promise((resolve) => server.once("exit", resolve)); }
  fs.rmSync(data, { recursive: true, force: true });
});
