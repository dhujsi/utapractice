const state = {
  page: "home",
  songs: [],
  current: null,
  lyrics: [],
  filter: "all",
  libraryQuery: "",
  displayMode: "both",
  align: "center",
  activeLine: null,
  lyricNodes: [],
  followLyrics: true,
  showRuby: true,
  ab: { a: null, b: null },
  renameTarget: null,
  workspace: {
    results: [],
    selectedResult: null,
    preview: null,
    data: null,
  },
};

const els = {
  appShell: document.getElementById("appShell"),
  songSelect: document.getElementById("songSelect"),
  libraryView: document.getElementById("libraryView"),
  libraryList: document.getElementById("libraryList"),
  libraryViewStatus: document.getElementById("libraryViewStatus"),
  librarySearchInput: document.getElementById("librarySearchInput"),
  addSongButton: document.getElementById("addSongButton"),
  addLyricsButton: document.getElementById("addLyricsButton"),
  audioImportPanel: document.getElementById("audioImportPanel"),
  lyricsImportPanel: document.getElementById("lyricsImportPanel"),
  songTitle: document.getElementById("songTitle"),
  songAvailability: document.getElementById("songAvailability"),
  songPanel: document.getElementById("songPanel"),
  settingsPanel: document.getElementById("settingsPanel"),
  apkSyncPanel: document.getElementById("apkSyncPanel"),
  apkServerUrl: document.getElementById("apkServerUrl"),
  apkSyncAll: document.getElementById("apkSyncAll"),
  apkSyncProgress: document.getElementById("apkSyncProgress"),
  apkSyncStatus: document.getElementById("apkSyncStatus"),
  keyField: document.getElementById("keyField"),
  keySlider: document.getElementById("keySlider"),
  keyOutput: document.getElementById("keyOutput"),
  keySummaryValue: document.getElementById("keySummaryValue"),
  saveKey: document.getElementById("saveKey"),
  resetKey: document.getElementById("resetKey"),
  displayMode: document.getElementById("displayMode"),
  rubyToggle: document.getElementById("rubyToggle"),
  alignGroup: document.getElementById("alignGroup"),
  rangeInput: document.getElementById("rangeInput"),
  learnedInput: document.getElementById("learnedInput"),
  playerView: document.getElementById("playerView"),
  searchView: document.getElementById("searchView"),
  lyrics: document.getElementById("lyrics"),
  resumeLyrics: document.getElementById("resumeLyrics"),
  emptyState: document.getElementById("emptyState"),
  practiceHeader: document.getElementById("practiceHeader"),
  practiceSongTitle: document.getElementById("practiceSongTitle"),
  practiceSongStatus: document.getElementById("practiceSongStatus"),
  controls: document.getElementById("controls"),
  audio: document.getElementById("audio"),
  floatingControls: document.getElementById("floatingControls"),
  playButton: document.getElementById("playButton"),
  speedButton: document.getElementById("speedButton"),
  setAButton: document.getElementById("setAButton"),
  setBButton: document.getElementById("setBButton"),
  clearABButton: document.getElementById("clearABButton"),
  abStatus: document.getElementById("abStatus"),
  mobileABButton: document.getElementById("mobileABButton"),
  abHint: document.getElementById("abHint"),
  sideNav: document.querySelector(".side-nav"),
  sidePages: document.querySelectorAll(".side-page"),
  filterGroup: document.getElementById("filterGroup"),
  editLyrics: document.getElementById("editLyrics"),
  lyricsDialog: document.getElementById("lyricsDialog"),
  lyricsEditor: document.getElementById("lyricsEditor"),
  saveLyrics: document.getElementById("saveLyrics"),
  editorError: document.getElementById("editorError"),
  renameDialog: document.getElementById("renameDialog"),
  renameSongInput: document.getElementById("renameSongInput"),
  renameError: document.getElementById("renameError"),
  confirmRename: document.getElementById("confirmRename"),
  confirmDialog: document.getElementById("confirmDialog"),
  confirmDialogTitle: document.getElementById("confirmDialogTitle"),
  confirmDialogMessage: document.getElementById("confirmDialogMessage"),
  confirmDialogAction: document.getElementById("confirmDialogAction"),
  audioUploadInput: document.getElementById("audioUploadInput"),
  audioTargetSongSelect: document.getElementById("audioTargetSongSelect"),
  audioUploadButton: document.getElementById("audioUploadButton"),
  audioUploadStatus: document.getElementById("audioUploadStatus"),
  lyricsTargetSongSelect: document.getElementById("lyricsTargetSongSelect"),
  lyricsSongNameInput: document.getElementById("lyricsSongNameInput"),
  lyricsArtistInput: document.getElementById("lyricsArtistInput"),
  lyricsAlbumInput: document.getElementById("lyricsAlbumInput"),
  lyricsUploadInput: document.getElementById("lyricsUploadInput"),
  lyricsUploadButton: document.getElementById("lyricsUploadButton"),
  lyricsUploadStatus: document.getElementById("lyricsUploadStatus"),
  lyricsTextType: document.getElementById("lyricsTextType"),
  lyricsTextInput: document.getElementById("lyricsTextInput"),
  saveLyricsText: document.getElementById("saveLyricsText"),
  lyricsTextStatus: document.getElementById("lyricsTextStatus"),
  baseUrlInput: document.getElementById("baseUrlInput"),
  aiSettingsForm: document.getElementById("aiSettingsForm"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  modelInput: document.getElementById("modelInput"),
  saveApiSettings: document.getElementById("saveApiSettings"),
  testApiSettings: document.getElementById("testApiSettings"),
  aiSettingsStatus: document.getElementById("aiSettingsStatus"),
  refreshJobs: document.getElementById("refreshJobs"),
  jobList: document.getElementById("jobList"),
  workspaceStatus: document.getElementById("workspaceStatus"),
  workspaceEditorSong: document.getElementById("workspaceEditorSong"),
  workspaceSongName: document.getElementById("workspaceSongName"),
  workspaceArtist: document.getElementById("workspaceArtist"),
  workspaceAlbum: document.getElementById("workspaceAlbum"),
  workspaceProvider: document.getElementById("workspaceProvider"),
  searchLyrics: document.getElementById("searchLyrics"),
  searchLyricsStatus: document.getElementById("searchLyricsStatus"),
  saveWorkspace: document.getElementById("saveWorkspace"),
  realignWorkspace: document.getElementById("realignWorkspace"),
  generateWorkspaceRuby: document.getElementById("generateWorkspaceRuby"),
  previewGenerated: document.getElementById("previewGenerated"),
  searchSummary: document.getElementById("searchSummary"),
  searchResults: document.getElementById("searchResults"),
  workspaceOriginalLrc: document.getElementById("workspaceOriginalLrc"),
  workspaceTranslationLrc: document.getElementById("workspaceTranslationLrc"),
  workspaceRomanLrc: document.getElementById("workspaceRomanLrc"),
  generatedSummary: document.getElementById("generatedSummary"),
  generatedPreviewBox: document.getElementById("generatedPreviewBox"),
  toast: document.getElementById("toast"),
  openSidebar: document.getElementById("openSidebar"),
  closeSidebar: document.getElementById("closeSidebar"),
  sidebarBackdrop: document.getElementById("sidebarBackdrop"),
  sidebar: document.querySelector(".sidebar"),
};

let jobPollTimer = null;
let audioSourceToken = 0;
let songRequestToken = 0;
let currentSongToken = 0;
let pendingAudioIntent = null;
let cancelPendingSeek = null;
const EDGE_SWIPE_WIDTH = 36;
const SIDEBAR_SWIPE_DISTANCE = 48;
const SIDEBAR_SWIPE_RATIO = 1.2;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatTime(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return "--:--";
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, "0");
  return `${minutes}:${rest}`;
}

function formatDuration(seconds) {
  if (seconds == null || Number.isNaN(Number(seconds))) return "";
  const total = Math.max(0, Math.round(Number(seconds)));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes ? `${minutes}分${rest}秒` : `${rest}秒`;
}

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function stripRubyMarkup(value) {
  const template = document.createElement("template");
  template.innerHTML = sanitizeLyricsHtml(value);
  template.content.querySelectorAll("rt, rp").forEach((node) => node.remove());
  template.content.querySelectorAll("ruby").forEach((node) => node.replaceWith(...node.childNodes));
  return template.innerHTML;
}

function sanitizeLyricsHtml(value) {
  const template = document.createElement("template");
  template.innerHTML = String(value || "");
  const allowed = new Set(["RUBY", "RT", "RP", "BR"]);
  for (const element of template.content.querySelectorAll("*")) {
    if (!allowed.has(element.tagName)) {
      element.replaceWith(document.createTextNode(element.textContent || ""));
      continue;
    }
    for (const attribute of Array.from(element.attributes)) element.removeAttribute(attribute.name);
  }
  return template.innerHTML;
}

function confirmOperation({ title, message, actionLabel = "确认" }) {
  return new Promise((resolve) => {
    els.confirmDialogTitle.textContent = title;
    els.confirmDialogMessage.textContent = message;
    els.confirmDialogAction.textContent = actionLabel;
    const finish = (accepted) => {
      els.confirmDialog.removeEventListener("close", onClose);
      els.confirmDialogAction.onclick = null;
      resolve(accepted);
    };
    const onClose = () => finish(false);
    els.confirmDialog.addEventListener("close", onClose, { once: true });
    els.confirmDialogAction.onclick = () => {
      els.confirmDialog.removeEventListener("close", onClose);
      els.confirmDialog.close("confirm");
      finish(true);
    };
    els.confirmDialog.showModal();
  });
}

