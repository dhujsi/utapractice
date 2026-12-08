(() => {
  const panel = document.getElementById("neteasePanel");
  if (!panel) return;
  const isAndroid = Boolean(window.UtaPracticeAndroid);
  // 不再隐藏面板：APK 端请求改走 AndroidBridge，经 Java 转发到网易云桥接，绕开 CORS/明文限制。

  document.getElementById("neteaseWithLyrics")?.closest(".check-row")?.remove();

  const els = {
    bridgeUrl: document.getElementById("neteaseBridgeUrl"),
    saveBridge: document.getElementById("neteaseSaveBridge"),
    status: document.getElementById("neteaseStatus"),
    login: document.getElementById("neteaseLogin"),
    logout: document.getElementById("neteaseLogout"),
    qrWrap: document.getElementById("neteaseQrWrap"),
    qrImage: document.getElementById("neteaseQrImage"),
    qrMessage: document.getElementById("neteaseQrMessage"),
    noScanStatus: document.getElementById("neteaseNoScanStatus"),
    countryCode: document.getElementById("neteaseCountryCode"),
    phone: document.getElementById("neteasePhone"),
    captcha: document.getElementById("neteaseCaptcha"),
    sendCaptcha: document.getElementById("neteaseSendCaptcha"),
    captchaLogin: document.getElementById("neteaseCaptchaLogin"),
    cookieInput: document.getElementById("neteaseCookieInput"),
    cookieLogin: document.getElementById("neteaseCookieLogin"),
    query: document.getElementById("neteaseQuery"),
    search: document.getElementById("neteaseSearch"),
    quality: document.getElementById("neteaseQuality"),
    previewReading: document.getElementById("neteasePreviewReading"),
    results: document.getElementById("neteaseResults"),
    resultStatus: document.getElementById("neteaseResultStatus"),
    downloadStatus: document.getElementById("downloadStatus"),
    download: document.getElementById("neteaseDownload"),
    playlistInput: document.getElementById("neteasePlaylistInput"),
    playlistPreview: document.getElementById("neteasePlaylistPreview"),
    playlistImport: document.getElementById("neteasePlaylistImport"),
    playlistStatus: document.getElementById("neteasePlaylistStatus"),
    playlistTracks: document.getElementById("neteasePlaylistTracks"),
    playlistProgress: document.getElementById("neteasePlaylistProgress"),
    playlistProgressBar: document.getElementById("neteasePlaylistProgressBar"),
    playlistProgressText: document.getElementById("neteasePlaylistProgressText"),
    playlistResults: document.getElementById("neteasePlaylistResults"),
  };

  const storageKey = "utapractice.neteaseBridgeBase";
  const state = {
    results: [],
    selectedId: null,
    selectedSong: null,
    searchRevision: 0,
    qrTimer: null,
    statusLoaded: false,
    playlist: null,
    playlistJobId: null,
    playlistTimer: null,
  };

  function defaultBridgeBase() {
    // 空值 = 走同源代理 /api/netease/*（方案 C），规避 CORS / 明文端口 / 8503 不可达。
    return "";
  }

  function loadBridgeBase() {
    let saved = null;
    try { saved = localStorage.getItem(storageKey); } catch { /* Storage may be disabled; use same-origin requests. */ }
    if (saved) {
      const host = window.location.hostname || "127.0.0.1";
      if (saved === `http://${host}:8503` || saved === "http://127.0.0.1:8503") {
        // 旧版自动生成的默认值，平滑迁移到同源代理
        return "";
      }
    }
    return saved || "";
  }

  function bridgeBase() {
    return String(els.bridgeUrl.value || "").trim().replace(/\/+$/, "");
  }

  function setBridgeBase(value) {
    const normalized = String(value || "").trim().replace(/\/+$/, "");
    els.bridgeUrl.value = normalized;
    try { localStorage.setItem(storageKey, normalized); } catch { /* Keep the selected connection for this session. */ }
    if (isAndroid) window.UtaPracticeAndroid.setNeteaseBridgeUrl(normalized);
  }

  function setStatus(message, kind = "") {
    els.status.textContent = message;
    els.status.dataset.kind = kind;
  }

  function setResultStatus(message, kind = "") {
    els.resultStatus.textContent = message;
    els.resultStatus.dataset.kind = kind;
  }

  function setDownloadStatus(message, kind = "") {
    setResultStatus(message, kind);
    els.downloadStatus.textContent = message;
    els.downloadStatus.dataset.kind = kind;
  }

  function setNoScanStatus(message, kind = "") {
    els.noScanStatus.textContent = message;
    els.noScanStatus.dataset.kind = kind;
  }

  async function sendCaptcha() {
    const phone = String(els.phone.value || "").trim();
    if (!/^[0-9+]{5,20}$/.test(phone)) {
      setNoScanStatus("请先输入正确的手机号", "error");
      return;
    }
    els.sendCaptcha.disabled = true;
    try {
      setNoScanStatus("正在发送验证码...");
      const payload = await bridgeRequest("/api/netease/captcha/sent", {
        method: "POST",
        body: JSON.stringify({ phone, countrycode: String(els.countryCode.value || "86").trim() }),
      });
      setNoScanStatus(payload.message || "验证码已发送", "success");
    } catch (error) {
      setNoScanStatus(error.message, "error");
    } finally {
      els.sendCaptcha.disabled = false;
    }
  }

  async function loginWithCaptcha() {
    const phone = String(els.phone.value || "").trim();
    const captcha = String(els.captcha.value || "").trim();
    if (!phone || !captcha) {
      setNoScanStatus("请填写手机号和验证码", "error");
      return;
    }
    els.captchaLogin.disabled = true;
    try {
      setNoScanStatus("正在登录...");
      const payload = await bridgeRequest("/api/netease/login/cellphone", {
        method: "POST",
        body: JSON.stringify({ phone, captcha, countrycode: String(els.countryCode.value || "86").trim() }),
      });
      setNoScanStatus(payload.message || "登录成功", "success");
      await refreshLoginStatus();
    } catch (error) {
      setNoScanStatus(error.message, "error");
    } finally {
      els.captchaLogin.disabled = false;
    }
  }

  async function saveCookieLogin() {
    const cookie = String(els.cookieInput.value || "").trim();
    if (!cookie) {
      setNoScanStatus("请先粘贴网易云 Cookie", "error");
      return;
    }
    els.cookieLogin.disabled = true;
    try {
      setNoScanStatus("正在保存并验证 Cookie...");
      const payload = await bridgeRequest("/api/netease/cookie", {
        method: "POST",
        body: JSON.stringify({ cookie }),
      });
      setNoScanStatus(payload.message || "Cookie 已保存", "success");
      await refreshLoginStatus();
    } catch (error) {
      setNoScanStatus(error.message, "error");
    } finally {
      els.cookieLogin.disabled = false;
    }
  }

  function formatDuration(ms) {
    const seconds = Math.max(0, Math.round(Number(ms || 0) / 1000));
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
  }

  async function bridgeRequest(path, options = {}) {
    const method = String(options.method || "GET").toUpperCase();
    const body = options.body || "";
    if (isAndroid) {
      // APK 端：经 AndroidBridge 由 Java 转发到网易云桥接（方案 C 移动端）
      const raw = window.UtaPracticeAndroid.apiRequest(method, path, body);
      const payload = JSON.parse(raw || "{}");
      if (payload && payload.error && !payload.ok) throw Object.assign(new Error(payload.error), { code: payload.code });
      return payload;
    }
    const base = bridgeBase();
    if (base) {
      // 用户显式填写的自定义桥接地址
      const response = await fetch(`${base}${path}`, {
        headers: body ? { "Content-Type": "application/json", ...(options.headers || {}) } : options.headers || {},
        method,
        body: body || undefined,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(payload.error || `请求失败 (${response.status})`), { code: payload.code });
      return payload;
    }
    // 同源代理（方案 C）：页面由 Flask 提供，/api/netease/* 被 Flask 转发到 bridge
    const response = await fetch(path, {
      headers: body ? { "Content-Type": "application/json" } : {},
      method,
      body: body || undefined,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(payload.error || `请求失败 (${response.status})`), { code: payload.code });
    return payload;
  }

  async function refreshLoginStatus() {
    state.statusLoaded = true;
    try {
      setStatus("正在检查网易云登录状态...");
      const payload = await bridgeRequest("/api/netease/status");
      if (payload.connected) {
        setStatus(payload.nickname ? `已登录：${payload.nickname}` : "网易云已登录", "success");
        els.login.hidden = true;
        els.logout.hidden = false;
        return true;
      }
      setStatus("未登录网易云；搜索可用，会员音频下载需要扫码登录");
      els.login.hidden = false;
      els.logout.hidden = true;
      return false;
    } catch (error) {
      setStatus("暂时无法连接网易云，请在下方“连接设置”检查服务地址。", "error");
      els.login.hidden = false;
      els.logout.hidden = true;
      return false;
    }
  }

  function stopQrPolling() {
    if (state.qrTimer) clearTimeout(state.qrTimer);
    state.qrTimer = null;
  }

  async function pollQr(key) {
    stopQrPolling();
    try {
      const payload = await bridgeRequest(`/api/netease/qr/check?key=${encodeURIComponent(key)}`);
      if (payload.code === 803) {
        els.qrMessage.textContent = "登录成功";
        stopQrPolling();
        setTimeout(() => {
          els.qrWrap.hidden = true;
        }, 800);
        await refreshLoginStatus();
        return;
      }
      if (payload.code === 800) {
        els.qrMessage.textContent = "二维码已过期，请重新生成";
        stopQrPolling();
        return;
      }
      els.qrMessage.textContent = payload.code === 802 ? "已扫码，请在网易云里确认" : "等待扫码...";
      state.qrTimer = setTimeout(() => pollQr(key), 1800);
    } catch (error) {
      els.qrMessage.textContent = `登录检查失败：${error.message}`;
      stopQrPolling();
    }
  }

  async function startQrLogin() {
    stopQrPolling();
    els.login.disabled = true;
    try {
      setStatus("正在生成登录二维码...");
      const payload = await bridgeRequest("/api/netease/qr/start", { method: "POST", body: "{}" });
      if (!payload.qrimg) throw new Error("网易云没有返回二维码图片");
      els.qrImage.src = payload.qrimg;
      els.qrWrap.hidden = false;
      els.qrMessage.textContent = "请用网易云音乐扫码";
      setStatus("二维码已生成，扫码后在手机上确认");
      pollQr(payload.key);
    } catch (error) {
      setStatus(error.message, "error");
    } finally {
      els.login.disabled = false;
    }
  }

  async function logout() {
    stopQrPolling();
    try {
      await bridgeRequest("/api/netease/logout", { method: "POST", body: "{}" });
      els.qrWrap.hidden = true;
      await refreshLoginStatus();
    } catch (error) {
      setStatus(error.message, "error");
    }
  }

  function renderResults() {
    els.results.innerHTML = "";
    if (!state.results.length) {
      els.results.innerHTML = '<p class="netease-empty">没有找到歌曲</p>';
      els.download.disabled = true;
      return;
    }

    state.results.forEach((song, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "netease-result";
      button.dataset.songId = String(song.id);
      button.dataset.index = String(index);
      button.innerHTML = `
        <span class="netease-result-main">
          <strong></strong>
          <small></small>
        </span>
        <span class="netease-result-duration">${formatDuration(song.duration)}</span>
      `;
      button.querySelector("strong").textContent = song.name || "未命名";
      const meta = [song.artist, song.album].filter(Boolean).join(" · ");
      button.querySelector("small").textContent = meta || "未知歌手";
      button.addEventListener("click", () => {
        const index = Number(button.dataset.index);
        selectNeteaseResult(index);
      });
      els.results.appendChild(button);
    });
  }

  function selectNeteaseResult(index) {
    const song = state.results[index];
    if (!song) return;
    chooseSong(song);
    els.results.querySelectorAll(".netease-result").forEach((node, nodeIndex) => {
      node.classList.toggle("selected", nodeIndex === index);
    });

  }

  function chooseSong(song) {
    if (!song || !song.id) return;
    state.selectedSong = { ...song };
    state.selectedId = String(song.id);
    els.download.disabled = false;
    setDownloadStatus(`已选：${song.name}${song.artist ? ` · ${song.artist}` : ""}`);
    window.UtaShell?.openDownloadOptions?.(song.name);
  }
  window.UtaNetease = { request: bridgeRequest, chooseSong };

  async function search(queryOverride) {
    const query = String(typeof queryOverride === "string" ? queryOverride : els.query.value || "").trim();
    if (!query) {
      setResultStatus("先输入歌名或歌手", "error");
      return;
    }
    const revision = ++state.searchRevision;
    els.search.disabled = true;
    try {
      setResultStatus("正在搜索网易云...");
      const payload = await bridgeRequest(`/api/netease/search?q=${encodeURIComponent(query)}&limit=20`);
      if (revision !== state.searchRevision) return;
      state.results = Array.isArray(payload.songs) ? payload.songs : [];
      renderResults();
      if (state.results.length) {
        setResultStatus(`找到 ${state.results.length} 首歌曲`);
      } else {
        setResultStatus("没有找到歌曲");
      }
    } catch (error) {
      if (revision !== state.searchRevision) return;
      state.results = [];
      renderResults();
      setResultStatus("歌曲搜索暂不可用，请稍后重试", "error");
    } finally {
      els.search.disabled = false;
    }
  }

  // 统一搜索入口：搜索页的一次搜索会同时调用它搜网易云歌曲。
  window.searchNeteaseSongs = (query) => search(query);

  async function downloadSelected() {
    const song = state.selectedSong;
    if (!song) {
      setDownloadStatus("先选一首歌", "error");
      return;
    }

    const withReading = Boolean(els.previewReading?.checked);
    const readingRevision = window.UtaLocalLyrics?.revision();
    els.download.disabled = true;
    els.search.disabled = true;
    try {
      setDownloadStatus(`正在下载「${song.name}」到歌库...`);
      const payload = await bridgeRequest("/api/netease/download", {
        method: "POST",
        body: JSON.stringify({
          id: song.id,
          name: song.name,
          artist: song.artist,
          album: song.album || "",
          level: els.quality.value,
        }),
      });
      if (payload.skipped) {
        setDownloadStatus(`「${payload.song_name}」音频已存在，已刷新歌词`, "success");
      } else if (payload.overwritten) {
        setDownloadStatus(`已覆盖下载：${payload.filename}`, "success");
      } else {
        setDownloadStatus(`已下载：${payload.filename}`, "success");
      }
      if (payload.lyrics_translation_saved || payload.lyrics_roman_saved) {
        const parts = [];
        if (payload.lyrics_translation_saved) parts.push("翻译");
        if (payload.lyrics_roman_saved) parts.push("罗马音");
        showToast(`歌词已含${parts.join("+")}`);
      }

      if (typeof refreshSongsAfterLibraryMutation === "function") {
        await refreshSongsAfterLibraryMutation(payload.song_name).catch(() => {});
      } else if (typeof loadSongs === "function") {
        await loadSongs().catch(() => {});
      }

      window.UtaShell?.closeDownloadOptions?.();
      if (withReading) {
        if (!payload.lyrics_saved && !payload.lyrics_existing && !payload.original_lrc) {
          setDownloadStatus("没有拿到歌词，暂时无法预览注音", "error");
          return;
        }
        try {
          const workspace = await requestJson(`/api/lyrics-workspace/${encodeURIComponent(payload.song_name)}/from-song`, {
            method: "POST",
            body: JSON.stringify({
              original_lrc: payload.original_lrc || "",
              translation_lrc: payload.translation_lrc || "",
              roman_lrc: payload.roman_lrc || "",
            }),
          });
          if (window.UtaLocalLyrics.revision() !== readingRevision) {
            setDownloadStatus("下载已完成。歌词草稿已修改，可从歌曲菜单重新打开本地注音", "success");
            return;
          }
          window.UtaLocalLyrics.preview(workspace);
          setDownloadStatus("本地注音预览已就绪，请检查后应用", "success");
          showToast("本地预览完成，未调用 AI");
        } catch (error) {
          setDownloadStatus(`本地注音预览失败：${error.message}`, "error");
        }
      }
    } catch (error) {
      setDownloadStatus(error.message, "error");
    } finally {
      els.download.disabled = false;
      els.search.disabled = false;
    }
  }

  function setPlaylistStatus(message, kind = "") {
    els.playlistStatus.textContent = message;
    els.playlistStatus.dataset.kind = kind;
  }

  function clearPlaylistPreview() {
    state.playlist = null;
    els.playlistImport.disabled = true;
    els.playlistTracks.hidden = true;
    els.playlistTracks.replaceChildren();
  }

  async function previewPlaylist() {
    const input = els.playlistInput.value.trim();
    if (!input) {
      setPlaylistStatus("请填写歌单链接或 ID", "error");
      return;
    }
    clearPlaylistPreview();
    els.playlistPreview.disabled = true;
    try {
      setPlaylistStatus("正在读取歌单...");
      const playlist = await bridgeRequest(`/api/netease/playlist?input=${encodeURIComponent(input)}`);
      if (els.playlistInput.value.trim() !== input) return;
      state.playlist = playlist;
      els.playlistTracks.replaceChildren();
      playlist.songs.slice(0, 30).forEach((song, index) => {
        const row = document.createElement("div");
        row.textContent = `${index + 1}. ${song.name} · ${song.artist || "未知歌手"}`;
        els.playlistTracks.appendChild(row);
      });
      if (playlist.total > 30) {
        const row = document.createElement("div");
        row.textContent = `还有 ${playlist.total - 30} 首未展开`;
        els.playlistTracks.appendChild(row);
      }
      els.playlistTracks.hidden = false;
      els.playlistImport.disabled = Boolean(state.playlistJobId);
      setPlaylistStatus(`「${playlist.name}」共 ${playlist.total} 首${playlist.unavailable ? `，${playlist.unavailable} 首详情不可用` : ""}`, "success");
    } catch (error) {
      setPlaylistStatus(error.message, "error");
    } finally {
      els.playlistPreview.disabled = false;
    }
  }

  function renderPlaylistJob(job) {
    els.playlistProgress.hidden = false;
    els.playlistProgressBar.max = Math.max(1, job.total || 1);
    els.playlistProgressBar.value = job.completed || 0;
    els.playlistProgressText.textContent = `${job.playlist_name}：${job.completed}/${job.total} · 新导入 ${job.imported} · 已有音频 ${job.skipped} · 失败 ${job.failed}${job.current ? ` · 正在处理 ${job.current}` : ""}`;
    els.playlistResults.replaceChildren();
    const results = Array.isArray(job.results) ? job.results : [];
    const visible = results.filter((item) => item.status === "failed").concat(results.filter((item) => item.status !== "failed").slice(-10));
    visible.forEach((item) => {
      const row = document.createElement("div");
      const label = item.status === "failed" ? `失败：${item.error}` :
        item.status === "skipped" ? "已有音频，歌词已检查" :
        item.lyrics_saved || item.lyrics_existing ? "已导入（含歌词）" : "已导入（暂无可用歌词）";
      row.textContent = `${item.name} · ${label}`;
      els.playlistResults.appendChild(row);
    });
    if (job.status === "completed") {
      setPlaylistStatus(job.message, job.failed ? "error" : "success");
    } else if (job.status === "interrupted") {
      setPlaylistStatus(job.message, "error");
    } else {
      setPlaylistStatus(job.message);
    }
  }

  async function pollPlaylistJob() {
    if (state.playlistTimer) clearTimeout(state.playlistTimer);
    state.playlistTimer = null;
    if (!state.playlistJobId) return;
    try {
      const job = await bridgeRequest(`/api/netease/playlist-import/${encodeURIComponent(state.playlistJobId)}`);
      renderPlaylistJob(job);
      if (job.status === "queued" || job.status === "running") {
        state.playlistTimer = setTimeout(pollPlaylistJob, 2000);
      } else {
        state.playlistJobId = null;
        els.playlistImport.disabled = !state.playlist;
        if (typeof refreshSongsAfterLibraryMutation === "function") {
          await refreshSongsAfterLibraryMutation().catch(() => {});
        } else if (typeof loadSongs === "function") {
          await loadSongs().catch(() => {});
        }
      }
    } catch (error) {
      setPlaylistStatus(`进度查询失败：${error.message}；稍后重试`, "error");
      state.playlistTimer = setTimeout(pollPlaylistJob, 5000);
    }
  }

  async function startPlaylistImport() {
    if (!state.playlist || state.playlistJobId) return;
    els.playlistImport.disabled = true;
    try {
      setPlaylistStatus(`正在提交「${state.playlist.name}」...`);
      const job = await bridgeRequest("/api/netease/playlist-import", {
        method: "POST",
        body: JSON.stringify({ input: state.playlist.id, level: els.quality.value }),
      });
      state.playlistJobId = job.id;
      renderPlaylistJob(job);
      pollPlaylistJob();
    } catch (error) {
      setPlaylistStatus(error.message, "error");
      els.playlistImport.disabled = false;
    }
  }

  async function resumePlaylistJob() {
    try {
      const job = await bridgeRequest("/api/netease/playlist-import/latest");
      if (!job?.id) return;
      renderPlaylistJob(job);
      if (job.status === "queued" || job.status === "running") {
        state.playlistJobId = job.id;
        pollPlaylistJob();
      }
    } catch (_) {
      // The bridge may not be running yet; preview still reports connection errors.
    }
  }

  els.playlistInput.addEventListener("input", clearPlaylistPreview);
  els.playlistInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); previewPlaylist(); }
  });
  els.playlistPreview.addEventListener("click", previewPlaylist);
  els.playlistImport.addEventListener("click", startPlaylistImport);

  els.saveBridge.addEventListener("click", () => {
    setBridgeBase(els.bridgeUrl.value);
    refreshLoginStatus();
  });
  els.login.addEventListener("click", startQrLogin);
  els.logout.addEventListener("click", logout);
  els.search.addEventListener("click", search);
  els.query.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      search();
    }
  });
  els.download.addEventListener("click", downloadSelected);
  els.sendCaptcha.addEventListener("click", sendCaptcha);
  els.captchaLogin.addEventListener("click", loginWithCaptcha);
  els.cookieLogin.addEventListener("click", saveCookieLogin);
  panel.closest("details")?.addEventListener("toggle", (event) => {
    if (event.currentTarget.open && !state.statusLoaded) refreshLoginStatus();
  });
  els.captcha.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      loginWithCaptcha();
    }
  });

  if (isAndroid) {
    setBridgeBase(window.UtaPracticeAndroid.getNeteaseBridgeUrl());
  } else {
    setBridgeBase(loadBridgeBase());
  }
  setStatus("展开后检查网易云账号状态");
  resumePlaylistJob();
})();
