/* Reproducible browser regression against a disposable Flask library. No user data is touched. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const net = require("node:net");
const { chromium } = require("playwright");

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
  await page.waitForSelector(".library-item");
  await page.waitForFunction(() => document.getElementById("miniTitle").textContent === "晨间练习");
  assert.equal(await page.locator(".library-item").count(), 3);
  assert.equal(await page.locator("#audio").count(), 1);
  assert.equal(await page.locator("#playerView").isVisible(), false);
  assert.equal(await page.locator("#bottomNav").isVisible(), true);
  pass("mobile library uses real API data and one shared audio element");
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
  await page.locator(".lyric-line").nth(2).focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.getElementById("audio").currentTime >= 6 && !document.getElementById("audio").paused);
  pass("lyrics are keyboard-accessible and seek to their timestamp");
  await page.locator("#playerBack").click();
  await page.waitForSelector("#libraryView:visible");
  assert.equal(await page.locator("#miniPlayer").isVisible(), true);
  assert.equal(await page.locator("#audio").evaluate((audio) => audio.paused), false);
  await page.locator('#bottomNav [data-page="settings"]').click();
  assert.equal(await page.locator("#settingsView").isVisible(), true);
  await page.locator("#miniPlay").click();
  assert.equal(await page.locator("#audio").evaluate((audio) => audio.paused), true);
  pass("playback survives page changes and mini-player controls it");
  await page.locator("#miniQueue").click();
  assert.equal(await page.locator("#queueDialog").isVisible(), true);
  assert.equal(await page.locator(".queue-item").count(), 2);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#queueDialog").isVisible(), false);
  await page.locator('#bottomNav [data-page="library"]').click();
  await page.locator("#openImport").click();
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
  await page.locator("#closeSongMenu").click();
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
  await page.locator("#miniOpen").click();
  assert.equal(await page.evaluate(() => window.UtaShell.handleBack()), true);
  await page.waitForSelector("#libraryView:visible");
  await page.locator("#miniOpen").click();
  await page.locator("#playerBack").click();
  await page.waitForSelector("#libraryView:visible");
  assert.equal(await page.evaluate(() => window.UtaShell.handleBack()), false);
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
  await page.locator("#closeQueue").click();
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
  await readingPage.waitForSelector(".library-item");
  await readingPage.locator('#bottomNav [data-page="search"]').click();
  await readingPage.locator("#workspaceSongName").fill("local-ruby-example");
  await readingPage.locator("#lyricsWorkshop > summary").click();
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
  await readingPage.locator('#bottomNav [data-page="library"]').click();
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
  await page.locator("#audio").evaluate((audio) => { audio.currentTime = 18; });
  assert.ok(await page.evaluate(() => {
    const mini = document.getElementById("miniPlayer").getBoundingClientRect();
    const nav = document.getElementById("bottomNav").getBoundingClientRect();
    return mini.bottom + 7 <= nav.top;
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
  await page.reload();
  await page.locator('.library-item[data-song-name="waiting"] .library-item-main').click();
  await page.getByRole("button", { name: "编辑歌词", exact: true }).click();
  await page.locator("#lyricsEditor").fill(JSON.stringify([{ time: 0, original_html: "修复空歌词文档" }]));
  await page.locator("#saveLyrics").click();
  await page.waitForFunction(() => document.getElementById("lyrics").textContent.includes("修复空歌词文档"));
  assert.equal(await page.locator("#lyricsDialog").isVisible(), false);
  pass("an existing empty lyrics document opens the editor instead of a conflicting new import");
  assert.deepEqual(errors, []);
  await page.close();
  fs.rmSync(path.join(data, "songs"), { recursive: true });
  fs.mkdirSync(path.join(data, "songs"));
  const emptyPage = await context.newPage();
  await emptyPage.goto(url);
  await emptyPage.waitForSelector("#libraryEmptyActions:visible");
  assert.equal(await emptyPage.locator(".library-item").count(), 0);
  assert.equal(await emptyPage.locator("#playAll").isEnabled(), false);
  assert.equal(await emptyPage.locator("#miniPlayer").isVisible(), false);
  pass("empty library offers import and search without stale restored playback");
  console.log(`\n${checks.length} browser checks passed.`);
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  if (server && server.exitCode == null) { server.kill("SIGTERM"); await new Promise((resolve) => server.once("exit", resolve)); }
  fs.rmSync(data, { recursive: true, force: true });
});