async function requestJson(url, options = {}) {
  if (shouldUseAndroidBridgeRequest(url, options)) {
    return androidBridgeRequestJson(url, options);
  }

  const response = await fetch(url, {
    headers: options.body instanceof FormData ? options.headers || {} : { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "请求失败");
  return payload;
}

function shouldUseAndroidBridgeRequest(url, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  return hasAndroidBridge() && method !== "GET" && !(options.body instanceof FormData);
}

function androidApiPath(url) {
  const parsed = new URL(url, window.location.origin);
  return `${parsed.pathname}${parsed.search}`;
}

async function androidBridgeRequestJson(url, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const body = options.body == null ? "" : String(options.body);
  const raw = window.UtaPracticeAndroid.apiRequest(method, androidApiPath(url), body);
  const payload = JSON.parse(raw || "{}");
  if (payload.error) throw new Error(payload.error);
  return payload;
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2200);
}

function hasAndroidBridge() {
  return Boolean(window.UtaPracticeAndroid);
}

function setApkSyncProgress(progress) {
  if (!els.apkSyncProgress) return;
  const value = Math.max(0, Math.min(100, Number(progress) || 0));
  els.apkSyncProgress.style.width = `${value}%`;
  const progressRow = els.apkSyncProgress.closest(".apk-sync-progress");
  if (progressRow) progressRow.hidden = value <= 0 || value >= 100;
}

function initAndroidBridge() {
  if (!hasAndroidBridge()) return;
  document.documentElement.classList.add("android-shell");
  if (els.audioUploadButton) els.audioUploadButton.textContent = "导入音频到本机";
  if (els.lyricsUploadButton) els.lyricsUploadButton.textContent = "导入歌词到本机";
  if (!els.apkSyncPanel) return;
  els.apkSyncPanel.hidden = false;
  try {
    els.apkServerUrl.value = window.UtaPracticeAndroid.getServerUrl?.() || "";
  } catch {
    els.apkSyncStatus.textContent = "APK 桥接状态读取失败";
  }
}

window.addEventListener("utapractice-android", async (event) => {
  const detail = event.detail || {};
  if (detail.channel === "audio") {
    const intent = currentAudioIntent();
    if (!intent || !intent.waitingForDownload || detail.song_name !== intent.songName) return;
    if (detail.key != null && Number(detail.key) !== intent.key) return;
    if (detail.status === "done") {
      // Older APKs omit the key from this event. audioUrl verifies the cached key.
      // If a previous key finished, request the current key after the native
      // in-flight entry has been removed; never reload lyrics or reset A-B here.
      if (audioSourceUrl(state.current, intent.key)) {
        syncAudioSource();
      } else {
        setTimeout(() => {
          if (currentAudioIntent() === intent) syncAudioSource();
        }, 100);
      }
    } else if (detail.status === "failed") {
      intent.shouldPlay = false;
      els.songAvailability.textContent = `${songAvailabilityText(state.current)} · ${detail.message || "音频下载失败"}`;
      notifyPlaybackChange();
    }
    return;
  }
  if (!els.apkSyncStatus) return;
  els.apkSyncStatus.textContent = detail.message || "";
  setApkSyncProgress(detail.progress || 0);
  if (detail.channel === "import") {
    const isLyrics = detail.kind === "lyrics";
    const statusEl = isLyrics ? els.lyricsUploadStatus : els.audioUploadStatus;
    const button = isLyrics ? els.lyricsUploadButton : els.audioUploadButton;
    const level = detail.status === "done" ? "success" : detail.status === "failed" ? "error" : "";
    const previousCurrent = state.current?.name || "";
    setUploadStatus(statusEl, detail.message || "", level);
    if (["done", "failed", "cancelled"].includes(detail.status)) {
      if (button) button.disabled = false;
      if (detail.status === "done") {
        await refreshSongsAfterLibraryMutation(detail.song_name || previousCurrent).catch(() => {});
      } else {
        await loadSongs().catch(() => {});
      }
    }
  }
  if (detail.channel === "sync" && detail.status === "done") {
    await loadSongs().catch(() => {});
    await refreshSongsAfterLibraryMutation(state.current?.name || "").catch(() => {});
  }
  if (detail.channel === "sync" && ["done", "failed"].includes(detail.status)) {
    els.apkSyncAll.disabled = false;
  }
});

function setPage(page) {
  window.UtaShell?.navigate(page);
}

let sidebarSwipeStart = null;

function isMobileLayout() {
  return window.matchMedia("(max-width: 760px)").matches;
}

function closeSidebarOnMobile() {
  if (isMobileLayout()) closeSidebar();
}

function setSidebarOpen(open) {
  els.sidebar.classList.toggle("open", open);
  els.appShell.classList.toggle("sidebar-open", open && isMobileLayout());
}

function openSidebarOnMobile() {
  setSidebarOpen(true);
}

function closeSidebar() {
  setSidebarOpen(false);
}

function shouldIgnoreSidebarSwipe(target) {
  return Boolean(target.closest('audio, dialog, input[type="range"], [role="slider"]'));
}

function onSidebarSwipeStart(event) {
  if (!isMobileLayout() || !event.touches?.length) return;
  if (shouldIgnoreSidebarSwipe(event.target)) {
    sidebarSwipeStart = null;
    return;
  }
  const touch = event.touches[0];
  sidebarSwipeStart = {
    x: touch.clientX,
    y: touch.clientY,
    open: els.sidebar.classList.contains("open"),
    inSidebar: els.sidebar.contains(event.target),
    fromEdge: touch.clientX <= EDGE_SWIPE_WIDTH,
    canOpen: touch.clientX <= EDGE_SWIPE_WIDTH || !els.sidebar.contains(event.target),
  };
}

function sidebarSwipeAction(touch) {
  const dx = touch.clientX - sidebarSwipeStart.x;
  const dy = touch.clientY - sidebarSwipeStart.y;
  const horizontal = Math.abs(dx) > SIDEBAR_SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy) * SIDEBAR_SWIPE_RATIO;

  if (horizontal && dx < 0 && sidebarSwipeStart.open && sidebarSwipeStart.inSidebar) {
    return "close";
  }
  if (horizontal && dx > 0 && !sidebarSwipeStart.open && sidebarSwipeStart.canOpen) {
    return "open";
  }
  return null;
}

function onSidebarSwipeMove(event) {
  if (!sidebarSwipeStart || !isMobileLayout() || !event.touches?.length) return;
  if (sidebarSwipeAction(event.touches[0])) event.preventDefault();
}

function onSidebarSwipeEnd(event) {
  if (!sidebarSwipeStart || !isMobileLayout() || !event.changedTouches?.length) {
    sidebarSwipeStart = null;
    return;
  }
  const action = sidebarSwipeAction(event.changedTouches[0]);
  if (action === "close") {
    closeSidebar();
  }
  if (action === "open") {
    openSidebarOnMobile();
  }
  sidebarSwipeStart = null;
}

function updateABStatus() {
  const { a, b } = state.ab;
  const active = a != null && b != null && b > a;
  els.abStatus.textContent = active ? `A ${formatTime(a)} → B ${formatTime(b)}` : `A ${formatTime(a)} · B ${formatTime(b)}`;
  els.clearABButton.disabled = a == null && b == null;
  els.mobileABButton.classList.toggle("active", active);
  syncAndroidLoopKeepAlive();
}

function abLoopActive() {
  return state.ab.a != null && state.ab.b != null && state.ab.b > state.ab.a;
}

function syncAndroidLoopKeepAlive() {
  if (!hasAndroidBridge() || typeof window.UtaPracticeAndroid.setLoopKeepAlive !== "function") return;
  const enabled = audioPlayable(state.current) && abLoopActive() && !els.audio.paused;
  try {
    window.UtaPracticeAndroid.setLoopKeepAlive(enabled);
  } catch {
    // Native keep-alive is best-effort; playback still works without it.
  }
}

function resetAB() {
  state.ab = { a: null, b: null };
  updateABStatus();
}

function setABPoint(point) {
  const current = els.audio.currentTime || 0;
  if (point === "a") {
    state.ab.a = current;
    if (state.ab.b != null && state.ab.b <= current) state.ab.b = null;
  } else {
    state.ab.b = current;
    if (state.ab.a != null && state.ab.a >= current) state.ab.a = null;
  }
  updateABStatus();
}

function cycleMobileAB() {
  if (state.ab.a != null && state.ab.b != null) {
    resetAB();
    showToast("A-B 已取消");
    return;
  }

  if (state.ab.a == null) {
    state.ab = { a: els.audio.currentTime || 0, b: null };
    showToast(`A 已设为 ${formatTime(state.ab.a)}`);
  } else {
    const current = els.audio.currentTime || 0;
    if (current <= state.ab.a) {
      showToast("B 点需要在 A 点之后");
      return;
    }
    state.ab.b = current;
    showToast(`B 已设为 ${formatTime(state.ab.b)}`);
  }
  updateABStatus();
}

function filteredSongs() {
  return state.songs.filter((song) => {
    if (state.filter === "learned") return song.learned;
    if (state.filter === "unlearned") return !song.learned;
    return true;
  });
}

function songTitle(song) {
  return String(song?.title || song?.name || "未命名").trim();
}

function songArtist(song) {
  if (Array.isArray(song?.artists) && song.artists.length) return song.artists.join(" / ");
  return String(song?.artist || "").trim();
}

function songLabel(song) {
  const title = songTitle(song);
  const artist = songArtist(song);
  return artist ? `${artist} — ${title}` : title;
}

function libraryFlags(song) {
  const flags = [audioStatusLabel(song), song.has_lyrics ? `${song.lyrics_type?.toUpperCase()} 歌词` : "无歌词"];
  if (song.learned) flags.push("已学会");
  return flags.join(" · ");
}

function renderLibraryList() {
  window.UtaShell?.renderLibrary();
}

