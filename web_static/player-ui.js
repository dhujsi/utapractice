/* Mobile application shell. API/lyrics workflows live in app.js; queue policy in player-core.js. */
(() => {
  "use strict";
  const core = window.UtaPlayer;
  const byId = (id) => document.getElementById(id);
  const ui = {
    queue: [], mode: "sequence", filter: "all", menuSong: null,
    returnPage: "home", requestedName: null, ready: false, restoring: false,
    lastSavedAt: 0, scrubbing: false, libraryError: "", selectionId: 0,
    settingsDetail: null, settingsScroll: 0, searchResults: false, searchTab: "all", mineTab: "all",
  };
  const modeLabels = { sequence: "顺序播放", "repeat-all": "列表循环", "repeat-one": "单曲循环", shuffle: "随机播放" };
  const dialogOpeners = new WeakMap();
  const paths = {
    play: '<path d="M7.1 3.6C5.8 2.8 5 3.3 5 4.8v14.4c0 1.5.8 2 2.1 1.2l12.5-7.2c1.3-.7 1.3-1.7 0-2.4Z" fill="currentColor" stroke="none"/>',
    "mini-play": '<path d="M7 4.7c-.7-.4-1-.1-1 .6v13.4c0 .7.3 1 1 .6l12-6.7c.7-.4.7-.8 0-1.2Z" fill="currentColor" stroke="none"/>',
    "mini-pause": '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    up: '<path d="m5 13 7-7 7 7M5 19h14"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
    more: '<circle cx="12" cy="5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="19" r="1" fill="currentColor"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    repeat: '<path d="m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3"/>',
    shuffle: '<path d="m17 3 4 4-4 4M3 17h3c4 0 6-10 10-10h5M3 7h3c1 0 2 1 3 2m4 6c1 1 2 2 3 2h5m-4-4 4 4-4 4"/>',
    sequence: '<path d="M18 5H9a7 7 0 0 0 0 14h6a6 6 0 0 0 6-6M17 2l3 3-3 3"/>',
  };
  const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.play}</svg>`;
  const on = (id, event, handler) => byId(id)?.addEventListener(event, handler);
  const text = (id, value) => { if (byId(id)) byId(id).textContent = value; };
  const storage = () => { try { return window.localStorage; } catch { return null; } };
  const songByName = (name) => state.songs.find((song) => song.name === name);
  const isPlaying = () => typeof isPlaybackRequested === "function" ? isPlaybackRequested() : !els.audio.paused;

  const typeSettings = [
    { id: "lyricFontSize", key: "utapractice.lyrics.originalSize", css: "--lyric-font-size", min: 14, max: 28, fallback: 18, unit: "px" },
    { id: "translationFontSize", key: "utapractice.lyrics.translationSize", css: "--translation-font-size", min: 10, max: 20, fallback: 12, unit: "px" },
    { id: "lyricLineHeight", key: "utapractice.lyrics.lineHeight", css: "--lyric-line-height", min: 1.2, max: 2, fallback: 1.5, unit: "" },
  ];
  function applyType(setting, raw, persist = false) {
    const parsed = Number(raw);
    const value = raw !== null && raw !== "" && Number.isFinite(parsed) && parsed >= setting.min && parsed <= setting.max ? parsed : setting.fallback;
    byId(setting.id).value = String(value);
    text(setting.id + "Value", String(value));
    document.documentElement.style.setProperty(setting.css, value + setting.unit);
    if (persist) try { storage()?.setItem(setting.key, String(value)); } catch { /* Private mode still supports this session. */ }
    if (state.followLyrics) requestAnimationFrame(scrollToActiveLyric);
  }
  for (const setting of typeSettings) {
    let saved = null;
    try { saved = storage()?.getItem(setting.key); } catch {}
    applyType(setting, saved);
    on(setting.id, "input", () => applyType(setting, byId(setting.id).value, true));
  }
  on("resetLyricType", "click", () => typeSettings.forEach((setting) => applyType(setting, setting.fallback, true)));

  function syncAppearance() {
    const modal = Boolean(document.querySelector("dialog[open]"));
    try {
      if (window.UtaPracticeAndroid?.setPageAppearance) window.UtaPracticeAndroid.setPageAppearance(document.querySelector(".playlist-view:not([hidden]).playlist-collapsed") ? "playlist-collapsed" : state.page, modal);
      else window.UtaPracticeAndroid?.setPlayerAppearance?.(state.page === "practice");
    } catch {}
  }
  new MutationObserver(syncAppearance).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });

  function updateSearchSections() {
    const catalog = !["all", "music", "lyrics"].includes(ui.searchTab);
    if (byId("catalogSearchPane")) byId("catalogSearchPane").hidden = !catalog;
    const music = Boolean(byId("neteaseResults").querySelector(".netease-result"));
    const musicFailed = byId("neteaseResultStatus").dataset.kind === "error";
    const lyrics = Boolean(byId("searchResults").querySelector(".search-result"));
    byId("musicSearchPane").hidden = catalog || ui.searchTab === "lyrics" || (ui.searchTab === "all" && !music && lyrics && !musicFailed);
    byId("lyricSearchPane").hidden = catalog || ui.searchTab === "music" || (ui.searchTab === "all" && !lyrics && music);
    byId("searchSummary").hidden = ui.searchTab === "all" && music && lyrics;
    byId("searchLyricsStatus").hidden = catalog || ui.searchTab === "music";
  }
  for (const id of ["neteaseResults", "searchResults"]) new MutationObserver(updateSearchSections).observe(byId(id), { childList: true, subtree: true });

  new MutationObserver(updateSearchSections).observe(byId("neteaseResultStatus"), { childList: true, subtree: true, attributes: true, attributeFilter: ["data-kind"] });

  function updateSearchView() {
    const results = ui.searchResults;
    byId("searchView").classList.toggle("has-results", results);
    document.body.classList.toggle("search-results-open", state.page === "search" && results);
    byId("searchBack").setAttribute("aria-label", results ? "返回搜索首页" : "打开设置");
    byId("searchBack").querySelector("use").setAttribute("href", results ? "#i-arrow-left" : "#i-menu");
    byId("bottomNav").hidden = state.page === "practice" || state.page === "settings" || state.page === "library" || state.page === "catalog" || (state.page === "search" && results);
  }
  function beginSearch() {
    if (!byId("searchQueryInput").value.trim()) return;
    if (!ui.searchResults) {
      ui.searchResults = true;
      window.history.pushState({ uta: true, page: "search", searchResults: true, depth: (window.history.state?.depth || 0) + 1 }, "", "#search/results");
    }
    updateSearchView();
  }
  function showCollection(filter = "all") {
    ui.filter = filter;
    byId("libraryFilters").querySelectorAll("button").forEach((button) => {
      const active = button.dataset.libraryFilter === filter;
      button.classList.toggle("active", active); button.setAttribute("aria-pressed", String(active));
    });
    renderLibrary(); navigate("library", { focus: true });
  }
  function mineSongs() {
    return state.songs.filter((song) => ui.mineTab === "all" || (ui.mineTab === "learned" ? song.learned : !song.learned));
  }
  function updateMine() {
    const songs = mineSongs();
    text("mineCollectionTitle", ui.mineTab === "all" ? "我的本地音乐" : ui.mineTab === "learned" ? "已经学会的歌" : "正在练习的歌");
    text("mineCollectionCount", `${songs.length} 首`);
    byId("mineShuffle").disabled = !songs.some(audioPlayable);
  }

  function saveSession(force = false) {
    if (!ui.ready || ui.restoring || ui.requestedName) return;
    if (!force && Date.now() - ui.lastSavedAt < 3000) return;
    ui.lastSavedAt = Date.now();
    const pending = currentAudioIntent();
    core.writeSession(storage(), {
      name: state.current?.name || null, time: pending?.time ?? els.audio.currentTime ?? 0,
      rate: pending?.rate ?? els.audio.playbackRate, queue: ui.queue, mode: ui.mode, stage: "lyrics",
      displayMode: state.displayMode, showRuby: state.showRuby, align: state.align,
    });
  }

  function renderSettingsDetail(id) {
    const panels = Array.from(document.querySelectorAll("#settingsView .settings-stack > details"));
    const target = panels.find((panel) => panel.id === id);
    const previous = ui.settingsDetail;
    if (target && !previous) {
      ui.settingsScroll = window.scrollY;
      panels.forEach((panel) => { panel.dataset.rootHidden = String(panel.hidden); });
    }
    for (const panel of panels) {
      panel.open = panel === target;
      if (target) panel.hidden = panel !== target;
      else if (previous) panel.hidden = panel.dataset.rootHidden === "true";
    }
    ui.settingsDetail = target?.id || null;
    byId("settingsView").classList.toggle("settings-detail-open", Boolean(target));
    text("settingsHeading", target?.dataset.settingsTitle || "设置");
    if (state.page === "settings") requestAnimationFrame(() => window.scrollTo(0, target ? 0 : ui.settingsScroll));
  }

  function backSettings() {
    if (ui.settingsDetail && !window.history.state?.depth) {
      renderSettingsDetail(null);
      window.history.replaceState({ uta: true, page: "settings", depth: 0 }, "", "#settings");
    } else goBack();
  }

  function navigate(page, { history = true, focus = false } = {}) {
    if (!["home", "mine", "library", "catalog", "practice", "search", "settings"].includes(page)) page = "home";
    const previous = state.page;
    if (page !== "settings" && ui.settingsDetail) renderSettingsDetail(null);
    if (page === "practice" && previous !== "practice") ui.returnPage = previous;
    state.page = page;
    els.appShell.dataset.page = page;
    document.body.classList.toggle("player-open", page === "practice");
    document.body.classList.toggle("mine-open", page === "mine");
    document.body.classList.toggle("playlist-open", page === "library" || page === "catalog");
    const views = { home: byId("homeView"), mine: byId("mineView"), library: els.libraryView, catalog: byId("catalogView"), practice: els.playerView, search: els.searchView, settings: byId("settingsView") };
    for (const [name, element] of Object.entries(views)) if (element) element.hidden = name !== page;
    document.querySelectorAll("[data-page]").forEach((button) => {
      if (button === els.appShell) return;
      const active = button.dataset.page === page || (page === "library" && button.dataset.page === "mine");
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    updateSearchView();
    if (els.sidebar) els.sidebar.classList.remove("open");
    els.appShell.classList.remove("sidebar-open");
    if (history && previous !== page) {
      const entry = { uta: true, page, previousPage: previous, searchResults: false, depth: (window.history.state?.depth || 0) + 1 };
      if (page === "search" && ui.searchResults) {
        // Reentered results still need their own root for Back and Forward.
        window.history.pushState(entry, "", "#search");
        entry.depth += 1; entry.previousPage = "search"; entry.searchResults = true;
      }
      window.history.pushState(entry, "", page === "search" && ui.searchResults ? "#search/results" : `#${page}`);
    }
    if (page === "settings") loadJobs().then(scheduleJobPollingIfNeeded).catch((error) => showToast(error.message));
    updatePlayer();
    if (previous !== page) window.scrollTo(0, 0);
    window.dispatchEvent(new CustomEvent("utapractice:navigate", { detail: { page, previous } }));
    syncAppearance();
    if (page === "practice" && state.followLyrics) requestAnimationFrame(scrollToActiveLyric);
    if (focus) (byId(page === "practice" ? "playerBack" : page === "search" ? "searchHeading" : page === "settings" ? "settingsHeading" : page === "mine" ? "mineMenu" : page === "home" ? "homeFeatured" : page === "catalog" ? "catalogHeading" : "libraryHeading"))?.focus({ preventScroll: true });
  }

  function visibleSongs() {
    const query = state.libraryQuery.trim().toLocaleLowerCase();
    return state.songs.filter((song) => {
      if (ui.filter === "learned" && !song.learned) return false;
      if (ui.filter === "unlearned" && song.learned) return false;
      return !query || `${songLabel(song)} ${song.album || ""} ${song.name}`.toLocaleLowerCase().includes(query);
    });
  }

  function songCopy(song, compact = false) {
    const copy = document.createElement("span");
    copy.className = "song-copy";
    const title = document.createElement("strong");
    title.className = "song-title";
    title.textContent = songTitle(song);
    const meta = document.createElement("span");
    meta.className = "song-meta";
    meta.textContent = compact ? songArtist(song) || "未知歌手" : [songArtist(song) || "未知歌手", song.album, !audioPlayable(song) ? (song.has_audio ? "格式不支持" : "仅歌词") : remoteAudioAvailable(song) && !song.has_audio ? "待下载" : ""].filter(Boolean).join(" · ");
    copy.append(title, meta);
    return copy;
  }

  function renderLibrary() {
    updateMine();
    const songs = visibleSongs();
    const fragment = document.createDocumentFragment();
    text("libraryCount", `${songs.length} 首`);
    text("libraryHeroCount", `${state.songs.length} 首 · 本地收藏`);
    text("libraryViewStatus", ui.libraryError || (state.songs.length ? `本地收藏 ${state.songs.length} 首 · 已学会 ${state.songs.filter((song) => song.learned).length} 首` : "把喜欢的音乐，留在这里。"));
    if (byId("libraryEmptyActions")) byId("libraryEmptyActions").hidden = state.songs.length > 0;
    if (byId("playAll")) byId("playAll").disabled = !songs.some(audioPlayable);
    if (!songs.length) {
      const empty = document.createElement("div");
      empty.className = "library-empty";
      const illustration = document.createElement("span");
      illustration.className = "library-empty-illustration";
      illustration.setAttribute("aria-hidden", "true");
      illustration.innerHTML = '<svg viewBox="0 0 114 82" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round"><path d="M61 1v27" opacity=".35"/><path d="m16 15 45-14 34 14-44 15Zm0 0L1 36l15-5m0-16v52l35 14 44-14V44M51 30v51m0-51 18 24 43-16-17-23"/></svg>';
      const title = document.createElement("strong");
      title.textContent = ui.libraryError ? "暂时无法读取歌库" : state.songs.length ? "没有找到匹配的歌曲" : "你的第一首歌，从这里开始";
      const detail = document.createElement("p");
      detail.textContent = ui.libraryError ? "请检查连接后重试。你的歌曲不会因此被修改。" : state.songs.length ? "试试其他关键词或切换分类。" : "去找歌，或连接网易云账号浏览歌单。";
      empty.append(illustration, title, detail);
      if (ui.libraryError) {
        const retry = document.createElement("button");
        retry.type = "button"; retry.className = "button-primary"; retry.textContent = "重新载入";
        retry.addEventListener("click", () => initialize());
        empty.append(retry);
      } else if (state.songs.length) {
        const clear = document.createElement("button");
        clear.type = "button"; clear.id = "clearLibraryFilters"; clear.textContent = "清除筛选";
        clear.addEventListener("click", () => {
          state.libraryQuery = ""; byId("librarySearchInput").value = "";
          showCollection("all");
        });
        empty.append(clear);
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
      const cover = document.createElement("img");
      cover.className = "song-cover"; cover.alt = "";
      cover.src = "/web_static/covers/tea.svg";
      main.append(cover, songCopy(song));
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
    for (const id of ["miniProgress"]) if (byId(id)) byId(id).style.width = `${progress}%`;
    updateMediaPosition();
  }

  function updatePlayer() {
    const song = state.current;
    const title = song ? songTitle(song) : "还没有选择歌曲";
    const artist = song ? songArtist(song) || "未知歌手" : "从我的音乐开始";
    for (const id of ["playerTitle", "miniTitle"]) text(id, title);
    for (const id of ["playerArtist", "miniArtist"]) text(id, artist);
    const playing = Boolean(song && isPlaying());
    const playable = audioPlayable(song);
    els.appShell.classList.toggle("is-playing", playing);
    els.playerView.classList.toggle("is-playing", playing);
    for (const id of ["playButton", "miniPlay"]) {
      const button = byId(id);
      if (!button) continue;
      const playbackIcon = playing ? "pause" : "play";
      if (button.dataset.playbackIcon !== playbackIcon) {
        button.innerHTML = icon(id === "miniPlay" ? "mini-" + playbackIcon : playbackIcon);
        button.dataset.playbackIcon = playbackIcon;
      }
      button.setAttribute("aria-label", playing ? "暂停" : "播放");
      button.disabled = !playable;
    }
    const showMini = Boolean(song && state.page !== "practice" && state.page !== "settings");
    if (byId("miniPlayer")) byId("miniPlayer").hidden = !showMini;
    els.appShell.classList.toggle("has-mini-player", showMini);
    const menuTarget = byId("songMenuDialog")?.open && ui.menuSong ? songByName(ui.menuSong.name) || ui.menuSong : song;
    updateLearnedAction(menuTarget);
    for (const id of ["prevTrack", "nextTrack", "openQueue"]) if (byId(id)) byId(id).disabled = !ui.queue.length;
    const mode = byId("playMode");
    if (mode) {
      mode.innerHTML = icon(ui.mode === "shuffle" ? "shuffle" : ui.mode === "sequence" ? "sequence" : "repeat") + (ui.mode === "repeat-one" ? '<span class="mode-one">1</span>' : "");
      mode.setAttribute("aria-label", `${modeLabels[ui.mode]}，点击切换`);
      mode.title = modeLabels[ui.mode];
      text("queueModeLabel", modeLabels[ui.mode]);
      byId("queueModeIcon").innerHTML = mode.innerHTML;
      byId("queueMode").setAttribute("aria-label", `${modeLabels[ui.mode]}，点击切换`);
    }
    if (els.controls) els.controls.hidden = !playable;
    if (els.floatingControls) els.floatingControls.hidden = !song;
    for (const id of ["speedButton", "mobileABButton"]) if (byId(id)) byId(id).disabled = !playable;
    if (byId("playerAnnotate")) byId("playerAnnotate").disabled = !song?.has_lyrics;
    if (byId("playerPitch")) byId("playerPitch").disabled = !playable;
    byId("togglePlayerRuby")?.setAttribute("aria-pressed", String(state.showRuby));
    const key = Number(els.keySlider.value);
    text("playerKeyLabel", key === 0 ? "原调" : `${key > 0 ? "+" : ""}${key} Key`);
    els.speedButton.textContent = `${Number(els.audio.playbackRate || 1).toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}×`;
    updateProgress();
    updateMediaMetadata();
  }

  function openSheet(id) {
    const dialog = byId(id);
    if (!dialog || dialog.open) return;
    dialogOpeners.set(dialog, document.activeElement);
    dialog.showModal();
  }

  function showLyricsWorkspace(section = "lyricsWorkshop") {
    const panel = byId(section);
    if (panel) panel.open = true;
    if (state.page !== "search") return;
    openSheet("lyricsWorkspaceDialog");
    if (section === "generatedResults") requestAnimationFrame(() => panel?.scrollIntoView({ block: "start" }));
  }

  function openDownloadOptions(title = "") {
    text("downloadSongTitle", title);
    openSheet("downloadOptionsDialog");
  }

  function closeDownloadOptions() {
    if (byId("downloadOptionsDialog").open) byId("downloadOptionsDialog").close();
  }

  function renderQueue() {
    text("queueCount", String(ui.queue.length));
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
      button.append(songCopy(song, true));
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
      const move = document.createElement("button");
      move.type = "button"; move.className = "queue-move icon-button";
      move.innerHTML = icon("up");
      move.setAttribute("aria-label", `上移 ${songTitle(song)}`);
      move.disabled = ui.queue.indexOf(name) === 0;
      move.addEventListener("click", () => {
        const index = ui.queue.indexOf(name);
        if (index < 1) return;
        [ui.queue[index - 1], ui.queue[index]] = [ui.queue[index], ui.queue[index - 1]];
        renderQueue(); saveSession(true);
      });
      row.append(button, remove, move);
      fragment.append(row);
    }
    byId("queueList")?.replaceChildren(fragment);
  }

  function updateLearnedAction(song) {
    const button = byId("markLearned");
    if (!button) return;
    button.disabled = !song;
    button.classList.toggle("active", Boolean(song?.learned));
    button.setAttribute("aria-pressed", String(Boolean(song?.learned)));
    button.setAttribute("aria-label", song?.learned ? "取消已学会" : "标记已学会");
    text("markLearnedText", song?.learned ? "已学会" : "学会标记");
  }

  function openSongMenu(song) {
    if (!song) return;
    ui.menuSong = song;
    byId("songMenuDialog").dataset.context = state.page === "practice" ? "player" : "list";
    updateLearnedAction(song);
    text("songMenuTitle", songTitle(song));
    text("songMenuArtist", songArtist(song) || "未知歌手");
    text("songMenuAlbum", `专辑：${song.album || "未标注"}`);
    text("songMenuArtistRow", `歌手：${songArtist(song) || "未知歌手"}`);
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
      ui.mode = saved.mode;
      state.displayMode = saved.displayMode; state.showRuby = saved.showRuby; state.align = saved.align;
      els.displayMode.value = state.displayMode; els.rubyToggle.checked = state.showRuby;
      els.alignGroup.querySelectorAll("[data-align]").forEach((button) => button.classList.toggle("active", button.dataset.align === state.align));
    }
    state.page = "home";
    const routePage = location.hash.slice(1).split("/")[0];
    const initialDetail = location.hash.split("/")[1];
    const initialCatalog = routePage === "catalog" ? { kind: initialDetail, id: location.hash.split("/")[2] } : null;
    const initialPage = ["home", "mine", "library", "catalog", "search", "settings"].includes(routePage) ? routePage : "home";
    ui.searchResults = false;
    navigate(initialPage, { history: false });
    if (initialPage === "settings") renderSettingsDetail(initialDetail);
    window.history.replaceState({ uta: true, page: initialPage, settingsDetail: ui.settingsDetail, catalog: initialCatalog, depth: 0 }, "", initialCatalog ? `#catalog/${initialCatalog.kind}/${initialCatalog.id}` : `#${initialPage}${ui.settingsDetail ? "/" + ui.settingsDetail : ""}`);
    if (initialCatalog) window.UtaCloud?.restore(initialCatalog);
    if (state.followLyrics) requestAnimationFrame(scrollToActiveLyric);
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
  on("libraryBack", "click", backLibrary);
  on("searchLyrics", "click", beginSearch);
  on("searchBack", "click", () => { if (ui.searchResults) goBack(); else navigate("settings"); });
  on("searchFilters", "click", () => openSheet("searchToolsDialog"));
  document.querySelectorAll("[data-query]").forEach((button) => button.addEventListener("click", () => {
    byId("searchQueryInput").value = button.dataset.query; byId("searchLyrics").click();
  }));
  document.querySelectorAll("[data-collection]").forEach((button) => button.addEventListener("click", () => showCollection(button.dataset.collection)));
  document.querySelectorAll("[data-home-category]").forEach((button) => button.addEventListener("click", () => {
    if (button.dataset.homeCategory === "all") { byId("homeFeatured").scrollLeft = 0; return; }
    if (button.dataset.homeCategory === "lyrics") { navigate("search"); return; }
    showCollection(button.dataset.homeCategory === "music" ? "all" : button.dataset.homeCategory);
  }));
  document.querySelectorAll("[data-mine-tab]").forEach((button) => button.addEventListener("click", () => {
    ui.mineTab = button.dataset.mineTab;
    document.querySelectorAll("[data-mine-tab]").forEach((node) => { node.classList.toggle("active", node === button); node.setAttribute("aria-pressed", String(node === button)); });
    updateMine();
  }));
  on("mineCollection", "click", () => showCollection(ui.mineTab));
  for (const id of ["mineRecent", "mineQueueEntry"]) on(id, "click", () => { renderQueue(); openSheet("queueDialog"); });
  on("mineShuffle", "click", () => {
    const queue = core.buildQueue(mineSongs());
    if (!queue.length) return;
    ui.mode = "shuffle"; selectSong(queue[Math.floor(Math.random() * queue.length)], { queue });
  });
  on("discoveryPlaylists", "click", () => {
    if (!byId("searchQueryInput").value.trim()) byId("searchQueryInput").value = "日语";
    byId("searchLyrics").click();
    document.querySelector('[data-search-tab="playlist"]').click();
  });
  on("queueReverse", "click", () => { ui.queue.reverse(); renderQueue(); saveSession(true); });
  window.addEventListener("popstate", (event) => {
    document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
    ui.searchResults = Boolean(event.state?.searchResults);
    navigate(event.state?.page || "home", { history: false, focus: true });
    if (state.page === "settings") renderSettingsDetail(event.state?.settingsDetail);
    if (state.page === "catalog") window.UtaCloud?.restore(event.state?.catalog);
  });
  on("settingsBack", "click", backSettings);
  on("openSearchTools", "click", () => openSheet("searchToolsDialog"));
  on("openLyricsWorkshop", "click", () => { byId("searchToolsDialog").close(); showLyricsWorkspace(); });
  on("openDownloadOptions", "click", () => { byId("searchToolsDialog").close(); openDownloadOptions(); });
  on("searchQueryInput", "keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); byId("searchLyrics").click(); }
  });
  document.querySelectorAll("[data-search-tab]").forEach((button) => button.addEventListener("click", () => {
    ui.searchTab = button.dataset.searchTab;
    document.querySelectorAll("[data-search-tab]").forEach((node) => {
      const selected = node === button;
      node.classList.toggle("active", selected); node.setAttribute("aria-selected", String(selected));
    });
    updateSearchSections();
  }));
  document.querySelectorAll("#settingsView .settings-stack > details").forEach((panel) => {
    panel.querySelector("summary").addEventListener("click", (event) => {
      event.preventDefault();
      renderSettingsDetail(panel.id);
      window.history.pushState({ uta: true, page: "settings", settingsDetail: panel.id, depth: (window.history.state?.depth || 0) + 1 }, "", `#settings/${panel.id}`);
      byId("settingsHeading").focus({ preventScroll: true });
    });
  });
  on("miniOpen", "click", () => navigate("practice", { focus: true }));
  on("miniPlay", "click", togglePlayback);
  on("prevTrack", "click", () => advance(-1));
  on("nextTrack", "click", () => advance(1));
  for (const id of ["miniQueue", "openQueue", "libraryQueue", "libraryHeaderQueue", "libraryHeroQueue", "catalogQueue", "catalogHeroQueue", "catalogToolbarQueue"]) on(id, "click", () => { renderQueue(); openSheet("queueDialog"); });
  on("queueMode", "click", () => byId("playMode").click());
  on("clearQueue", "click", async () => {
    if (!ui.queue.length) return;
    if (!await confirmOperation({ title: "清空播放队列", message: "清空队列后，当前歌曲将继续播放。", actionLabel: "清空" })) return;
    ui.queue = []; renderQueue(); updatePlayer(); saveSession(true);
  });
  on("playMode", "click", () => { ui.mode = core.MODES[(core.MODES.indexOf(ui.mode) + 1) % core.MODES.length]; updatePlayer(); showToast(modeLabels[ui.mode]); saveSession(true); });
  on("libraryFilters", "click", (event) => {
    const button = event.target.closest("[data-library-filter]");
    if (!button) return;
    ui.filter = button.dataset.libraryFilter;
    byId("libraryFilters").querySelectorAll("button").forEach((node) => { node.classList.toggle("active", node === button); node.setAttribute("aria-pressed", String(node === button)); });
    renderLibrary();
  });
  on("playAll", "click", () => { const queue = core.buildQueue(visibleSongs()); if (queue.length) selectSong(queue[0], { queue }); });
  function toggleLibraryFilters(force) {
    const panel = byId("libraryFilterPanel");
    panel.hidden = typeof force === "boolean" ? !force : !panel.hidden;
    for (const id of ["librarySearchToggle", "libraryFilterToggle"]) byId(id).setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) byId("librarySearchInput").focus({ preventScroll: true });
  }
  for (const id of ["librarySearchToggle", "libraryFilterToggle", "libraryHeroSearch"]) on(id, "click", () => toggleLibraryFilters());
  on("libraryHeroPractice", "click", () => { showCollection("unlearned"); toggleLibraryFilters(true); });
  document.querySelectorAll("[data-account-settings]").forEach((button) => button.addEventListener("click", () => {
    navigate("settings"); renderSettingsDetail("settingsNeteasePanel");
    window.history.replaceState({ ...window.history.state, settingsDetail: "settingsNeteasePanel" }, "", "#settings/settingsNeteasePanel");
  }));
  on("openPracticeSettings", "click", () => openSheet("practiceSettingsDialog"));
  on("playerLibrary", "click", () => navigate("library", { focus: true }));
  on("playerAnnotate", "click", async () => {
    if (!state.current?.has_lyrics) return;
    try { await window.UtaLocalLyrics.openSong(state.current.name); }
    catch (error) { showToast(error.message); }
  });
  els.keySlider.addEventListener("input", updatePlayer);
  on("resetKey", "click", updatePlayer);
  on("togglePlayerRuby", "click", () => {
    els.rubyToggle.checked = !els.rubyToggle.checked;
    els.rubyToggle.dispatchEvent(new Event("change", { bubbles: true }));
  });
  on("playerPitch", "click", () => {
    if (audioPlayable(state.current)) els.keyField.open = true;
    openSheet("practiceSettingsDialog");
  });
  on("playerInfo", "click", () => {
    if (!state.current) return;
    text("infoSongTitle", songTitle(state.current));
    text("infoSongArtist", songArtist(state.current) || "未知歌手");
    text("infoSongAlbum", state.current.album || "未标注");
    text("infoSongSource", state.current.source?.provider || "本地导入");
    openSheet("songInfoDialog");
  });
  on("shareTrack", "click", async () => {
    if (!state.current) return;
    const title = songTitle(state.current), artist = songArtist(state.current);
    const value = [title, artist].filter(Boolean).join(" - ");
    try {
      if (window.UtaPracticeAndroid?.shareTrack) window.UtaPracticeAndroid.shareTrack(value);
      else if (navigator.share) await navigator.share({ title, text: value });
      else {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
        else {
          const field = document.createElement("textarea");
          field.value = value; field.className = "sr-only";
          document.body.append(field); field.select();
          const copied = document.execCommand("copy"); field.remove();
          if (!copied) throw new Error("当前环境无法复制歌曲信息");
        }
        showToast("歌曲信息已复制");
      }
    } catch (error) { if (error.name !== "AbortError") showToast(error.message); }
  });
  on("lyrics", "click", (event) => {
    const action = event.target.closest("[data-lyrics-action]");
    if (!action || !state.current) return;
    if (action.dataset.lyricsAction === "edit") { els.editLyrics.click(); return; }
    const song = state.current;
    setImportPanel("lyrics");
    renderLyricsTargetOptions();
    const select = els.lyricsTargetSongSelect;
    select.value = song.name;
    updateLyricsUploadStatus();
    updateLyricsTextStatus();
    openSheet("importDialog");
  });
  on("playerMore", "click", () => openSongMenu(state.current));
  on("markLearned", "click", async () => {
    const song = byId("songMenuDialog")?.open && ui.menuSong ? songByName(ui.menuSong.name) || ui.menuSong : state.current;
    if (!song) return;
    const button = byId("markLearned"); button.disabled = true;
    try {
      await saveMeta({ learned: !song.learned }, song.learned ? "已移回练习中" : "已标记为学会", song.name);
      if (state.current?.name === song.name) els.learnedInput.checked = state.current.learned;
      renderLibrary();
    } catch (error) { showToast(error.message); }
    finally { updatePlayer(); }
  });
  const closers = { closeImport: "importDialog", closePracticeSettings: "practiceSettingsDialog", closeSongInfo: "songInfoDialog", closeLyricsWorkspace: "lyricsWorkspaceDialog", closePlaylistTools: "playlistToolsDialog", closeDownloadOptions: "downloadOptionsDialog" };
  for (const [button, dialog] of Object.entries(closers)) on(button, "click", () => byId(dialog)?.close());
  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    dialog.addEventListener("close", () => {
      const opener = dialogOpeners.get(dialog), focused = document.activeElement;
      if (opener?.isConnected && !document.querySelector("dialog[open]") && (focused === document.body || dialog.contains(focused))) opener.focus({ preventScroll: true });
      dialogOpeners.delete(dialog);
    });
  });
  on("menuPlayNext", "click", () => withMenuSong(async (song) => {
    ui.queue = ui.queue.filter((name) => name !== song.name);
    const current = ui.queue.indexOf(state.current?.name);
    ui.queue.splice(current + 1, 0, song.name);
    renderQueue(); updatePlayer(); saveSession(true); showToast("已加入下一首播放");
  }));
  on("menuPractice", "click", () => withMenuSong(async (song) => { if (await ensureSelected(song)) { navigate("practice"); openSheet("practiceSettingsDialog"); } }));
  on("menuEdit", "click", () => withMenuSong(async (song) => { if (await ensureSelected(song)) els.editLyrics.click(); }));
  on("menuAnnotate", "click", () => withMenuSong((song) => window.UtaLocalLyrics.openSong(song.name)));
  on("menuInfo", "click", () => withMenuSong(async (song) => {
    text("infoSongTitle", songTitle(song)); text("infoSongArtist", songArtist(song) || "未知歌手");
    text("infoSongAlbum", song.album || "未标注"); text("infoSongSource", song.source?.provider || "本地导入");
    openSheet("songInfoDialog");
  }));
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
  window.addEventListener("resize", () => requestAnimationFrame(() => {
    if (state.page === "practice" && state.followLyrics) scrollToActiveLyric();
  }));
  for (const id of ["displayMode", "rubyToggle", "alignGroup", "learnedInput"]) on(id, id === "alignGroup" ? "click" : "change", () => { updatePlayer(); saveSession(true); });
  window.addEventListener("pagehide", () => saveSession(true));
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveSession(true); });
  function backLibrary() {
    if (window.history.state?.previousPage === "mine" && window.history.state.depth > 0) {
      window.history.back();
      return;
    }
    navigate("mine", { history: false, focus: true });
    window.history.replaceState({ uta: true, page: "mine", depth: window.history.state?.depth || 0 }, "", "#mine");
  }
  function goBack() {
    if (window.history.state?.uta && window.history.state.depth > 0) window.history.back();
    else {
      const page = state.page === "practice" ? ui.returnPage || "home" : state.page === "library" || state.page === "catalog" ? "mine" : "home";
      ui.searchResults = false;
      navigate(page, { history: false, focus: true });
      window.history.replaceState({ uta: true, page, depth: 0 }, "", `#${page}`);
    }
  }
  function handleBack() {
    const dialogs = Array.from(document.querySelectorAll("dialog[open]"));
    if (dialogs.length) { dialogs[dialogs.length - 1].close(); return true; }
    if (ui.settingsDetail) { backSettings(); return true; }
    if (state.page === "library") { backLibrary(); return true; }
    if (state.page !== "home") { goBack(); return true; }
    return false;
  }
  function openCatalog(ref) {
    const previous = state.page;
    navigate("catalog", { history: false });
    window.history.pushState({ uta: true, page: "catalog", catalog: ref, previousPage: previous, depth: (window.history.state?.depth || 0) + 1 }, "", `#catalog/${ref.kind}/${encodeURIComponent(ref.id)}`);
    window.scrollTo(0, 0);
  }
  on("catalogBack", "click", goBack);
  window.UtaShell = { syncAppearance, openCatalog, initialize, navigate, renderLibrary, updatePlayer, togglePlayback, selectSong, showLyricsWorkspace, openDownloadOptions, closeDownloadOptions, handleBack };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
})();
