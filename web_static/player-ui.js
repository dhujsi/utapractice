/* Mobile application shell. API/lyrics workflows live in app.js; queue policy in player-core.js. */
(() => {
  "use strict";
  const core = window.UtaPlayer;
  const byId = (id) => document.getElementById(id);
  const ui = {
    queue: [], mode: "sequence", stage: "record", filter: "all", menuSong: null,
    returnPage: "library", requestedName: null, ready: false, restoring: false,
    lastSavedAt: 0, scrubbing: false, lastFocus: null, libraryError: "", selectionId: 0,
  };
  const modeLabels = { sequence: "顺序播放", "repeat-all": "列表循环", "repeat-one": "单曲循环", shuffle: "随机播放" };
  const paths = {
    play: '<path d="m9 5 11 7-11 7Z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
    more: '<circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    repeat: '<path d="m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3"/>',
    shuffle: '<path d="m17 3 4 4-4 4M3 17h3c4 0 6-10 10-10h5M3 7h3c1 0 2 1 3 2m4 6c1 1 2 2 3 2h5m-4-4 4 4-4 4"/>',
    sequence: '<path d="M4 5h12M4 12h12M4 19h7m8-6v8m-3-3 3 3 3-3"/>',
  };
  const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.play}</svg>`;
  const on = (id, event, handler) => byId(id)?.addEventListener(event, handler);
  const text = (id, value) => { if (byId(id)) byId(id).textContent = value; };
  const storage = () => { try { return window.localStorage; } catch { return null; } };
  const songByName = (name) => state.songs.find((song) => song.name === name);
  const isPlaying = () => typeof isPlaybackRequested === "function" ? isPlaybackRequested() : !els.audio.paused;

  function saveSession(force = false) {
    if (!ui.ready || ui.restoring || ui.requestedName) return;
    if (!force && Date.now() - ui.lastSavedAt < 3000) return;
    ui.lastSavedAt = Date.now();
    const pending = currentAudioIntent();
    core.writeSession(storage(), {
      name: state.current?.name || null, time: pending?.time ?? els.audio.currentTime ?? 0,
      rate: pending?.rate ?? els.audio.playbackRate, queue: ui.queue, mode: ui.mode, stage: ui.stage,
      displayMode: state.displayMode, showRuby: state.showRuby, align: state.align,
    });
  }

  function navigate(page, { history = true, focus = false } = {}) {
    if (!["library", "practice", "search", "settings"].includes(page)) page = "library";
    const previous = state.page;
    if (page === "practice" && previous !== "practice") ui.returnPage = previous;
    state.page = page;
    els.appShell.dataset.page = page;
    document.body.classList.toggle("player-open", page === "practice");
    try { window.UtaPracticeAndroid?.setPlayerAppearance?.(page === "practice"); } catch {}
    const views = { library: els.libraryView, practice: els.playerView, search: els.searchView, settings: byId("settingsView") };
    for (const [name, element] of Object.entries(views)) if (element) element.hidden = name !== page;
    document.querySelectorAll("[data-page]").forEach((button) => {
      if (button === els.appShell) return;
      const active = button.dataset.page === page;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    if (byId("bottomNav")) byId("bottomNav").hidden = page === "practice";
    if (els.sidebar) els.sidebar.classList.remove("open");
    els.appShell.classList.remove("sidebar-open");
    if (history && previous !== page) window.history.pushState({ uta: true, page, depth: (window.history.state?.depth || 0) + 1 }, "", `#${page}`);
    if (page === "settings") loadJobs().then(scheduleJobPollingIfNeeded).catch((error) => showToast(error.message));
    updatePlayer();
    if (page === "practice" && ui.stage === "lyrics" && state.followLyrics) requestAnimationFrame(scrollToActiveLyric);
    if (focus) (byId(page === "practice" ? "playerBack" : page === "search" ? "searchHeading" : page === "settings" ? "settingsHeading" : "libraryHeading"))?.focus({ preventScroll: true });
  }

  function setStage(stage) {
    ui.stage = stage === "lyrics" ? "lyrics" : "record";
    if (byId("recordStage")) byId("recordStage").hidden = ui.stage !== "record";
    if (byId("lyricsStage")) byId("lyricsStage").hidden = ui.stage !== "lyrics";
    els.playerView.dataset.stage = ui.stage;
    byId("playerStageTabs")?.querySelectorAll("[data-stage]").forEach((button) => {
      const selected = button.dataset.stage === ui.stage;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    if (ui.stage === "lyrics") {
      highlightCurrentLyric();
      // The active line may have changed while this pane was hidden.
      if (state.followLyrics) requestAnimationFrame(scrollToActiveLyric);
    }
    saveSession(true);
  }

  function visibleSongs() {
    const query = state.libraryQuery.trim().toLocaleLowerCase();
    return state.songs.filter((song) => {
      if (ui.filter === "learned" && !song.learned) return false;
      if (ui.filter === "unlearned" && song.learned) return false;
      return !query || `${songLabel(song)} ${song.album || ""} ${song.name}`.toLocaleLowerCase().includes(query);
    });
  }

  function coverFor(song) {
    const cover = document.createElement("span");
    cover.className = "song-cover";
    let hash = 0;
    for (const char of song.name) hash = (hash * 31 + char.codePointAt(0)) | 0;
    cover.style.setProperty("--cover-hue", String(Math.abs(hash) % 360));
    cover.textContent = Array.from(songTitle(song))[0] || "♪";
    cover.setAttribute("aria-hidden", "true");
    return cover;
  }

  function songCopy(song) {
    const copy = document.createElement("span");
    copy.className = "song-copy";
    const title = document.createElement("strong");
    title.className = "song-title";
    title.textContent = songTitle(song);
    const meta = document.createElement("span");
    meta.className = "song-meta";
    meta.textContent = [songArtist(song) || "未知歌手", song.album, !audioPlayable(song) ? (song.has_audio ? "格式不支持" : "仅歌词") : remoteAudioAvailable(song) && !song.has_audio ? "待下载" : ""].filter(Boolean).join(" · ");
    copy.append(title, meta);
    return copy;
  }

  function renderLibrary() {
    const songs = visibleSongs();
    const fragment = document.createDocumentFragment();
    text("libraryCount", `${songs.length} 首`);
    text("libraryViewStatus", ui.libraryError || (state.songs.length ? `本地收藏 ${state.songs.length} 首 · 已学会 ${state.songs.filter((song) => song.learned).length} 首` : "把喜欢的音乐，留在这里。"));
    if (byId("libraryEmptyActions")) byId("libraryEmptyActions").hidden = state.songs.length > 0;
    if (byId("playAll")) byId("playAll").disabled = !songs.some(audioPlayable);
    if (!songs.length) {
      const empty = document.createElement("div");
      empty.className = "library-empty";
      const title = document.createElement("strong");
      title.textContent = ui.libraryError ? "暂时无法读取歌库" : state.songs.length ? "没有找到匹配的歌曲" : "你的第一首歌，从这里开始";
      const detail = document.createElement("p");
      detail.textContent = ui.libraryError ? "请检查连接后重试。你的歌曲不会因此被修改。" : state.songs.length ? "试试其他关键词或切换分类。" : "导入本地音频，或去找歌。歌词可以稍后添加。";
      empty.append(title, detail);
      if (ui.libraryError) {
        const retry = document.createElement("button");
        retry.type = "button"; retry.className = "button-primary"; retry.textContent = "重新载入";
        retry.addEventListener("click", () => initialize());
        empty.append(retry);
      }
      fragment.append(empty);
    }
    for (const song of songs) {
      const row = document.createElement("article");
      row.className = "library-item";
      row.classList.toggle("is-current", state.current?.name === song.name);
      row.dataset.songName = song.name;
      const main = document.createElement("button");
      main.type = "button";
      main.className = "library-item-main";
      main.setAttribute("aria-label", `${audioPlayable(song) ? "播放" : "查看歌词"} ${songLabel(song)}`);
      main.append(coverFor(song), songCopy(song));
      if (song.learned) {
        const badge = document.createElement("span");
        badge.className = "song-badge";
        badge.textContent = "已学会";
        main.append(badge);
      }
      main.addEventListener("click", () => selectSong(song.name, { queue: core.buildQueue(songs) }));
      const more = document.createElement("button");
      more.type = "button";
      more.className = "library-item-more icon-button";
      more.setAttribute("aria-label", `${songTitle(song)}的更多操作`);
      more.innerHTML = icon("more");
      more.addEventListener("click", () => openSongMenu(song));
      row.append(main, more);
      fragment.append(row);
    }
    els.libraryList.replaceChildren(fragment);
  }

  async function selectSong(name, { queue, play = true, open = true, time = 0, rate = els.audio.playbackRate || 1, ensureQueued = true } = {}) {
    if (!name) return;
    const selectionId = ++ui.selectionId;
    if (queue) ui.queue = [...queue];
    ui.requestedName = name;
    els.playerView.setAttribute("aria-busy", "true");
    if (open) navigate("practice");
    text("practiceSongStatus", "正在载入…");
    try {
      const song = await loadSong(name, { play, time, rate });
      if (!song || ui.selectionId !== selectionId) return;
      if (ensureQueued && audioPlayable(song) && !ui.queue.includes(name)) ui.queue.push(name);
      if (!audioPlayable(song)) setStage("lyrics");
      updatePlayer();
      renderLibrary();
      renderQueue();
    } catch (error) {
      if (ui.selectionId === selectionId) {
        text("practiceSongStatus", `载入失败：${error.message}`);
        showToast(`载入失败：${error.message}`);
      }
    } finally {
      if (ui.selectionId === selectionId) {
        ui.requestedName = null;
        els.playerView.removeAttribute("aria-busy");
        updatePlayer();
        saveSession(true);
      }
    }
  }

  function togglePlayback() {
    if (!state.current) return;
    if (isPlaying()) pauseCurrentAudio();
    else playCurrentAudio();
    updatePlayer();
    saveSession(true);
  }

  function advance(direction, ended = false) {
    ui.queue = core.reconcileQueue(ui.queue, state.songs);
    const name = core.nextTrack({ queue: ui.queue, current: ui.requestedName || state.current?.name, mode: ui.mode, direction, ended });
    if (!name) {
      if (ended) { pauseCurrentAudio(); showToast("已播放到列表末尾"); }
      else if (direction < 0 && state.current) seekAudioTo(0);
      return;
    }
    if (name === state.current?.name && !ui.requestedName) {
      seekAudioTo(0, { play: true });
      return;
    }
    selectSong(name, { open: false });
  }

  function updateProgress() {
    const duration = Number(els.audio.duration);
    const valid = Number.isFinite(duration) && duration > 0;
    const current = Math.max(0, Number(els.audio.currentTime) || 0);
    const progress = valid ? Math.min(100, current / duration * 100) : 0;
    const slider = byId("playerTimeline");
    if (slider && !ui.scrubbing) {
      slider.value = String(Math.round(progress * 10));
      slider.style.setProperty("--progress", `${progress}%`);
      slider.setAttribute("aria-valuetext", `${formatTime(current)} / ${valid ? formatTime(duration) : "尚未载入"}`);
    }
    if (slider) slider.disabled = !valid;
    if (!ui.scrubbing) text("currentTime", formatTime(current));
    text("totalTime", valid ? formatTime(duration) : "--:--");
    for (const id of ["miniProgress", "continueProgress"]) if (byId(id)) byId(id).style.width = `${progress}%`;
    updateMediaPosition();
  }

  function updatePlayer() {
    const song = state.current;
    const title = song ? songTitle(song) : "还没有选择歌曲";
    const artist = song ? songArtist(song) || "未知歌手" : "从我的音乐开始";
    for (const id of ["playerTitle", "recordTitle", "miniTitle", "continueTitle"]) text(id, title);
    for (const id of ["playerArtist", "recordArtist", "miniArtist", "continueArtist"]) text(id, artist);
    const playing = Boolean(song && isPlaying());
    const playable = audioPlayable(song);
    els.appShell.classList.toggle("is-playing", playing);
    els.playerView.classList.toggle("is-playing", playing);
    for (const id of ["playButton", "miniPlay", "continuePlay"]) {
      const button = byId(id);
      if (!button) continue;
      button.innerHTML = icon(playing ? "pause" : "play");
      button.setAttribute("aria-label", playing ? "暂停" : "播放");
      button.disabled = !playable;
    }
    if (byId("miniPlayer")) byId("miniPlayer").hidden = !song || state.page === "practice";
    if (byId("continueCard")) byId("continueCard").hidden = !song;
    els.appShell.classList.toggle("has-mini-player", Boolean(song && state.page !== "practice"));
    if (byId("markLearned")) {
      byId("markLearned").disabled = !song;
      byId("markLearned").classList.toggle("active", Boolean(song?.learned));
      byId("markLearned").setAttribute("aria-pressed", String(Boolean(song?.learned)));
      byId("markLearned").setAttribute("aria-label", song?.learned ? "取消已学会" : "标记已学会");
    }
    for (const id of ["prevTrack", "nextTrack", "openQueue"]) if (byId(id)) byId(id).disabled = !ui.queue.length;
    const mode = byId("playMode");
    if (mode) {
      mode.innerHTML = icon(ui.mode === "shuffle" ? "shuffle" : ui.mode === "sequence" ? "sequence" : "repeat") + (ui.mode === "repeat-one" ? '<span class="mode-one">1</span>' : "");
      mode.setAttribute("aria-label", `${modeLabels[ui.mode]}，点击切换`);
      mode.title = modeLabels[ui.mode];
    }
    if (els.controls) els.controls.hidden = !playable;
    if (els.floatingControls) els.floatingControls.hidden = !song;
    for (const id of ["speedButton", "mobileABButton"]) if (byId(id)) byId(id).disabled = !playable;
    els.speedButton.textContent = `${Number(els.audio.playbackRate || 1).toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}×`;
    updateProgress();
    updateMediaMetadata();
  }

  function openSheet(id) {
    const dialog = byId(id);
    if (!dialog || dialog.open) return;
    ui.lastFocus = document.activeElement;
    dialog.showModal();
  }

  function renderQueue() {
    text("queueCount", `${ui.queue.length} 首`);
    const fragment = document.createDocumentFragment();
    if (!ui.queue.length) {
      const empty = document.createElement("p");
      empty.className = "empty-copy";
      empty.textContent = "队列为空，从我的音乐选择一首歌。";
      fragment.append(empty);
    }
    for (const name of ui.queue) {
      const song = songByName(name);
      if (!song) continue;
      const row = document.createElement("div");
      row.className = "queue-item";
      row.classList.toggle("is-current", name === state.current?.name);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "queue-item-main";
      button.setAttribute("aria-label", `播放 ${songLabel(song)}`);
      button.append(coverFor(song), songCopy(song));
      if (name === state.current?.name) button.setAttribute("aria-current", "true");
      button.addEventListener("click", () => selectSong(name, { open: false }));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "queue-remove icon-button";
      remove.innerHTML = icon("close");
      remove.setAttribute("aria-label", `从队列移除 ${songTitle(song)}`);
      remove.addEventListener("click", () => {
        ui.queue = ui.queue.filter((item) => item !== name);
        renderQueue(); updatePlayer(); saveSession(true);
      });
      row.append(button, remove);
      fragment.append(row);
    }
    byId("queueList")?.replaceChildren(fragment);
  }

  function openSongMenu(song) {
    if (!song) return;
    ui.menuSong = song;
    text("songMenuTitle", songTitle(song));
    if (byId("menuPlayNext")) byId("menuPlayNext").disabled = !audioPlayable(song);
    if (byId("menuAnnotate")) byId("menuAnnotate").disabled = !song.has_lyrics;
    openSheet("songMenuDialog");
  }

  async function withMenuSong(action) {
    const song = ui.menuSong;
    byId("songMenuDialog")?.close();
    if (!song) return;
    try { await action(song); } catch (error) { showToast(error.message); }
  }

  async function ensureSelected(song) {
    if (state.current?.name === song.name) return true;
    const loaded = await loadSong(song.name);
    return Boolean(loaded && state.current?.name === song.name);
  }

  let lastMediaName = null;
  function updateMediaMetadata() {
    if (!("mediaSession" in navigator)) return;
    try {
      const song = state.current;
      if (song?.name !== lastMediaName) {
        navigator.mediaSession.metadata = song && typeof MediaMetadata !== "undefined" ? new MediaMetadata({ title: songTitle(song), artist: songArtist(song), album: song.album || "UtaPractice" }) : null;
        lastMediaName = song?.name;
      }
      navigator.mediaSession.playbackState = !song ? "none" : isPlaying() ? "playing" : "paused";
    } catch { /* Older WebViews may expose only part of Media Session. */ }
  }

  function updateMediaPosition() {
    if (!navigator.mediaSession?.setPositionState) return;
    const duration = Number(els.audio.duration);
    try {
      if (!Number.isFinite(duration) || duration <= 0) { navigator.mediaSession.setPositionState(); return; }
      navigator.mediaSession.setPositionState({ duration, playbackRate: els.audio.playbackRate || 1, position: Math.min(duration, Math.max(0, els.audio.currentTime || 0)) });
    } catch { /* Feature-detected best effort, never interrupts local transport. */ }
  }

  function installMediaSession() {
    if (!navigator.mediaSession?.setActionHandler) return;
    const actions = {
      play: () => { playCurrentAudio(); updatePlayer(); },
      pause: () => { pauseCurrentAudio(); updatePlayer(); },
      stop: () => { pauseCurrentAudio(); seekAudioTo(0); updatePlayer(); },
      previoustrack: () => advance(-1), nexttrack: () => advance(1),
      seekto: ({ seekTime }) => { seekAudioTo(seekTime); updateProgress(); },
      seekbackward: ({ seekOffset = 10 }) => seekAudioTo(els.audio.currentTime - seekOffset),
      seekforward: ({ seekOffset = 10 }) => seekAudioTo(els.audio.currentTime + seekOffset),
    };
    for (const [action, handler] of Object.entries(actions)) {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* Optional action. */ }
    }
  }

  async function initialize() {
    ui.libraryError = "";
    const saved = core.readSession(storage());
    ui.restoring = true;
    if (saved) {
      ui.mode = saved.mode; ui.stage = saved.stage;
      state.displayMode = saved.displayMode; state.showRuby = saved.showRuby; state.align = saved.align;
      els.displayMode.value = state.displayMode; els.rubyToggle.checked = state.showRuby;
      els.alignGroup.querySelectorAll("[data-align]").forEach((button) => button.classList.toggle("active", button.dataset.align === state.align));
    }
    state.page = "library";
    const initialPage = ["search", "settings"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "library";
    navigate(initialPage, { history: false });
    window.history.replaceState({ uta: true, page: initialPage, depth: 0 }, "", `#${initialPage}`);
    setStage(ui.stage);
    installMediaSession();
    loadSettings().catch((error) => { text("aiSettingsStatus", `设置载入失败：${error.message}`); });
    loadJobs().then(scheduleJobPollingIfNeeded).catch(() => {});
    try {
      await loadSongs();
      ui.queue = saved ? core.reconcileQueue(saved.queue, state.songs) : core.buildQueue(state.songs);
      const name = state.songs.some((song) => song.name === saved?.name) ? saved.name : ui.queue[0] || state.songs[0]?.name;
      if (name) await selectSong(name, { play: false, open: false, time: name === saved?.name ? saved.time : 0, rate: saved?.rate || 1, ensureQueued: !saved });
    } catch (error) {
      ui.libraryError = `歌库载入失败：${error.message}`;
      showToast("歌库暂时无法载入，请刷新重试");
    } finally {
      ui.restoring = false; ui.ready = true;
      updatePlayer(); renderLibrary(); renderQueue();
    }
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-page]");
    if (button) navigate(button.dataset.page, { focus: true });
  });
  on("playerBack", "click", () => goBack());
  window.addEventListener("popstate", (event) => {
    document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
    navigate(event.state?.page || "library", { history: false, focus: true });
  });
  on("miniOpen", "click", () => navigate("practice", { focus: true }));
  on("miniPlay", "click", togglePlayback);
  on("continuePlay", "click", () => { navigate("practice"); togglePlayback(); });
  on("prevTrack", "click", () => advance(-1));
  on("nextTrack", "click", () => advance(1));
  for (const id of ["miniQueue", "openQueue"]) on(id, "click", () => { renderQueue(); openSheet("queueDialog"); });
  on("playMode", "click", () => { ui.mode = core.MODES[(core.MODES.indexOf(ui.mode) + 1) % core.MODES.length]; updatePlayer(); showToast(modeLabels[ui.mode]); saveSession(true); });
  on("playerStageTabs", "click", (event) => { const button = event.target.closest("[data-stage]"); if (button) setStage(button.dataset.stage); });
  on("playerStageTabs", "keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault(); setStage(ui.stage === "record" ? "lyrics" : "record");
    byId("playerStageTabs")?.querySelector('[aria-selected="true"]')?.focus();
  });
  on("recordStage", "click", () => setStage("lyrics"));
  on("libraryFilters", "click", (event) => {
    const button = event.target.closest("[data-library-filter]");
    if (!button) return;
    ui.filter = button.dataset.libraryFilter;
    byId("libraryFilters").querySelectorAll("button").forEach((node) => { node.classList.toggle("active", node === button); node.setAttribute("aria-pressed", String(node === button)); });
    renderLibrary();
  });
  on("playAll", "click", () => { const queue = core.buildQueue(visibleSongs()); if (queue.length) selectSong(queue[0], { queue }); });
  on("openImport", "click", () => { setImportPanel("audio"); openSheet("importDialog"); });
  document.querySelectorAll('[data-open="import"]').forEach((button) => button.addEventListener("click", () => { setImportPanel("audio"); openSheet("importDialog"); }));
  on("openPracticeSettings", "click", () => openSheet("practiceSettingsDialog"));
  on("playerMore", "click", () => openSongMenu(state.current));
  on("markLearned", "click", async () => {
    if (!state.current) return;
    const button = byId("markLearned"); button.disabled = true;
    try { await saveMeta({ learned: !state.current.learned }, state.current.learned ? "已移回练习中" : "已标记为学会"); els.learnedInput.checked = state.current.learned; renderLibrary(); }
    catch (error) { showToast(error.message); }
    finally { updatePlayer(); }
  });
  const closers = { closeImport: "importDialog", closePracticeSettings: "practiceSettingsDialog", closeQueue: "queueDialog", closeSongMenu: "songMenuDialog" };
  for (const [button, dialog] of Object.entries(closers)) on(button, "click", () => byId(dialog)?.close());
  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    dialog.addEventListener("close", () => { if (ui.lastFocus?.isConnected) ui.lastFocus.focus({ preventScroll: true }); });
  });
  on("menuPlayNext", "click", () => withMenuSong(async (song) => {
    ui.queue = ui.queue.filter((name) => name !== song.name);
    const current = ui.queue.indexOf(state.current?.name);
    ui.queue.splice(current + 1, 0, song.name);
    renderQueue(); updatePlayer(); saveSession(true); showToast("已加入下一首播放");
  }));
  on("menuPractice", "click", () => withMenuSong(async (song) => { if (await ensureSelected(song)) { navigate("practice"); setStage("lyrics"); openSheet("practiceSettingsDialog"); } }));
  on("menuEdit", "click", () => withMenuSong(async (song) => { if (await ensureSelected(song)) els.editLyrics.click(); }));
  on("menuAnnotate", "click", () => withMenuSong((song) => window.UtaLocalLyrics.openSong(song.name)));
  on("menuRename", "click", () => withMenuSong(async (song) => {
    state.renameTarget = song.name; els.renameSongInput.value = song.title || song.name; els.renameError.textContent = "";
    els.renameDialog.showModal(); els.renameSongInput.focus(); els.renameSongInput.select();
  }));
  on("menuArchive", "click", () => withMenuSong(async (song) => {
    const accepted = await confirmOperation({ title: "归档歌曲", message: `确定归档「${songTitle(song)}」吗？音频、歌词和草稿会移到归档目录。`, actionLabel: "确认归档" });
    if (!accepted) return;
    await requestJson(`/api/songs/${encodeURIComponent(song.name)}/delete`, { method: "POST" });
    if (state.current?.name === song.name) { resetAudioElement(); state.current = null; state.lyrics = []; resetAB(); renderLyrics(); }
    await loadSongs(); ui.queue = core.reconcileQueue(ui.queue, state.songs);
    if (!state.current) { const next = ui.queue[0] || state.songs[0]?.name; if (next) await selectSong(next, { play: false, open: false }); }
    renderLibrary(); renderQueue(); updatePlayer(); saveSession(true); showToast("已归档，可以从归档目录找回");
  }));
  on("playerTimeline", "input", () => {
    ui.scrubbing = true;
    const slider = byId("playerTimeline");
    slider.style.setProperty("--progress", `${Number(slider.value) / 10}%`);
    text("currentTime", formatTime(Number(slider.value) / 1000 * els.audio.duration));
  });
  on("playerTimeline", "change", () => {
    const duration = Number(els.audio.duration);
    if (Number.isFinite(duration) && duration > 0) seekAudioTo(Number(byId("playerTimeline").value) / 1000 * duration);
    ui.scrubbing = false; updateProgress(); saveSession(true);
  });
  on("playerTimeline", "pointercancel", () => { ui.scrubbing = false; updateProgress(); });
  for (const event of ["loadedmetadata", "durationchange", "play", "pause", "ratechange", "emptied", "error"]) els.audio.addEventListener(event, () => { updatePlayer(); saveSession(true); });
  els.audio.addEventListener("timeupdate", () => { updateProgress(); saveSession(); });
  els.audio.addEventListener("ended", () => {
    // An old source ending must not supersede the song the user is loading.
    if (ui.requestedName) return;
    if (abLoopActive()) { seekAudioTo(state.ab.a, { play: true }); return; }
    advance(1, true);
  });
  window.addEventListener("utapractice:songchange", () => { if (ui.ready) { updatePlayer(); renderLibrary(); renderQueue(); saveSession(true); } });
  window.addEventListener("utapractice:songrenamed", (event) => {
    const { oldName, newName } = event.detail;
    ui.queue = ui.queue.map((name) => name === oldName ? newName : name);
  });
  window.addEventListener("utapractice:librarychange", () => {
    if (!ui.ready) return;
    ui.queue = core.reconcileQueue(ui.queue, state.songs);
    renderLibrary(); renderQueue(); updatePlayer(); saveSession(true);
  });
  window.addEventListener("utapractice:playbackchange", updatePlayer);
  for (const id of ["displayMode", "rubyToggle", "alignGroup", "learnedInput"]) on(id, id === "alignGroup" ? "click" : "change", () => { updatePlayer(); saveSession(true); });
  window.addEventListener("pagehide", () => saveSession(true));
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveSession(true); });
  function goBack() {
    if (window.history.state?.uta && window.history.state.depth > 0) window.history.back();
    else {
      const page = state.page === "practice" ? ui.returnPage || "library" : "library";
      navigate(page, { history: false, focus: true });
      window.history.replaceState({ uta: true, page, depth: 0 }, "", `#${page}`);
    }
  }
  function handleBack() {
    const dialogs = Array.from(document.querySelectorAll("dialog[open]"));
    if (dialogs.length) { dialogs[dialogs.length - 1].close(); return true; }
    if (state.page !== "library") { goBack(); return true; }
    return false;
  }
  window.UtaShell = { initialize, navigate, renderLibrary, updatePlayer, togglePlayback, selectSong, setStage, handleBack };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
})();