function setImportPanel(kind) {
  const showAudio = kind === "audio";
  if (els.audioImportPanel) els.audioImportPanel.hidden = !showAudio;
  if (els.lyricsImportPanel) els.lyricsImportPanel.hidden = showAudio;
  els.addSongButton?.classList.toggle("active", showAudio);
  els.addLyricsButton?.classList.toggle("active", !showAudio);
}

function setUploadStatus(statusEl, message, kind = "") {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.classList.toggle("is-error", kind === "error");
  statusEl.classList.toggle("is-success", kind === "success");
}

function selectedFilesLabel(input) {
  const files = Array.from(input?.files || []);
  if (!files.length) return "未选择文件";
  if (files.length === 1) return files[0].name;
  return `${files.length} 个文件`;
}

function remoteAudioAvailable(song) {
  return Boolean(song?.remote_has_audio) && song.remote_audio_playable !== false;
}

function audioPlayable(song) {
  return (Boolean(song?.has_audio) && song.audio_playable !== false) || remoteAudioAvailable(song);
}

function audioStatusLabel(song) {
  if (song?.has_audio && song.audio_playable !== false) return "有音频";
  if (remoteAudioAvailable(song)) return "音频待下载";
  if (song?.has_audio) return "音频格式不支持";
  return "无音频";
}

function songAvailabilityText(song) {
  const audioLabel = song?.has_audio && !audioPlayable(song) && song.audio_error ? `${audioStatusLabel(song)}：${song.audio_error}` : audioStatusLabel(song);
  return `${audioLabel} · ${song?.has_lyrics ? `${song.lyrics_type?.toUpperCase()} 歌词` : "无歌词"}`;
}

function audioErrorMessage(error) {
  const mediaError = els.audio.error;
  if (error?.message) return error.message;
  if (!mediaError) return "音频无法播放";
  const labels = {
    1: "加载已中断",
    2: "网络或本地缓存读取失败",
    3: "音频解码失败",
    4: "格式不支持或文件不可用",
  };
  return labels[mediaError.code] || "音频无法播放";
}

function reportAudioPlaybackError(error) {
  if (!audioPlayable(state.current)) return;
  const intent = currentAudioIntent();
  if (intent) { intent.shouldPlay = false; intent.failed = true; }
  const message = audioErrorMessage(error);
  els.songAvailability.textContent = `${songAvailabilityText(state.current)} · 播放失败：${message}`;
  showToast(`播放失败：${message}`);
  notifyPlaybackChange();
}

function playCurrentAudio() {
  if (!audioPlayable(state.current)) return;
  let intent = currentAudioIntent();
  if (!els.audio.src || intent?.waitingForDownload || intent?.failed || els.audio.error) {
    if (intent) intent.shouldPlay = true;
    syncAudioSource({ preserveTime: true });
    intent = currentAudioIntent();
    if (intent) intent.shouldPlay = true;
    notifyPlaybackChange();
    return;
  }
  if (intent) {
    intent.shouldPlay = true;
    notifyPlaybackChange();
    return;
  }
  const token = audioSourceToken;
  els.audio.play().catch((error) => {
    if (token === audioSourceToken) reportAudioPlaybackError(error);
  });
}

function currentAudioIntent() {
  const intent = pendingAudioIntent;
  return intent && intent.songName === state.current?.name && intent.songToken === currentSongToken
    && intent.token === audioSourceToken ? intent : null;
}

function isPlaybackRequested() {
  return Boolean(currentAudioIntent()?.shouldPlay || !els.audio.paused);
}

function notifyPlaybackChange() {
  window.dispatchEvent(new CustomEvent("utapractice:playbackchange", {
    detail: { song: state.current, playing: isPlaybackRequested(), pending: Boolean(currentAudioIntent()) },
  }));
}

function pauseCurrentAudio() {
  const intent = currentAudioIntent();
  if (intent) intent.shouldPlay = false;
  els.audio.pause();
  notifyPlaybackChange();
}

function audioSourceUrl(song, key) {
  if (hasAndroidBridge() && typeof window.UtaPracticeAndroid.audioUrl === "function") {
    try {
      const androidUrl = window.UtaPracticeAndroid.audioUrl(song.name, String(key));
      if (androidUrl) return androidUrl;
      if (remoteAudioAvailable(song)) return "";
    } catch {
      return "";
    }
  }
  return `/api/songs/${encodeURIComponent(song.name)}/audio?key=${key}`;
}

function renderAudioTargetOptions() {
  if (!els.audioTargetSongSelect) return;
  const previous = els.audioTargetSongSelect.value;
  const lyricOnlySongs = state.songs.filter((song) => song.has_lyrics && (!song.has_audio || !audioPlayable(song)));

  els.audioTargetSongSelect.innerHTML = "";
  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = "不关联，按文件名入库";
  els.audioTargetSongSelect.append(defaultOption);

  if (!lyricOnlySongs.length) {
    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.disabled = true;
    emptyOption.textContent = "暂无无音频或需替换音频的歌词";
    els.audioTargetSongSelect.append(emptyOption);
  }

  for (const song of lyricOnlySongs) {
    const option = document.createElement("option");
    option.value = song.name;
    option.textContent = song.has_audio ? `${songLabel(song)}（替换不可播放音频）` : songLabel(song);
    els.audioTargetSongSelect.append(option);
  }

  if (lyricOnlySongs.some((song) => song.name === previous)) {
    els.audioTargetSongSelect.value = previous;
  }
}

function renderLyricsTargetOptions() {
  if (!els.lyricsTargetSongSelect) return;
  const previous = els.lyricsTargetSongSelect.value;
  const audioOnlySongs = state.songs.filter((song) => song.has_audio && !song.has_lyrics);

  els.lyricsTargetSongSelect.innerHTML = "";
  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = "不关联，使用新歌词歌名";
  els.lyricsTargetSongSelect.append(defaultOption);

  if (!audioOnlySongs.length) {
    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.disabled = true;
    emptyOption.textContent = "暂无无歌词歌曲";
    els.lyricsTargetSongSelect.append(emptyOption);
  }

  for (const song of audioOnlySongs) {
    const option = document.createElement("option");
    option.value = song.name;
    option.textContent = songLabel(song);
    els.lyricsTargetSongSelect.append(option);
  }

  if (audioOnlySongs.some((song) => song.name === previous)) {
    els.lyricsTargetSongSelect.value = previous;
  }
}

function updateAudioUploadStatus() {
  const targetSong = els.audioTargetSongSelect?.value || "";
  const fileLabel = selectedFilesLabel(els.audioUploadInput);
  const suffix = targetSong ? ` · 关联 ${targetSong}` : "";
  setUploadStatus(els.audioUploadStatus, `${fileLabel}${suffix}`);
}

function updateLyricsUploadStatus() {
  const targetSong = els.lyricsTargetSongSelect?.value || "";
  const fileLabel = selectedFilesLabel(els.lyricsUploadInput);
  const suffix = targetSong ? ` · 关联 ${targetSong}` : "";
  setUploadStatus(els.lyricsUploadStatus, `${fileLabel}${suffix}`);
}

function updateLyricsTextStatus() {
  const targetSong = els.lyricsTargetSongSelect?.value || "";
  const songName = els.lyricsSongNameInput?.value.trim() || "";
  const label = targetSong ? `将保存到 ${targetSong}` : songName ? `将保存为 ${songName}` : "请选择已有歌曲或填写新歌词歌名";
  setUploadStatus(els.lyricsTextStatus, label);
}

function renderSongSelect() {
  const songs = filteredSongs();
  els.songSelect.innerHTML = "";
  if (!songs.length) {
    const option = document.createElement("option");
    option.textContent = "暂无歌曲";
    option.value = "";
    els.songSelect.append(option);
    renderLibraryList();
    renderAudioTargetOptions();
    renderLyricsTargetOptions();
    return;
  }
  for (const song of songs) {
    const option = document.createElement("option");
    option.value = song.name;
    const flags = [audioPlayable(song) ? "音频" : song.has_audio ? "音频格式不支持" : null, song.has_lyrics ? song.lyrics_type?.toUpperCase() : null].filter(Boolean).join(" + ");
    option.textContent = `${songLabel(song)} (${flags || "空条目"})`;
    els.songSelect.append(option);
  }

  if (state.current && songs.some((song) => song.name === state.current.name)) {
    els.songSelect.value = state.current.name;
  }
  renderLibraryList();
  renderAudioTargetOptions();
  renderLyricsTargetOptions();
}

function lineText(line) {
  const rawOriginal = sanitizeLyricsHtml(line.original_html || "");
  const original = state.showRuby ? rawOriginal : stripRubyMarkup(rawOriginal);
  const translation = line.translation || "";
  const roman = String(line.roman || "").trim();
  if (state.displayMode === "original") return original || "";
  if (state.displayMode === "original_roman") {
    return roman ? `${original}<br><span class="roman-text">${escapeHtml(roman)}</span>` : original;
  }
  return translation ? `${original}<br><span class="translation-text">${escapeHtml(translation)}</span>` : original;
}

function renderLyrics() {
  els.lyrics.className = `lyrics align-${state.align}${state.lyrics.length ? "" : " empty-lyrics"}`;
  els.lyrics.innerHTML = "";
  state.activeLine = null;
  state.lyricNodes = [];

  if (!state.lyrics.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const message = document.createElement("span");
    message.textContent = "这首歌还没有歌词";
    empty.append(message);
    if (state.current) {
      const add = document.createElement("button");
      add.type = "button";
      add.dataset.lyricsAction = state.current.has_lyrics ? "edit" : "import";
      add.textContent = state.current.has_lyrics ? "编辑歌词" : "添加歌词";
      empty.append(add);
    }
    els.lyrics.append(empty);
    return;
  }

  for (let index = 0; index < state.lyrics.length; index += 1) {
    const line = state.lyrics[index];
    const node = document.createElement("div");
    node.className = "lyric-line";
    node.tabIndex = 0;
    node.setAttribute("role", "button");
    node.setAttribute("aria-label", `跳转到 ${formatTime(line.time || 0)}`);
    node.dataset.startTime = String(line.time ?? 0);
    node.dataset.endTime = String(state.lyrics[index + 1]?.time ?? Infinity);
    node.innerHTML = lineText(line);
    const selectLine = () => {
      if (!audioPlayable(state.current)) return;
      seekAudioTo(Number(line.time || 0), { play: true });
    };
    node.addEventListener("click", selectLine);
    node.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      selectLine();
    });
    els.lyrics.append(node);
    state.lyricNodes.push(node);
  }
}

