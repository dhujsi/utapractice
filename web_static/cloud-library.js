/* Read-only catalog UI. Transport and explicit downloads belong to netease.js. */
(() => {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const bridge = window.UtaNetease;
  const kinds = ["playlist", "album", "artist", "user", "radio", "mv", "video", "voice"];
  const fallbackCover = "/web_static/covers/tea.svg";
  let searchState = null, detailState = null, accountState = null, accountFilter = "all";
  const text = (id, value) => { byId(id).textContent = value || ""; };
  const unique = (previous, incoming) => {
    const seen = new Set(previous.map((item) => `${item.type}:${item.id}`));
    return previous.concat(incoming.filter((item) => {
      const key = `${item.type}:${item.id}`;
      if (!item.id || seen.has(key)) return false;
      seen.add(key); return true;
    }));
  };
  function coverSource(value) {
    try { const url = new URL(value); if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return url.href; } catch {}
    return fallbackCover;
  }
  function setCover(image, value) {
    image.src = coverSource(value);
    image.onerror = () => { image.onerror = null; image.src = fallbackCover; };
  }
  function resultItems(payload) {
    if (Array.isArray(payload.items)) return payload.items;
    // The original music bridge response remains supported.
    if (Array.isArray(payload.songs)) return payload.songs.map((song) => ({ id: song.id, type: "music", title: song.name, subtitle: [song.artist, song.album].filter(Boolean).join(" · "), cover: song.cover, song }));
    throw new Error("目录响应不完整，请重试");
  }
  function catalogRow(item, { music = false, account = false } = {}) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = music ? "catalog-item netease-result" : "catalog-item";
    row.dataset.catalogId = String(item.id);
    if (item.song) row.dataset.songId = String(item.song.id);
    const image = document.createElement("img");
    image.className = "catalog-cover"; image.alt = ""; image.loading = "lazy"; setCover(image, item.cover);
    const copy = document.createElement("span"); copy.className = "catalog-copy";
    const title = document.createElement("strong"); title.textContent = item.title || "未命名";
    const meta = document.createElement("small");
    meta.textContent = [account ? item.owned ? "创建" : "收藏" : "", item.count != null ? `${item.count} 首` : "", item.subtitle].filter(Boolean).join(" · ");
    copy.append(title, meta); row.append(image, copy);
    if (item.song) {
      row.setAttribute("aria-label", `选择歌曲 ${item.title || item.song.name}`);
      const more = document.createElement("span"); more.className = "catalog-song-action"; more.textContent = "⋮"; more.setAttribute("aria-hidden", "true"); row.append(more);
      row.addEventListener("click", () => bridge.chooseSong(item.song));
    } else if (kinds.includes(item.type)) row.addEventListener("click", () => open(item));
    else row.disabled = true;
    return row;
  }
  function renderItems(container, items, options) {
    const fragment = document.createDocumentFragment();
    items.forEach((item) => fragment.append(catalogRow(item, options)));
    container.replaceChildren(fragment);
  }
  function activeKind() {
    const tab = document.querySelector("[data-search-tab].active")?.dataset.searchTab || "all";
    return kinds.includes(tab) ? tab : "music";
  }
  function updateSearchControls() {
    const hidden = document.querySelector('[data-search-tab="lyrics"]').classList.contains("active");
    byId("catalogSearchMore").hidden = hidden || !searchState?.more;
    byId("catalogSearchMore").disabled = Boolean(searchState?.busy);
    byId("catalogSearchRetry").hidden = hidden || !searchState?.error;
  }
  async function loadSearch(current) {
    if (current.busy) return;
    current.busy = true; current.error = false;
    const status = current.kind === "music" ? "neteaseResultStatus" : "catalogSearchStatus";
    byId(status).dataset.kind = "loading";
    text(status, "正在搜索…"); updateSearchControls();
    try {
      const payload = await bridge.request(`/api/netease/search?kind=${current.kind}&q=${encodeURIComponent(current.query)}&offset=${current.offset}&limit=20`);
      if (searchState !== current) return;
      current.items = unique(current.items, resultItems(payload));
      byId(status).dataset.kind = "";
      current.offset = Number(payload.offset || 0) + Number(payload.limit || 20);
      current.more = Boolean(payload.more) && current.offset <= 10000;
      renderItems(byId(current.kind === "music" ? "neteaseResults" : "catalogResults"), current.items, { music: current.kind === "music" });
      text(status, payload.warning || (current.items.length ? current.kind === "music" ? `已显示 ${current.items.length} 项${payload.total != null ? ` / ${payload.total}` : ""}` : "" : "没有找到结果"));
    } catch (error) {
      if (searchState !== current) return;
      current.error = true; byId(status).dataset.kind = "error"; text(status, `搜索暂不可用：${error.message}`);
    } finally {
      current.busy = false;
      if (searchState === current) updateSearchControls();
    }
  }
  function search(query, force = false) {
    query = String(query || "").trim();
    if (!query) return Promise.resolve();
    const kind = activeKind();
    if (!force && searchState?.query === query && searchState.kind === kind) { updateSearchControls(); return Promise.resolve(); }
    searchState = { query, kind, items: [], offset: 0, more: false, busy: false };
    byId("neteaseResults").replaceChildren(); byId("catalogResults").replaceChildren();
    return loadSearch(searchState);
  }
  window.searchNeteaseSongs = (query) => search(query, true);
  document.querySelectorAll("[data-search-tab]").forEach((button) => button.addEventListener("click", () => search(byId("searchQueryInput").value)));
  byId("catalogSearchMore").addEventListener("click", () => { if (searchState) loadSearch(searchState); });
  byId("catalogSearchRetry").addEventListener("click", () => { if (searchState) loadSearch(searchState); });

  function renderAccount() {
    const current = accountState;
    if (!current) return;
    const items = current.items.filter((item) => accountFilter === "all" || (accountFilter === "owned" ? item.owned : !item.owned));
    renderItems(byId("accountPlaylists"), items, { account: true });
    if (current.connected && !current.busy && !current.error) {
      byId("accountStatus").dataset.state = current.items.length ? "ready" : "empty";
      text("accountStatus", current.warning || (items.length ? `账号歌单 · ${items.length} 个` : current.more ? "此分类暂无已加载歌单，可继续加载" : "这里还没有歌单"));
    }
    byId("accountMore").hidden = !current.more;
    byId("accountMore").disabled = current.busy;
  }
  async function loadAccount(current) {
    if (current.busy) return;
    current.busy = true; current.error = false;
    text("accountStatus", "正在读取账号歌单…"); byId("accountStatus").dataset.state = "loading";
    byId("accountRetry").disabled = true;
    renderAccount();
    try {
      const payload = await bridge.request(`/api/netease/account/playlists?offset=${current.offset}&limit=20`);
      if (accountState !== current) return;
      current.connected = Boolean(payload.connected);
      byId("accountSettings").hidden = current.connected;
      text("mineIdentity", payload.profile?.nickname || "本地音乐人");
      if (!current.connected) {
        current.items = []; current.more = false;
        byId("accountStatus").dataset.state = "disconnected";
        text("accountStatus", "连接网易云账号后，可在这里浏览创建和收藏的歌单。");
      } else {
        current.items = unique(current.items, resultItems(payload));
        current.offset = Number(payload.offset || 0) + Number(payload.limit || 20);
        current.more = Boolean(payload.more) && current.offset <= 10000;
        current.warning = payload.warning;
      }
    } catch (error) {
      if (accountState !== current) return;
      current.error = true;
      byId("accountStatus").dataset.state = error.code === "login_required" ? "disconnected" : "error";
      text("accountStatus", `歌单读取失败：${error.message}`);
      byId("accountSettings").hidden = false;
    } finally {
      current.busy = false;
      if (accountState === current) { byId("accountRetry").disabled = false; renderAccount(); }
    }
  }
  function refreshAccount() {
    accountState = { items: [], offset: 0, more: false, connected: false, busy: false };
    return loadAccount(accountState);
  }
  byId("accountRetry").addEventListener("click", refreshAccount);
  byId("accountMore").addEventListener("click", () => loadAccount(accountState));
  document.querySelectorAll("[data-account-filter]").forEach((button) => button.addEventListener("click", () => {
    accountFilter = accountFilter === button.dataset.accountFilter ? "all" : button.dataset.accountFilter;
    byId("mineQueueEntry").classList.toggle("active", accountFilter === "all");
    document.querySelectorAll("[data-account-filter]").forEach((node) => { const selected = node.dataset.accountFilter === accountFilter; node.classList.toggle("active", selected); node.setAttribute("aria-pressed", String(selected)); });
    renderAccount();
  }));
  window.addEventListener("utapractice:navigate", (event) => {
    if (event.detail.page === "mine" && event.detail.previous !== "mine") refreshAccount();
    collapseHeader();
  });

  function renderDetail() {
    if (!detailState) return;
    const query = byId("catalogFilter").value.trim().toLocaleLowerCase();
    renderItems(byId("catalogItems"), detailState.items.filter((item) => !query || `${item.title} ${item.subtitle}`.toLocaleLowerCase().includes(query)));
    byId("catalogMore").hidden = !detailState.more;
    byId("catalogMore").disabled = detailState.busy;
  }
  async function loadDetail(current) {
    if (current.busy) return;
    current.busy = true; byId("catalogRetry").hidden = true;
    text("catalogStatus", "正在读取…"); renderDetail();
    try {
      const payload = await bridge.request(`/api/netease/catalog/detail?kind=${current.kind}&id=${encodeURIComponent(current.id)}&offset=${current.offset}&limit=20`);
      if (detailState !== current) return;
      current.items = unique(current.items, resultItems(payload));
      current.offset = Number(payload.offset || 0) + Number(payload.limit || 20);
      current.more = Boolean(payload.more) && current.offset <= 10000;
      text("catalogTitle", payload.title || "未命名"); text("catalogHeading", payload.title || "目录详情");
      text("catalogSubtitle", payload.subtitle); text("catalogDescription", payload.description || (current.items.some((item) => item.song) ? "选择单曲查看下载选项，下载后可在本地播放与练习。" : "浏览目录，选择项目查看详情。"));
      setCover(byId("catalogCover"), payload.cover);
      text("catalogListTitle", current.items.some((item) => item.song) ? "歌曲列表" : "目录列表");
      text("catalogCount", `${current.items.length} / ${payload.total ?? current.items.length} 项`);
      text("catalogStatus", payload.warning || (!current.items.length ? payload.mediaUrl ? "此项目暂不提供歌曲列表。" : "暂无内容" : ""));
    } catch (error) {
      if (detailState !== current) return;
      text("catalogStatus", `读取失败：${error.message}`); byId("catalogRetry").hidden = false;
    } finally {
      current.busy = false;
      if (detailState === current) renderDetail();
    }
  }
  function restore(ref) {
    if (!ref || !kinds.includes(ref.kind) || !ref.id) {
      text("catalogStatus", "此目录链接无效，请返回重新选择。"); return;
    }
    detailState = { kind: ref.kind, id: String(ref.id), offset: 0, items: [], more: false, busy: false };
    text("catalogTitle", "正在载入…"); text("catalogHeading", "目录详情"); text("catalogSubtitle", ""); text("catalogDescription", ""); text("catalogCount", "");
    setCover(byId("catalogCover"), ""); byId("catalogFilter").value = "";
    toggleDetailFilter(false);
    loadDetail(detailState);
  }
  function open(item) {
    if (!kinds.includes(item.type) || !item.id) return;
    const ref = { kind: item.type, id: String(item.id) };
    window.UtaShell.openCatalog(ref); restore(ref);
  }
  function toggleDetailFilter(force) {
    const panel = byId("catalogFilterPanel");
    panel.hidden = typeof force === "boolean" ? !force : !panel.hidden;
    ["catalogSearchToggle", "catalogFilterToggle"].forEach((id) => byId(id).setAttribute("aria-expanded", String(!panel.hidden)));
    if (!panel.hidden) byId("catalogFilter").focus({ preventScroll: true });
  }
  ["catalogSearchToggle", "catalogFilterToggle", "catalogHeroSearch"].forEach((id) => byId(id).addEventListener("click", () => toggleDetailFilter()));
  byId("catalogFilter").addEventListener("input", renderDetail);
  byId("catalogMore").addEventListener("click", () => loadDetail(detailState));
  byId("catalogRetry").addEventListener("click", () => loadDetail(detailState));
  function collapseHeader() {
    let changed = false;
    document.querySelectorAll(".playlist-view").forEach((view) => {
      const collapsed = window.scrollY >= 180;
      if (!view.hidden && view.classList.contains("playlist-collapsed") !== collapsed) changed = true;
      view.classList.toggle("playlist-collapsed", collapsed);
    });
    if (changed) window.UtaShell.syncAppearance();
  }
  window.addEventListener("scroll", collapseHeader, { passive: true });
  window.UtaCloud = { open, restore };
})();
