/* Preview and apply deterministic readings through the same Web/APK contract. */
(() => {
  "use strict";
  const byId = (id) => document.getElementById(id);
  let preview = null;
  let operation = 0;
  let busy = false;
  const reasons = {
    "missing-reading": "没有读音，请补充假名或罗马音",
    "ambiguous-alignment": "读音存在多种分配方式，请校对",
    "ambiguous-long-vowel": "长音拼写不明确，请改为假名读音",
    "unsupported-text": "含有暂不支持自动对齐的文本",
    "unsupported-reading": "读音中有无法转换的内容",
    "reading-mismatch": "读音与原文假名不匹配",
    "input-too-long": "单行过长，请拆分后处理",
    "complexity-limit": "该行对齐过于复杂，请校对后重试",
    "converter-unavailable": "读音转换组件未载入，请重新打开页面",
  };
  function status(message) {
    byId("localRubyStatus").hidden = !message;
    byId("localRubyStatus").textContent = message;
  }
  function invalidate() {
    operation++;
    preview = null;
    byId("applyLocalRuby").hidden = true;
    byId("applyLocalRuby").disabled = true;
    byId("localRubyWarnings").hidden = true;
    status("");
  }
  function renderWarnings(result) {
    const list = byId("localRubyWarnings");
    list.replaceChildren();
    list.hidden = !result.warnings.length;
    for (const warning of result.warnings) {
      const item = document.createElement("li");
      item.textContent = `第 ${Number(warning.index) + 1} 行：${reasons[warning.reason] || "请核对读音"}`;
      list.append(item);
    }
  }
  function showPreview(workspace) {
    populateWorkspace(workspace);
    const result = window.UtaRuby.generate(workspace.line_rows || []);
    preview = { workspace, result };
    renderGenerated(result.lyrics);
    renderWarnings(result);
    byId("generatedResults").open = true;
    window.UtaShell?.showLyricsWorkspace?.("generatedResults");
    byId("applyLocalRuby").hidden = false;
    byId("applyLocalRuby").disabled = result.annotatedCount === 0;
    status(`本地预览：${result.annotatedCount} 行已注音${result.warnings.length ? `，${result.warnings.length} 行保留原文，需校对` : ""}。尚未修改歌曲。`);
    byId("generatedResults").scrollIntoView({ behavior: "smooth", block: "start" });
    return result;
  }
  async function generate() {
    if (busy) return;
    const payload = workspacePayload();
    if (!payload.song_name || !payload.original_lrc.trim()) { showToast("请先填写歌名与原文歌词"); return; }
    const ticket = ++operation;
    busy = true;
    byId("generateWorkspaceRuby").disabled = true;
    try {
      const workspace = await requestJson(`/api/lyrics-workspace/${encodeURIComponent(payload.song_name)}`, { method: "POST", body: JSON.stringify(payload) });
      // A response must never replace material the user has edited in the meantime.
      if (ticket !== operation || !workspaceMatchesEditor(workspace)) return;
      showPreview(workspace);
      setWorkspaceStatus("本地注音已完成，请检查预览后应用");
    } catch (error) { if (ticket === operation) { status(`预览失败：${error.message}`); showToast(error.message); } }
    finally { busy = false; byId("generateWorkspaceRuby").disabled = false; }
  }
  async function apply() {
    const target = preview;
    if (busy || !target) return;
    if (!workspaceMatchesEditor(target.workspace)) { invalidate(); showToast("草稿已修改，请重新预览"); return; }
    busy = true;
    byId("applyLocalRuby").disabled = true;
    const { workspace, result } = target;
    try {
      const applied = await requestJson(`/api/lyrics-workspace/${encodeURIComponent(workspace.song_name)}/apply-local`, {
        method: "POST", body: JSON.stringify({
          lyrics: result.lyrics,
          original_lrc: workspace.original_lrc,
          translation_lrc: workspace.translation_lrc,
          roman_lrc: workspace.roman_lrc,
        }),
      });
      if (preview === target && workspaceMatchesEditor(workspace)) {
        populateWorkspace(applied);
        renderWarnings(result);
        status(`已应用 ${result.annotatedCount} 行本地注音${result.warnings.length ? `；${result.warnings.length} 行保留原文` : ""}`);
        setWorkspaceStatus("注音已保存到歌曲，无需 AI 服务");
      }
      await refreshSongsAfterLibraryMutation(workspace.song_name);
      showToast("本地注音已应用");
    } catch (error) {
      if (preview === target) { status(`应用失败：${error.message}`); byId("applyLocalRuby").disabled = false; }
      showToast(error.message);
    } finally { busy = false; }
  }
  async function openSong(name) {
    const ticket = ++operation;
    setPage("search");
    setWorkspaceStatus("正在读取这首歌的歌词与读音…");
    const workspace = await requestJson(`/api/lyrics-workspace/${encodeURIComponent(name)}/from-song`, { method: "POST", body: "{}" });
    if (ticket !== operation) return;
    showPreview(workspace);
    setWorkspaceStatus("本地注音预览已就绪，可补充读音后重新预览");
  }
  for (const id of ["workspaceSongName", "workspaceArtist", "workspaceOriginalLrc", "workspaceTranslationLrc", "workspaceRomanLrc"]) byId(id).addEventListener("input", invalidate);
  byId("generateWorkspaceRuby").addEventListener("click", generate);
  byId("applyLocalRuby").addEventListener("click", apply);
  window.UtaLocalLyrics = { preview: showPreview, invalidate, openSong, revision: () => operation };
})();