function suspendLyricFollowing() {
  state.followLyrics = false;
  if (els.resumeLyrics) els.resumeLyrics.hidden = !state.lyrics.length;
}

function scrollToActiveLyric() {
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  state.activeLine?.scrollIntoView({ behavior, block: "center" });
}

function resumeLyricFollowing() {
  state.followLyrics = true;
  if (els.resumeLyrics) els.resumeLyrics.hidden = true;
  highlightCurrentLyric();
  scrollToActiveLyric();
}

function seekAudioTo(time, { play = false } = {}) {
  const target = Math.max(0, Number(time) || 0);
  const intent = currentAudioIntent();
  if (intent) {
    intent.time = target;
    if (play) intent.shouldPlay = true;
    notifyPlaybackChange();
    return;
  }
  cancelPendingSeek?.();
  const token = audioSourceToken;
  const applySeek = () => {
    if (token !== audioSourceToken) return;
    const duration = Number(els.audio.duration);
    els.audio.currentTime = Number.isFinite(duration) && duration > 0 ? Math.min(target, duration) : target;
    if (play) playCurrentAudio();
    highlightCurrentLyric();
  };

  if (els.audio.readyState >= 1) {
    applySeek();
    return;
  }

  const cleanup = () => {
    els.audio.removeEventListener("loadedmetadata", onReady);
    els.audio.removeEventListener("canplay", onReady);
    if (cancelPendingSeek === cleanup) cancelPendingSeek = null;
  };
  const onReady = () => {
    cleanup();
    applySeek();
  };
  cancelPendingSeek = cleanup;
  els.audio.addEventListener("loadedmetadata", onReady, { once: true });
  els.audio.addEventListener("canplay", onReady, { once: true });
}

function resetAudioElement() {
  audioSourceToken += 1;
  pendingAudioIntent = null;
  cancelPendingSeek?.();
  const rate = els.audio.playbackRate || 1;
  els.audio.pause();
  els.audio.removeAttribute("src");
  els.audio.load();
  els.audio.defaultPlaybackRate = rate;
  els.audio.playbackRate = rate;
  try {
    els.audio.currentTime = 0;
  } catch {
    // Some WebView builds reject currentTime changes while no media is attached.
  }
}

function syncAudioSource({ preserveTime = true } = {}) {
  if (!audioPlayable(state.current)) return;
  const previous = currentAudioIntent();
  const key = Number(els.keySlider.value);
  const sourceUrl = audioSourceUrl(state.current, key);
  const currentTime = preserveTime ? (previous?.time ?? els.audio.currentTime) || 0 : 0;
  const rate = previous?.rate || els.audio.playbackRate || 1;
  const shouldPlay = previous ? previous.shouldPlay : !els.audio.paused;
  const token = ++audioSourceToken;
  cancelPendingSeek?.();
  const intent = {
    songName: state.current.name, songToken: currentSongToken, key, time: currentTime,
    rate, shouldPlay, token, waitingForDownload: !sourceUrl,
  };
  pendingAudioIntent = intent;
  els.keyOutput.value = String(key);
  if (els.keySummaryValue) els.keySummaryValue.textContent = key > 0 ? `+${key}` : String(key);
  els.audio.pause();
  els.audio.defaultPlaybackRate = rate;
  if (!sourceUrl) {
    els.audio.removeAttribute("src");
    els.audio.load();
    els.audio.playbackRate = rate;
    if (remoteAudioAvailable(state.current) && typeof window.UtaPracticeAndroid?.ensureAudio === "function") {
      els.songAvailability.textContent = `${songAvailabilityText(state.current)} · 正在下载音频…`;
      try {
        window.UtaPracticeAndroid.ensureAudio(intent.songName, String(key));
      } catch (error) {
        intent.shouldPlay = false;
        reportAudioPlaybackError(error);
      }
    }
    notifyPlaybackChange();
    return;
  }
  els.audio.addEventListener("loadedmetadata", () => {
    if (token !== audioSourceToken || currentAudioIntent() !== intent) return;
    const duration = Number(els.audio.duration);
    els.audio.playbackRate = intent.rate;
    els.audio.currentTime = Number.isFinite(duration) && duration > 0 ? Math.min(intent.time, duration) : intent.time;
    pendingAudioIntent = null;
    els.songAvailability.textContent = songAvailabilityText(state.current);
    if (intent.shouldPlay) playCurrentAudio();
    highlightCurrentLyric();
    notifyPlaybackChange();
  }, { once: true });
  els.audio.src = sourceUrl;
  els.audio.load();
  els.audio.playbackRate = rate;
  notifyPlaybackChange();
}

async function loadSongs() {
  state.songs = await requestJson("/api/songs");
  renderSongSelect();
  window.dispatchEvent(new CustomEvent("utapractice:librarychange", { detail: { songs: state.songs } }));
  return state.songs;
}

// Resolves to the committed song, or null when a newer request supersedes it.
// Playback options also apply while Android downloads the requested song/key.
async function loadSong(name, { play = false, time = 0, rate } = {}) {
  if (!name) return null;
  const requestToken = ++songRequestToken;
  let song;
  try {
    song = await requestJson(`/api/songs/${encodeURIComponent(name)}`);
  } catch (error) {
    if (requestToken !== songRequestToken) return null;
    throw error;
  }
  if (requestToken !== songRequestToken) return null;
  currentSongToken = requestToken;
  state.current = song;
  state.lyrics = song.lyrics || [];

  els.emptyState.hidden = true;
  els.practiceHeader.hidden = audioPlayable(song);
  els.practiceSongTitle.textContent = songLabel(song);
  els.practiceSongStatus.textContent = !audioPlayable(song) ? (song.has_audio ? "音频格式暂不支持，仍可查看歌词" : "仅有歌词，可以稍后添加音频") : "";
  els.songPanel.hidden = false;
  els.settingsPanel.hidden = false;
  els.songTitle.textContent = songTitle(song);
  const canPlay = audioPlayable(song);
  els.songAvailability.textContent = songAvailabilityText(song);
  els.keySlider.value = String(song.saved_key || 0);
  els.keyOutput.value = String(song.saved_key || 0);
  if (els.keySummaryValue) {
    const savedKey = Number(song.saved_key || 0);
    els.keySummaryValue.textContent = savedKey > 0 ? `+${savedKey}` : String(savedKey);
  }
  els.rangeInput.value = song.range || "";
  els.learnedInput.checked = Boolean(song.learned);
  els.keyField.hidden = !canPlay;
  els.saveKey.disabled = !canPlay;
  els.resetKey.disabled = !canPlay;
  els.controls.hidden = !canPlay;
  els.floatingControls.hidden = !canPlay;
  resetAudioElement();
  resetAB();

  if (Number.isFinite(rate) && rate > 0) {
    els.audio.defaultPlaybackRate = rate;
    els.audio.playbackRate = rate;
  }
  if (canPlay) {
    syncAudioSource({ preserveTime: false });
    const intent = currentAudioIntent();
    if (intent) {
      intent.time = Math.max(0, Number(time) || 0);
      intent.shouldPlay = Boolean(play);
    }
  }
  state.followLyrics = true;
  if (els.resumeLyrics) els.resumeLyrics.hidden = true;
  renderLyrics();
  els.songSelect.value = song.name;
  window.dispatchEvent(new CustomEvent("utapractice:songchange", { detail: { song } }));
  notifyPlaybackChange();
  return song;
}

async function refreshSongsAfterLibraryMutation(affectedName = "") {
  const previousCurrent = state.current?.name || "";
  const requestToken = songRequestToken;
  await loadSongs();
  // Importing another song must not interrupt listening or supersede a user selection.
  if (songRequestToken !== requestToken) return;
  const stillExists = state.songs.some((song) => song.name === previousCurrent);
  if (stillExists && affectedName && affectedName !== previousCurrent) return;
  const reloadName = [stillExists ? previousCurrent : affectedName, state.songs[0]?.name]
    .find((name) => name && state.songs.some((song) => song.name === name));
  if (!reloadName) return;
  const pending = currentAudioIntent();
  const position = pending?.time ?? els.audio.currentTime;
  const rate = pending?.rate ?? els.audio.playbackRate;
  const play = isPlaybackRequested();
  const ab = { ...state.ab };
  const loaded = await loadSong(reloadName, { time: position, rate, play });
  if (loaded && previousCurrent) { state.ab = ab; updateABStatus(); }
}

function highlightCurrentLyric() {
  if (!audioPlayable(state.current)) return;
  if (enforceABLoop()) return;
  const currentTime = els.audio.currentTime;
  const lines = state.lyricNodes;
  for (const line of lines) {
    const start = Number(line.dataset.startTime);
    const end = Number(line.dataset.endTime);
    if (currentTime >= start && currentTime < end) {
      if (line !== state.activeLine) {
        state.activeLine?.classList.remove("active");
        line.classList.add("active");
        state.activeLine = line;
        if (state.followLyrics) scrollToActiveLyric();
      }
      return;
    }
  }
  state.activeLine?.classList.remove("active");
  state.activeLine = null;
}

function enforceABLoop() {
  if (!audioPlayable(state.current) || !abLoopActive() || els.audio.paused) return false;
  const currentTime = els.audio.currentTime || 0;
  if (currentTime >= state.ab.b) {
    els.audio.currentTime = state.ab.a;
    playCurrentAudio();
    return true;
  }
  return false;
}

window.UtaPracticeKeepAliveTick = () => {
  enforceABLoop();
  syncAndroidLoopKeepAlive();
};

async function saveMeta(patch, message, name = state.current?.name) {
  if (!name) return;
  const result = await requestJson(`/api/songs/${encodeURIComponent(name)}/meta`, {
    method: "POST",
    body: JSON.stringify(patch),
  });
  if (state.current?.name === name) Object.assign(state.current, result.info || {});
  const song = state.songs.find((item) => item.name === name);
  if (song) Object.assign(song, result.info || {});
  renderLibraryList();
  window.UtaShell?.updatePlayer();
  showToast(message);
}

async function uploadFiles({ input, fieldName, url, statusEl, button, formFields = {}, successMessage = "上传完成" }) {
  const files = Array.from(input?.files || []);
  if (!files.length) {
    setUploadStatus(statusEl, "请先选择文件", "error");
    return;
  }
  const data = new FormData();
  for (const file of files) data.append(fieldName, file);
  for (const [key, value] of Object.entries(formFields)) {
    if (value) data.append(key, value);
  }

  if (button) button.disabled = true;
  setUploadStatus(statusEl, `正在上传 ${files.length} 个文件...`);
  try {
    const result = await requestJson(url, { method: "POST", body: data });
    input.value = "";
    await refreshSongsAfterLibraryMutation(result.song_name || formFields.target_song || formFields.song_name);
    const count = Array.isArray(result.saved) ? result.saved.length : files.length;
    setUploadStatus(statusEl, `上传完成：${count} 个文件`, "success");
    showToast(successMessage);
  } catch (error) {
    setUploadStatus(statusEl, error.message, "error");
    showToast(error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

function importAndroidAudioFile() {
  const targetSong = els.audioTargetSongSelect?.value || "";
  if (!hasAndroidBridge()) return false;
  if (els.audioUploadButton) els.audioUploadButton.disabled = true;
  setUploadStatus(els.audioUploadStatus, targetSong ? `请选择要绑定到「${targetSong}」的音频` : "请选择要导入的音频");
  try {
    window.UtaPracticeAndroid.chooseAudioForSong(targetSong);
  } catch (error) {
    if (els.audioUploadButton) els.audioUploadButton.disabled = false;
    setUploadStatus(els.audioUploadStatus, error.message, "error");
  }
  return true;
}

async function uploadAudioFiles() {
  if (importAndroidAudioFile()) return;
  const files = Array.from(els.audioUploadInput?.files || []);
  const target_song = els.audioTargetSongSelect?.value || "";
  if (target_song && files.length !== 1) {
    setUploadStatus(els.audioUploadStatus, "关联歌词时只能上传一个音频文件", "error");
    return;
  }
  await uploadFiles({
    input: els.audioUploadInput,
    fieldName: "audio",
    url: "/api/upload/audio",
    statusEl: els.audioUploadStatus,
    button: els.audioUploadButton,
    formFields: { target_song },
    successMessage: "音频上传完成",
  });
}

function importAndroidLyricsFile() {
  const targetSong = els.lyricsTargetSongSelect?.value || "";
  const songName = els.lyricsSongNameInput?.value.trim() || "";
  if (!hasAndroidBridge()) return false;
  if (els.lyricsUploadButton) els.lyricsUploadButton.disabled = true;
  const label = targetSong || songName;
  setUploadStatus(els.lyricsUploadStatus, label ? `请选择要导入到「${label}」的歌词` : "请选择要导入的歌词");
  try {
    window.UtaPracticeAndroid.chooseLyricsForSong(targetSong || songName, els.lyricsArtistInput?.value.trim() || "");
  } catch (error) {
    if (els.lyricsUploadButton) els.lyricsUploadButton.disabled = false;
    setUploadStatus(els.lyricsUploadStatus, error.message, "error");
  }
  return true;
}

async function uploadLyricsFiles() {
  if (importAndroidLyricsFile()) return;
  const files = Array.from(els.lyricsUploadInput?.files || []);
  const target_song = els.lyricsTargetSongSelect?.value || "";
  const song_name = els.lyricsSongNameInput?.value.trim() || "";
  const artist = els.lyricsArtistInput?.value.trim() || "";
  const album = els.lyricsAlbumInput?.value.trim() || "";
  if (target_song && files.length !== 1) {
    setUploadStatus(els.lyricsUploadStatus, "关联歌曲时只能上传一个歌词文件", "error");
    return;
  }
  await uploadFiles({
    input: els.lyricsUploadInput,
    fieldName: "lyrics",
    url: "/api/upload/lyrics",
    statusEl: els.lyricsUploadStatus,
    button: els.lyricsUploadButton,
    formFields: { target_song, song_name, artist, album },
    successMessage: "歌词上传完成",
  });
}

async function saveLyricsText() {
  const target_song = els.lyricsTargetSongSelect?.value || "";
  const song_name = els.lyricsSongNameInput?.value.trim() || "";
  const lyrics_text = els.lyricsTextInput?.value.trim() || "";
  const lyrics_type = els.lyricsTextType?.value || "lrc";
  const artist = els.lyricsArtistInput?.value.trim() || "";
  const album = els.lyricsAlbumInput?.value.trim() || "";
  if (!target_song && !song_name) {
    setUploadStatus(els.lyricsTextStatus, "请选择已有歌曲或填写新歌词歌名", "error");
    return;
  }
  if (!lyrics_text) {
    setUploadStatus(els.lyricsTextStatus, "请先输入歌词内容", "error");
    return;
  }

  els.saveLyricsText.disabled = true;
  setUploadStatus(els.lyricsTextStatus, "正在保存输入歌词...");
  try {
    const result = await requestJson("/api/upload/lyrics-text", {
      method: "POST",
      body: JSON.stringify({ target_song, song_name, artist, album, lyrics_text, lyrics_type }),
    });
    await refreshSongsAfterLibraryMutation(result.song_name || target_song || song_name);
    setUploadStatus(els.lyricsTextStatus, `已保存：${result.song_name}`, "success");
    showToast("歌词已保存");
  } catch (error) {
    setUploadStatus(els.lyricsTextStatus, error.message, "error");
    showToast(error.message);
  } finally {
    els.saveLyricsText.disabled = false;
  }
}

async function loadSettings() {
  const settings = await requestJson("/api/settings");
  els.baseUrlInput.value = settings.base_url || "";
  els.modelInput.value = settings.model || "";
  els.apiKeyInput.placeholder = settings.has_api_key ? "已保存，留空则不修改" : "尚未保存 API Key";
  els.aiSettingsStatus.textContent = settings.has_api_key
    ? `当前状态：已保存 API Key，模型 ${settings.model || "未设置"}`
    : "当前状态：尚未保存 API Key";
}

function jobStatusLabel(status) {
  const labels = { queued: "排队中", running: "生成中", done: "已完成", failed: "失败", stopped: "已停止", warning: "异常完成" };
  return labels[status] || status || "未知";
}

function jobStepMessages(job) {
  return (job.steps || []).map((step) => String(step.message || step || ""));
}

function jobHasFinalFailureLog(job) {
  return job.status === "done" && jobStepMessages(job).some((message) => {
    if (message.includes("次失败")) return false;
    return message.includes("段失败") || message.includes("生成失败") || message.includes("校验失败");
  });
}

function jobTypeLabel(job) {
  if (job.type === "generate_ruby_from_rows") return "歌词注音生成";
  return "历史任务（旧流程）";
}

function workspaceJobReadyForOpen(job) {
  return job.type === "generate_ruby_from_rows" && job.status === "done" && !jobHasFinalFailureLog(job);
}

async function openWorkspaceJob(job) {
  if (!job?.song_name) return;
  setPage("search");
  await loadWorkspace(job.song_name);
  await previewGenerated({ refreshWorkspace: true });
  document.getElementById("generatedResults")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderJobs(jobs) {
  els.jobList.innerHTML = "";
  if (!jobs.length) {
    const empty = document.createElement("p");
    empty.className = "meta-line";
    empty.textContent = "暂无任务";
    els.jobList.append(empty);
    return;
  }

  for (const job of jobs.slice(0, 12)) {
    const displayStatus = jobHasFinalFailureLog(job) ? "warning" : job.status;
    const item = document.createElement("article");
    item.className = `job-item ${displayStatus || ""}`;

    const title = document.createElement("div");
    title.className = "job-title";
    title.innerHTML = `<strong>${escapeHtml(job.song_name || "未命名")}</strong><span>${jobStatusLabel(displayStatus)}</span>`;
    item.append(title);

    const meta = document.createElement("p");
    meta.className = "meta-line";
    const runningSeconds =
      job.duration_seconds == null && job.started_at && job.status === "running"
        ? (Date.now() - new Date(job.started_at).getTime()) / 1000
        : job.duration_seconds;
    const duration = runningSeconds == null ? "" : ` · AI 用时 ${formatDuration(runningSeconds)}`;
    const progress = Number.isFinite(Number(job.progress)) ? ` · ${Number(job.progress)}%` : "";
    const updatedAt = formatDateTime(job.updated_at || job.created_at);
    meta.textContent = `${jobTypeLabel(job)}${progress}${duration}${updatedAt ? ` · ${updatedAt}` : ""}`;
    item.append(meta);

    if (Number.isFinite(Number(job.progress))) {
      const progressBar = document.createElement("div");
      progressBar.className = "job-progress";
      progressBar.innerHTML = `<span style="width:${Math.max(0, Math.min(100, Number(job.progress)))}%"></span>`;
      item.append(progressBar);
    }

    const stepMessages = jobStepMessages(job);
    if (stepMessages.length) {
      const latest = document.createElement("p");
      latest.className = "job-latest-step";
      latest.textContent = stepMessages[stepMessages.length - 1];
      item.append(latest);
    }

    if (stepMessages.length > 1) {
      const details = document.createElement("details");
      details.className = "job-log-details";
      details.open = displayStatus === "failed" || displayStatus === "warning";
      const summary = document.createElement("summary");
      summary.textContent = `查看过程（${stepMessages.length} 条）`;
      details.append(summary);
      const allSteps = document.createElement("div");
      allSteps.className = "job-steps";
      for (const message of stepMessages) {
        const line = document.createElement("div");
        line.className = "job-step-line";
        line.textContent = message;
        allSteps.append(line);
      }
      details.append(allSteps);
      item.append(details);
    }

    if (job.status === "queued" || job.status === "running") {
      const stopButton = document.createElement("button");
      stopButton.type = "button";
      stopButton.textContent = job.stop_requested ? "停止中..." : "停止";
      stopButton.disabled = Boolean(job.stop_requested);
      stopButton.addEventListener("click", async () => {
        await requestJson(`/api/convert-jobs/${encodeURIComponent(job.id)}/stop`, { method: "POST", body: JSON.stringify({}) });
        await loadJobs();
        scheduleJobPolling();
      });
      item.append(stopButton);
    }
    if ((job.status === "failed" || job.status === "stopped") && job.type === "generate_ruby_from_rows") {
      const retryButton = document.createElement("button");
      retryButton.type = "button";
      retryButton.textContent = "重试";
      retryButton.className = "job-retry-button";
      retryButton.addEventListener("click", async () => {
        try {
          await requestJson(`/api/convert-jobs/${encodeURIComponent(job.id)}/retry`, { method: "POST", body: JSON.stringify({}) });
          await loadJobs();
          scheduleJobPolling();
          showToast("已重新加入队列");
        } catch (error) {
          showToast(error.message);
        }
      });
      item.append(retryButton);
    }
    if (workspaceJobReadyForOpen(job)) {
      const actions = document.createElement("div");
      actions.className = "job-actions";

      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "打开生成结果";
      button.addEventListener("click", async () => {
        try {
          await openWorkspaceJob(job);
        } catch (error) {
          showToast(error.message);
        }
      });
      actions.append(button);
      item.append(actions);
    } else if (job.status === "done" && job.type !== "generate_ruby_from_rows") {
      const note = document.createElement("p");
      note.className = "meta-line";
      note.textContent = "历史任务已完成，结果已写入正式歌词";
      item.append(note);
    }
    if (["done", "failed", "stopped"].includes(job.status)) {
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "job-delete-button";
      deleteButton.textContent = "删除";
      deleteButton.title = "删除任务";
      deleteButton.setAttribute("aria-label", "删除任务");
      deleteButton.addEventListener("click", async () => {
        const accepted = await confirmOperation({
          title: "删除任务记录",
          message: `确定删除「${job.song_name || "未命名"}」的任务记录吗？已经生成的歌词不会受影响。`,
          actionLabel: "删除记录",
        });
        if (!accepted) return;
        await requestJson(`/api/convert-jobs/${encodeURIComponent(job.id)}`, { method: "DELETE" });
        await loadJobs();
      });
      item.prepend(deleteButton);
    }
    els.jobList.append(item);
  }
}

async function loadJobs() {
  const jobs = await requestJson("/api/convert-jobs");
  renderJobs(jobs);
  return jobs;
}

function scheduleJobPollingIfNeeded(jobs) {
  if (jobs.some((job) => job.status === "queued" || job.status === "running")) scheduleJobPolling();
}

function scheduleJobPolling() {
  if (jobPollTimer) clearInterval(jobPollTimer);
  jobPollTimer = setInterval(async () => {
    try {
      const jobs = await loadJobs();
      if (!jobs.some((job) => job.status === "queued" || job.status === "running")) {
        clearInterval(jobPollTimer);
        jobPollTimer = null;
        if (state.current?.name) await refreshSongsAfterLibraryMutation(state.current.name);
      }
    } catch {
      clearInterval(jobPollTimer);
      jobPollTimer = null;
    }
  }, 2500);
}

function workspaceName() {
  return (els.workspaceSongName.value || state.workspace.selectedResult?.title || "").trim();
}

function setWorkspaceStatus(message) {
  els.workspaceStatus.textContent = message;
}

function setSearchLyricsStatus(message) {
  if (els.searchLyricsStatus) els.searchLyricsStatus.textContent = message;
}

function renderSearchResults() {
  els.searchResults.innerHTML = "";
  els.searchSummary.textContent = state.workspace.results.length ? `${state.workspace.results.length} 条结果` : "暂无结果";
  state.workspace.results.forEach((result, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "search-result";
    button.dataset.index = String(index);
    button.innerHTML = `
      <strong>${escapeHtml(result.title || "未命名")}</strong>
      <span>${escapeHtml(result.artist || "未知歌手")} · ${escapeHtml(result.album || "未知专辑")}</span>
      <em>${escapeHtml(result.provider)} · ${result.duration ? formatTime(result.duration) : "未知时长"} · ${result.has_translation ? "含翻译" : "无翻译"}${result.has_roman ? " · 含注音" : ""}${result.has_word_timing ? " · 含逐字" : ""}</em>
    `;
    button.addEventListener("click", () => selectSearchResult(index));
    els.searchResults.append(button);
  });
}

function renderMergedRows(rows) {
  if (!els.mergedPreview) return;
  els.mergedPreview.innerHTML = "";
  if (!rows?.length) {
    els.mergedPreview.textContent = "暂无可预览内容";
    return;
  }
  for (const row of rows) {
    const item = document.createElement("div");
    item.className = "merged-row";
    item.innerHTML = `
      <span>${formatTime(row.time)}</span>
      <strong>${escapeHtml(row.original || "")}</strong>
      ${row.translation ? `<small>${escapeHtml(row.translation)}</small>` : ""}
      ${row.roman ? `<small>${escapeHtml(row.roman)}</small>` : ""}
    `;
    els.mergedPreview.append(item);
  }
}

function renderGenerated(lyrics) {
  els.generatedPreviewBox.innerHTML = "";
  els.generatedSummary.textContent = lyrics?.length ? `${lyrics.length} 行` : "尚未生成";
  if (!lyrics?.length) {
    els.generatedPreviewBox.textContent = "暂无生成结果";
    return;
  }
  const results = document.getElementById("generatedResults");
  if (results) results.open = true;
  window.UtaShell?.showLyricsWorkspace?.("generatedResults");
  for (const line of lyrics) {
    const item = document.createElement("div");
    item.className = "generated-row";
    item.innerHTML = `
      <span>${formatTime(line.time)}</span>
      <strong>${sanitizeLyricsHtml(line.original_html || "")}</strong>
      ${line.translation ? `<small>${escapeHtml(line.translation)}</small>` : ""}
      ${line.roman ? `<small>${escapeHtml(line.roman)}</small>` : ""}
    `;
    els.generatedPreviewBox.append(item);
  }
}

function workspaceMatchesEditor(workspace) {
  if (!workspace) return false;
  return (
    (workspace.song_name || "") === workspaceName() &&
    (workspace.artist || "") === els.workspaceArtist.value.trim() &&
    (workspace.original_lrc || "") === els.workspaceOriginalLrc.value &&
    (workspace.translation_lrc || "") === els.workspaceTranslationLrc.value &&
    (workspace.roman_lrc || "") === els.workspaceRomanLrc.value
  );
}

function workspaceEditorIsEmpty() {
  return (
    !els.workspaceArtist.value.trim() &&
    !els.workspaceOriginalLrc.value &&
    !els.workspaceTranslationLrc.value &&
    !els.workspaceRomanLrc.value
  );
}

function workspaceHasGenerated(workspace) {
  return (
    workspaceMatchesEditor(workspace) &&
    workspace.status === "generated" &&
    Array.isArray(workspace.generated_lyrics) &&
    workspace.generated_lyrics.length > 0
  );
}

function clearGeneratedPreview(message) {
  window.UtaLocalLyrics?.invalidate();
  renderGenerated([]);
  if (state.workspace.data) {
    state.workspace.data.generated_lyrics = [];
    if (message) state.workspace.data.status = "draft";
  }
  if (message) setWorkspaceStatus(message);
}

function populateWorkspace(workspace) {
  window.UtaLocalLyrics?.invalidate();
  const workshop = document.getElementById("lyricsWorkshop");
  if (workshop) workshop.open = true;
  window.UtaShell?.showLyricsWorkspace?.("lyricsWorkshop");
  state.workspace.data = workspace;
  els.workspaceSongName.value = workspace.song_name || workspaceName();
  els.workspaceArtist.value = workspace.artist || "";
  if (els.workspaceEditorSong) {
    els.workspaceEditorSong.textContent = `正在编辑：${workspace.song_name || ""}`;
  }
  els.workspaceOriginalLrc.value = workspace.original_lrc || "";
  els.workspaceTranslationLrc.value = workspace.translation_lrc || "";
  els.workspaceRomanLrc.value = workspace.roman_lrc || "";
  renderMergedRows(workspace.line_rows || []);
  renderGenerated(workspace.generated_lyrics || []);
}

function renderPreview(preview) {
  window.UtaLocalLyrics?.invalidate();
  const workshop = document.getElementById("lyricsWorkshop");
  if (workshop) workshop.open = true;
  window.UtaShell?.showLyricsWorkspace?.("lyricsWorkshop");
  state.workspace.preview = preview;
  els.workspaceOriginalLrc.value = preview.original_lrc || "";
  els.workspaceTranslationLrc.value = preview.translation_lrc || "";
  els.workspaceRomanLrc.value = preview.roman_lrc || "";
  renderMergedRows(preview.line_rows || []);
  clearGeneratedPreview("已切换来源预览，旧生成结果已隐藏");
}

async function selectSearchResult(index) {
  const result = state.workspace.results[index];
  if (!result) return;
  state.workspace.selectedResult = result;
  // 选中结果后使用实际曲名，确保草稿、任务和正式歌词名称一致。
  if (result.title) els.workspaceSongName.value = result.title;
  if (els.workspaceArtist) els.workspaceArtist.value = result.artist || "";
  if (els.workspaceAlbum) els.workspaceAlbum.value = result.album || "";
  els.searchResults.querySelectorAll(".search-result").forEach((node) => node.classList.toggle("active", Number(node.dataset.index) === index));
  const message = `正在预览：${result.provider} · ${result.title || ""}`;
  setWorkspaceStatus(message);
  setSearchLyricsStatus(message);
  try {
    const preview = await requestJson("/api/lyrics-preview", {
      method: "POST",
      body: JSON.stringify({ result }),
    });
    renderPreview(preview);
    const doneMessage = `已预览 ${result.provider} 版本，尚未保存`;
    setWorkspaceStatus(doneMessage);
    setSearchLyricsStatus(doneMessage);
  } catch (error) {
    setWorkspaceStatus(`预览失败：${error.message}`);
    setSearchLyricsStatus(`预览失败：${error.message}`);
    showToast("预览失败");
  }
}

let searchRequestRevision = 0;
async function searchAll() {
  const songName = (document.getElementById("searchQueryInput")?.value ?? workspaceName()).trim();
  if (!songName) {
    showToast("请先输入歌曲名");
    return;
  }
  const revision = ++searchRequestRevision;
  const starting = "正在同时搜索歌词来源与网易云歌曲...";
  setWorkspaceStatus(starting);
  setSearchLyricsStatus(starting);
  if (typeof window.searchNeteaseSongs === "function") {
    window.searchNeteaseSongs(songName).catch(() => {});
  }
  try {
    const payload = {
      song_name: songName,
      artist: (document.getElementById("searchArtistInput")?.value ?? els.workspaceArtist.value).trim(),
      album: (document.getElementById("searchAlbumInput")?.value ?? els.workspaceAlbum.value).trim(),
      provider: els.workspaceProvider.value,
      duration:
        state.current?.name === songName && Number.isFinite(els.audio.duration) && els.audio.duration > 0
          ? Math.round(els.audio.duration)
          : null,
    };
    const result = await requestJson("/api/lyrics-search", { method: "POST", body: JSON.stringify(payload) });
    if (revision !== searchRequestRevision) return;
    state.workspace.results = result.results || [];
    state.workspace.selectedResult = null;
    state.workspace.preview = null;
    renderSearchResults();
    clearGeneratedPreview();
    const errorCount = Object.keys(result.errors || {}).length;
    const doneMessage = state.workspace.results.length
      ? `找到 ${state.workspace.results.length} 条歌词${errorCount ? `，${errorCount} 个来源失败` : ""}`
      : errorCount
        ? `搜索完成，但 ${errorCount} 个来源均失败`
        : "没有找到歌词";
    setWorkspaceStatus(doneMessage);
    setSearchLyricsStatus(errorCount ? `${errorCount} 个歌词来源暂不可用` : "");
  } catch (error) {
    if (revision !== searchRequestRevision) return;
    const failedMessage = `搜索失败：${error.message}`;
    setWorkspaceStatus(failedMessage);
    setSearchLyricsStatus("歌词搜索暂不可用，请稍后重试");
    showToast("搜索失败");
  } finally {
    els.searchLyrics.disabled = false;
  }
}

function workspacePayload() {
  const current = state.workspace.data;
  const originalLrc = els.workspaceOriginalLrc.value;
  const translationLrc = els.workspaceTranslationLrc.value;
  const romanLrc = els.workspaceRomanLrc.value;
  const sourceUnchanged =
    current &&
    current.original_lrc === originalLrc &&
    current.translation_lrc === translationLrc &&
    current.roman_lrc === romanLrc;
  return {
    song_name: workspaceName(),
    artist: els.workspaceArtist.value.trim(),
    source: current?.source || {
      provider: state.workspace.selectedResult?.provider || "",
      song_id: state.workspace.selectedResult?.source_song_id || "",
      album: state.workspace.selectedResult?.album || "",
      duration: state.workspace.selectedResult?.duration ?? null,
    },
    original_lrc: originalLrc,
    translation_lrc: translationLrc,
    roman_lrc: romanLrc,
    generated_lyrics: sourceUnchanged ? current.generated_lyrics || [] : [],
  };
}

async function saveWorkspace({ silent = false } = {}) {
  const payload = workspacePayload();
  if (!payload.song_name) throw new Error("Song name is required");
  if (!payload.original_lrc.trim()) throw new Error("原文 LRC 不能为空");
  const workspace = await requestJson(`/api/lyrics-workspace/${encodeURIComponent(payload.song_name)}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  populateWorkspace(workspace);
  if (!silent) {
    setWorkspaceStatus("歌词草稿已保存");
    showToast("草稿已保存");
  }
  return workspace;
}

async function loadWorkspace(name) {
  const workspace = await requestJson(`/api/lyrics-workspace/${encodeURIComponent(name)}`);
  populateWorkspace(workspace);
  setWorkspaceStatus(`已载入歌词草稿：${workspace.song_name}`);
  return workspace;
}

async function realignWorkspace() {
  const saved = await saveWorkspace({ silent: true });
  const workspace = await requestJson(`/api/lyrics-align/${encodeURIComponent(saved.song_name)}`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  populateWorkspace(workspace);
  setWorkspaceStatus("已重新对齐，生成结果已清空");
  showToast("已重新对齐");
}

async function generateWorkspaceRuby() {
  if (state.workspace.data) {
    state.workspace.data.generated_lyrics = [];
    state.workspace.data.status = "draft";
  }
  renderGenerated([]);
  const workspace = await saveWorkspace({ silent: true });
  workspace.status = "generating";
  workspace.generated_lyrics = [];
  workspace.errors = [];
  populateWorkspace(workspace);
  setWorkspaceStatus("正在提交 AI 生成任务...");
  const job = await requestJson("/api/convert-jobs", {
    method: "POST",
    body: JSON.stringify({
      type: "generate_ruby_from_rows",
      song_name: workspace.song_name,
      concurrency: 4,
    }),
  });
  setWorkspaceStatus(`任务已加入后台队列：${job.song_name}`);
  await loadJobs();
  scheduleJobPolling();
  showToast("后台任务已提交");
}

async function previewGenerated({ refreshWorkspace = false } = {}) {
  const name = workspaceName();
  if (!name) {
    showToast("请先输入歌曲名");
    return;
  }
  const workspace = refreshWorkspace
    ? await loadWorkspace(name)
    : await requestJson(`/api/lyrics-workspace/${encodeURIComponent(name)}`);
  if (!workspaceMatchesEditor(workspace)) {
    if (workspaceEditorIsEmpty()) {
      populateWorkspace(workspace);
    } else {
      clearGeneratedPreview("当前内容和已保存草稿不一致，请先保存并重新生成");
      showToast("没有当前内容对应的生成结果");
      return;
    }
  }
  if (!workspaceHasGenerated(workspace)) {
    const message = workspace.status === "generating" ? "当前任务仍在生成中，完成后再预览" : "当前草稿尚未生成结果";
    clearGeneratedPreview(message);
    showToast("暂无可预览的生成结果");
    return;
  }
  populateWorkspace(workspace);
  setWorkspaceStatus(`已载入当前生成结果：${workspace.generated_lyrics.length} 行`);
}

els.filterGroup.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;
  state.filter = button.dataset.filter;
  els.filterGroup.querySelectorAll("button").forEach((node) => node.classList.toggle("active", node === button));
  renderSongSelect();
});
els.aiSettingsForm?.addEventListener("submit", (event) => event.preventDefault());
els.librarySearchInput?.addEventListener("input", () => {
  state.libraryQuery = els.librarySearchInput.value;
  renderLibraryList();
});

els.songSelect.addEventListener("change", () => loadSong(els.songSelect.value));
els.addSongButton?.addEventListener("click", () => setImportPanel("audio"));
els.addLyricsButton?.addEventListener("click", () => setImportPanel("lyrics"));

els.keySlider.addEventListener("input", () => {
  els.keyOutput.value = els.keySlider.value;
  if (els.keySummaryValue) {
    const key = Number(els.keySlider.value);
    els.keySummaryValue.textContent = key > 0 ? `+${key}` : String(key);
  }
});
els.keySlider.addEventListener("change", syncAudioSource);
els.saveKey.addEventListener("click", () => saveMeta({ saved_key: Number(els.keySlider.value) }, "默认 Key 已保存"));
els.resetKey.addEventListener("click", () => {
  els.keySlider.value = "0";
  els.keyOutput.value = "0";
  if (els.keySummaryValue) els.keySummaryValue.textContent = "0";
  syncAudioSource();
});
els.displayMode.addEventListener("change", () => {
  state.displayMode = els.displayMode.value;
  renderLyrics();
});
els.rubyToggle.addEventListener("change", () => {
  state.showRuby = els.rubyToggle.checked;
  renderLyrics();
});
els.alignGroup.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-align]");
  if (!button) return;
  state.align = button.dataset.align;
  els.alignGroup.querySelectorAll("button").forEach((node) => node.classList.toggle("active", node === button));
  renderLyrics();
});
els.rangeInput.addEventListener("change", () => saveMeta({ range: els.rangeInput.value }, "备注已保存"));
els.learnedInput.addEventListener("change", () => saveMeta({ learned: els.learnedInput.checked }, "状态已保存"));
if (els.apkSyncAll) {
  els.apkSyncAll.addEventListener("click", () => {
    if (!hasAndroidBridge()) return;
    els.apkSyncAll.disabled = true;
    els.apkSyncStatus.textContent = "正在同步到本机...";
    setApkSyncProgress(0);
    try {
      window.UtaPracticeAndroid.setServerUrl(els.apkServerUrl.value);
      window.UtaPracticeAndroid.syncAll();
    } catch (error) {
      els.apkSyncStatus.textContent = `同步失败：${error.message}`;
      els.apkSyncAll.disabled = false;
    }
  });
}
els.lyrics.addEventListener("wheel", suspendLyricFollowing, { passive: true });
let lyricTouchStart = null;
els.lyrics.addEventListener("touchstart", (event) => {
  const touch = event.touches[0];
  lyricTouchStart = touch ? { x: touch.clientX, y: touch.clientY } : null;
}, { passive: true });
els.lyrics.addEventListener("touchmove", (event) => {
  const touch = event.touches[0];
  if (touch && lyricTouchStart && Math.hypot(touch.clientX - lyricTouchStart.x, touch.clientY - lyricTouchStart.y) > 8) {
    // Revealing the resume control on touchstart can steal the lyric's click.
    suspendLyricFollowing();
    lyricTouchStart = null;
  }
}, { passive: true });
for (const type of ["touchend", "touchcancel"]) els.lyrics.addEventListener(type, () => { lyricTouchStart = null; }, { passive: true });
els.lyrics.addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(event.key)) suspendLyricFollowing();
});
els.resumeLyrics?.addEventListener("click", resumeLyricFollowing);
els.audio.addEventListener("timeupdate", highlightCurrentLyric);
els.audio.addEventListener("ratechange", () => {
  const intent = currentAudioIntent();
  if (intent) intent.rate = els.audio.playbackRate;
  els.audio.defaultPlaybackRate = els.audio.playbackRate;
});
els.audio.addEventListener("play", () => {
  syncAndroidLoopKeepAlive();
  notifyPlaybackChange();
});
els.audio.addEventListener("pause", () => {
  syncAndroidLoopKeepAlive();
  notifyPlaybackChange();
});
els.audio.addEventListener("ended", () => {
  syncAndroidLoopKeepAlive();
});
els.audio.addEventListener("error", () => {
  syncAndroidLoopKeepAlive();
  reportAudioPlaybackError();
});
els.playButton.addEventListener("click", () => {
  if (!audioPlayable(state.current)) return;
  if (isPlaybackRequested()) pauseCurrentAudio();
  else playCurrentAudio();
});
els.speedButton.addEventListener("click", () => {
  const rates = [1, 0.9, 0.8, 0.5];
  const currentIndex = rates.findIndex((rate) => Math.abs(els.audio.playbackRate - rate) < 0.01);
  const next = rates[(currentIndex + 1) % rates.length];
  els.audio.defaultPlaybackRate = next;
  els.audio.playbackRate = next;
  const intent = currentAudioIntent();
  if (intent) intent.rate = next;
  els.speedButton.textContent = `${next.toFixed(2).replace(".00", "")}x`;
});
els.setAButton.addEventListener("click", () => setABPoint("a"));
els.setBButton.addEventListener("click", () => setABPoint("b"));
els.clearABButton.addEventListener("click", resetAB);
els.mobileABButton.addEventListener("click", cycleMobileAB);
els.mobileABButton.addEventListener("pointerdown", () => els.abHint.classList.add("visible"));
["pointerup", "pointercancel", "pointerleave"].forEach((eventName) => {
  els.mobileABButton.addEventListener(eventName, () => els.abHint.classList.remove("visible"));
});

document.addEventListener("keydown", (event) => {
  if (event.target.closest("input, textarea, select, button, dialog, [contenteditable=true], [role=button]")) return;
  if (event.code === "Space" && audioPlayable(state.current) && state.page === "practice") {
    event.preventDefault();
    els.playButton.click();
  }
});

let lyricsEditorTarget = null;
els.editLyrics.addEventListener("click", () => {
  if (!state.current) return;
  lyricsEditorTarget = { name: state.current.name, saving: false };
  els.saveLyrics.disabled = false;
  els.editorError.textContent = "";
  els.lyricsEditor.value = JSON.stringify(state.lyrics, null, 2);
  els.lyricsDialog.showModal();
});
els.saveLyrics.addEventListener("click", async () => {
  const target = lyricsEditorTarget;
  if (!target || target.saving) return;
  try {
    const nextLyrics = JSON.parse(els.lyricsEditor.value);
    target.saving = true;
    els.saveLyrics.disabled = true;
    els.editorError.textContent = "";
    await requestJson(`/api/songs/${encodeURIComponent(target.name)}/lyrics`, {
      method: "POST",
      body: JSON.stringify(nextLyrics),
    });
    if (state.current?.name === target.name) {
      state.lyrics = nextLyrics;
      state.current.lyrics = nextLyrics;
      state.current.has_lyrics = true;
      state.current.lyrics_type = "json";
      renderLyrics();
    }
    if (lyricsEditorTarget === target) els.lyricsDialog.close();
    showToast("歌词已保存");
  } catch (error) {
    if (lyricsEditorTarget === target) els.editorError.textContent = error.message;
  } finally {
    target.saving = false;
    if (lyricsEditorTarget === target) els.saveLyrics.disabled = false;
  }
});
els.lyricsDialog.addEventListener("close", () => {
  lyricsEditorTarget = null;
  els.saveLyrics.disabled = false;
});
els.confirmRename?.addEventListener("click", async () => {
  const oldName = state.renameTarget;
  const newName = els.renameSongInput.value.trim();
  if (!oldName || !newName) {
    els.renameError.textContent = "请输入新歌名";
    return;
  }
  els.confirmRename.disabled = true;
  els.renameError.textContent = "";
  try {
    const result = await requestJson(`/api/songs/${encodeURIComponent(oldName)}/rename`, {
      method: "POST",
      body: JSON.stringify({ new_name: newName }),
    });
    state.renameTarget = null;
    els.renameDialog.close("save");
    window.dispatchEvent(new CustomEvent("utapractice:songrenamed", { detail: { oldName, newName: result.song_name } }));
    await refreshSongsAfterLibraryMutation(result.song_name);
    showToast("歌曲已重命名");
  } catch (error) {
    els.renameError.textContent = error.message;
  } finally {
    els.confirmRename.disabled = false;
  }
});
els.renameDialog?.addEventListener("close", () => {
  state.renameTarget = null;
  els.renameError.textContent = "";
});

els.audioUploadInput.addEventListener("change", updateAudioUploadStatus);
els.audioTargetSongSelect.addEventListener("change", updateAudioUploadStatus);
els.audioUploadButton.addEventListener("click", uploadAudioFiles);
els.lyricsTargetSongSelect.addEventListener("change", () => {
  updateLyricsUploadStatus();
  updateLyricsTextStatus();
});
els.lyricsSongNameInput.addEventListener("input", updateLyricsTextStatus);
els.lyricsArtistInput?.addEventListener("input", updateLyricsTextStatus);
els.lyricsAlbumInput?.addEventListener("input", updateLyricsTextStatus);
els.lyricsUploadInput.addEventListener("change", updateLyricsUploadStatus);
els.lyricsUploadButton.addEventListener("click", uploadLyricsFiles);
els.lyricsTextType.addEventListener("change", updateLyricsTextStatus);
els.lyricsTextInput.addEventListener("input", updateLyricsTextStatus);
els.saveLyricsText.addEventListener("click", saveLyricsText);
els.saveApiSettings.addEventListener("click", async () => {
  els.saveApiSettings.disabled = true;
  els.aiSettingsStatus.textContent = "当前状态：正在保存接口设置...";
  try {
    await requestJson("/api/settings", {
      method: "POST",
      body: JSON.stringify({
        base_url: els.baseUrlInput.value,
        api_key: els.apiKeyInput.value,
        model: els.modelInput.value,
      }),
    });
    els.apiKeyInput.value = "";
    await loadSettings();
    els.aiSettingsStatus.textContent = "当前状态：接口设置已保存";
    showToast("接口设置已保存");
  } catch (error) {
    els.aiSettingsStatus.textContent = `当前状态：保存失败 - ${error.message}`;
    showToast("接口设置保存失败");
  } finally {
    els.saveApiSettings.disabled = false;
  }
});
els.testApiSettings.addEventListener("click", async () => {
  els.testApiSettings.disabled = true;
  els.aiSettingsStatus.textContent = "当前状态：正在测试连接...";
  try {
    const result = await requestJson("/api/settings/test", { method: "POST", body: JSON.stringify({}) });
    els.aiSettingsStatus.textContent = `当前状态：连接可用，${result.message || "OK"}`;
    showToast("AI 连接测试成功");
  } catch (error) {
    els.aiSettingsStatus.textContent = `当前状态：连接失败 - ${error.message}`;
    showToast("AI 连接测试失败");
  } finally {
    els.testApiSettings.disabled = false;
  }
});

els.searchLyrics.addEventListener("click", () => searchAll());
els.saveWorkspace.addEventListener("click", () => saveWorkspace().catch((error) => showToast(error.message)));
els.realignWorkspace.addEventListener("click", () => realignWorkspace().catch((error) => showToast(error.message)));
document.getElementById("generateWorkspaceAi")?.addEventListener("click", () => generateWorkspaceRuby().catch((error) => {
  setWorkspaceStatus(`提交失败：${error.message}`);
  showToast("提交失败");
}));
els.previewGenerated.addEventListener("click", () => previewGenerated().catch((error) => showToast(error.message)));
els.refreshJobs.addEventListener("click", () => loadJobs().catch((error) => showToast(error.message)));

initAndroidBridge();

// player-ui.js owns application startup and session restoration.
