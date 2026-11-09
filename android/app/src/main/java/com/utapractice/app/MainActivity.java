package com.utapractice.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.database.Cursor;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.OpenableColumns;
import android.text.Html;
import android.text.TextUtils;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.UUID;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends Activity {
    private static final String APP_ORIGIN = "https://utapractice.local";
    private static final String DEFAULT_SERVER_URL = "";
    private static final String PREFS_NAME = "utapractice_apk";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String KEY_LAST_SYNC = "last_sync";
    private static final String KEY_NETEASE_BRIDGE_URL = "netease_bridge_url";
    private static final int REQUEST_IMPORT_AUDIO = 4101;
    private static final int REQUEST_IMPORT_LYRICS = 4102;
    private static final int SEARCH_TIMEOUT_MS = 6000;
    private static final int SEARCH_AGGREGATE_TIMEOUT_MS = 7000;
    private static final int LOOP_KEEP_ALIVE_INTERVAL_MS = 250;

    private WebView webView;
    private SharedPreferences prefs;
    private LocalAudioHttpServer localAudioServer;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private PowerManager.WakeLock loopWakeLock;
    private boolean loopKeepAliveEnabled = false;
    private String pendingImportSongName = "";
    private String pendingImportArtist = "";
    private String pendingImportKind = "";
    private final Map<String, Boolean> activeAudioFetches = new LinkedHashMap<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AudioManager.OnAudioFocusChangeListener audioFocusChangeListener = focusChange -> {};
    private final Runnable loopKeepAliveTick = new Runnable() {
        @Override
        public void run() {
            if (!loopKeepAliveEnabled || webView == null) return;
            webView.evaluateJavascript("window.UtaPracticeKeepAliveTick && window.UtaPracticeKeepAliveTick()", null);
            mainHandler.postDelayed(this, LOOP_KEEP_ALIVE_INTERVAL_MS);
        }
    };

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) {
            pendingImportKind = savedInstanceState.getString("pending_import_kind", "");
            pendingImportSongName = savedInstanceState.getString("pending_import_song_name", "");
            pendingImportArtist = savedInstanceState.getString("pending_import_artist", "");
        }
        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        PowerManager powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (powerManager != null) {
            loopWakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "UtaPractice:ABLoop");
            loopWakeLock.setReferenceCounted(false);
        }

        webView = new WebView(this);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        setContentView(webView);
        configureSystemBars();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        webView.addJavascriptInterface(new AndroidBridge(), "UtaPracticeAndroid");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new AppWebViewClient());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }
        startLocalAudioServer();
        webView.loadUrl(APP_ORIGIN + "/");
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        outState.putString("pending_import_kind", pendingImportKind);
        outState.putString("pending_import_song_name", pendingImportSongName);
        outState.putString("pending_import_artist", pendingImportArtist);
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onDestroy() {
        setLoopKeepAlive(false);
        if (localAudioServer != null) localAudioServer.shutdown();
        super.onDestroy();
    }

    private void setLoopKeepAlive(boolean enabled) {
        if (loopKeepAliveEnabled == enabled) return;
        loopKeepAliveEnabled = enabled;
        mainHandler.removeCallbacks(loopKeepAliveTick);
        if (enabled) {
            requestPlaybackFocus();
            acquireLoopWakeLock();
            mainHandler.post(loopKeepAliveTick);
        } else {
            releaseLoopWakeLock();
            abandonPlaybackFocus();
        }
    }

    private void acquireLoopWakeLock() {
        if (loopWakeLock != null && !loopWakeLock.isHeld()) {
            loopWakeLock.acquire(10 * 60 * 1000L);
        }
    }

    private void releaseLoopWakeLock() {
        if (loopWakeLock != null && loopWakeLock.isHeld()) {
            loopWakeLock.release();
        }
    }

    private void requestPlaybackFocus() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (audioFocusRequest == null) {
                AudioAttributes attributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attributes)
                    .setOnAudioFocusChangeListener(audioFocusChangeListener)
                    .build();
            }
            audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            audioManager.requestAudioFocus(audioFocusChangeListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
    }

    private void abandonPlaybackFocus() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
            audioManager.abandonAudioFocusRequest(audioFocusRequest);
        } else {
            audioManager.abandonAudioFocus(audioFocusChangeListener);
        }
    }

    private void configureSystemBars() {
        configureSystemBars(false);
    }

    private void configureSystemBars(boolean playerOpen) {
        configureSystemBars(playerOpen ? "practice" : "home", false);
    }

    private void configureSystemBars(String page, boolean dimmed) {
        boolean playerOpen = "practice".equals(page);
        boolean mineOpen = "mine".equals(page);
        boolean playlistOpen = "library".equals(page) || "catalog".equals(page);
        boolean playlistCollapsed = "playlist-collapsed".equals(page);
        boolean darkStatus = playerOpen || mineOpen || playlistOpen;
        int statusColor = Color.parseColor(playerOpen ? "#5a5353" : mineOpen ? "#501515" : playlistOpen ? "#586a58" : playlistCollapsed ? "#f7f9fc" : "home".equals(page) ? "#f4c57f" : "#f4f7fa");
        int navigationColor = Color.parseColor(playerOpen ? "#2b2828" : playlistOpen || playlistCollapsed ? "#f7f9fc" : "#f4f7fa");
        if (dimmed) {
            statusColor = Color.rgb(Math.round(Color.red(statusColor) * .56f), Math.round(Color.green(statusColor) * .56f), Math.round(Color.blue(statusColor) * .56f));
        }
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            window.setStatusBarColor(statusColor);
            window.setNavigationBarColor(navigationColor);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(true);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            int flags = window.getDecorView().getSystemUiVisibility();
            flags = darkStatus ? flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                flags = playerOpen ? flags & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : flags | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            window.getDecorView().setSystemUiVisibility(flags);
        }
    }

    private class AppWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!APP_ORIGIN.equals(uri.getScheme() + "://" + uri.getHost())) {
                return super.shouldInterceptRequest(view, request);
            }

            String path = uri.getPath() == null ? "/" : uri.getPath();
            if ("/".equals(path) || "/index.html".equals(path)) {
                return assetResponse("text/html", "webapp/index.html");
            }
            if ("/manifest.webmanifest".equals(path)) {
                return assetResponse("application/manifest+json", "webapp/web_static/manifest.webmanifest");
            }
            if (path.startsWith("/web_static/")) {
                return assetResponse(mimeForPath(path), "webapp" + path);
            }
            if (path.startsWith("/api/")) {
                return handleApiRequest(request);
            }
            return super.shouldInterceptRequest(view, request);
        }
    }

    private WebResourceResponse handleApiRequest(WebResourceRequest request) {
        Uri uri = request.getUrl();
        String method = request.getMethod() == null ? "GET" : request.getMethod().toUpperCase();
        String pathAndQuery = uri.getEncodedPath() + (uri.getEncodedQuery() == null ? "" : "?" + uri.getEncodedQuery());
        String path = uri.getPath();
        if (path != null && path.startsWith("/api/netease/")) {
            // WebView 直连只可能无请求体地兜底处理 GET；APK 页面中的 POST/DELETE
            // 由 AndroidBridge.apiRequest(method, path, body) 转发，不能伪装成 GET。
            if (!"GET".equals(method)) {
                return jsonResponse(405, "{\"error\":\"请通过 Android Bridge 提交网易云写请求\"}");
            }
            try {
                String neteaseBody = neteaseBridgeFetch(method, pathAndQuery, null);
                return bytesResponse("application/json; charset=utf-8", neteaseBody.getBytes(StandardCharsets.UTF_8));
            } catch (Exception error) {
                return jsonResponse(502, errorJson(error.getMessage()).toString());
            }
        }
        if (!"GET".equals(method)) {
            return jsonResponse(405, "{\"error\":\"APK 本地写入请通过 Android Bridge 提交\"}");
        }

        try {
            WebResourceResponse cached = cachedFirstResponse(request);
            if (cached != null) {
                return cached;
            }

            String baseUrl = serverUrl();
            if (baseUrl.isEmpty()) return cachedApiResponse(request);
            byte[] remote = httpGetBytes(baseUrl + pathAndQuery);
            cacheGetResponse(uri, remote);
            return bytesResponse(mimeForPath(uri.getPath()), remote);
        } catch (Exception ignored) {
            return cachedApiResponse(request);
        }
    }

    private WebResourceResponse cachedFirstResponse(WebResourceRequest request) throws IOException {
        Uri uri = request.getUrl();
        String path = uri.getPath();
        if ("/api/songs".equals(path)) {
            return jsonResponse(200, localSongsListJson().toString());
        }
        if ("/api/settings".equals(path)) {
            return jsonResponse(200, localSettingsJson().toString());
        }
        if ("/api/convert-jobs".equals(path)) {
            return jsonResponse(200, localJobsListJson().toString());
        }
        if ("/api/app/health".equals(path)) {
            return jsonResponse(200, "{\"ok\":true,\"name\":\"utapractice-apk\",\"offline\":true}");
        }
        if (path != null && path.startsWith("/api/lyrics-workspace/")) {
            String name = Uri.decode(path.substring("/api/lyrics-workspace/".length()));
            File workspace = workspaceFile(name);
            if (workspace.exists()) return fileResponse("application/json", workspace);
            return jsonResponse(404, "{\"error\":\"Lyrics workspace not found\"}");
        }

        String audioPrefix = "/api/songs/";
        if (path != null && path.startsWith(audioPrefix) && path.endsWith("/audio")) {
            String name = Uri.decode(path.substring(audioPrefix.length(), path.length() - "/audio".length()));
            WebResourceResponse unavailable = audioUnavailableResponse(name);
            if (unavailable != null) return unavailable;
            File audio = audioFile(name);
            if (audio.exists()) return audioFileResponse(audioMimeFile(name), audio, request);
            return jsonResponse(404, "{\"error\":\"这首歌没有本地音频，请先导入或同步\"}");
        }

        if (path != null && path.startsWith(audioPrefix)) {
            String name = Uri.decode(path.substring(audioPrefix.length()));
            File song = songJsonFile(name);
            if (song.exists()) return fileResponse("application/json", song);
            return jsonResponse(404, "{\"error\":\"本地歌库没有这首歌\"}");
        }

        return null;
    }

    private void cacheGetResponse(Uri uri, byte[] bytes) throws Exception {
        String path = uri.getPath();
        if ("/api/songs".equals(path)) {
            writeFile(songsListFile(), bytes);
            return;
        }

        String prefix = "/api/songs/";
        if (path != null && path.startsWith(prefix) && !path.endsWith("/audio")) {
            String name = Uri.decode(path.substring(prefix.length()));
            writeFile(songJsonFile(name), bytes);
        }
    }

    private WebResourceResponse cachedApiResponse(WebResourceRequest request) {
        Uri uri = request.getUrl();
        String path = uri.getPath();
        try {
            if ("/api/songs".equals(path)) {
                return jsonResponse(200, localSongsListJson().toString());
            }
            if ("/api/settings".equals(path)) {
                return jsonResponse(200, localSettingsJson().toString());
            }
            if ("/api/convert-jobs".equals(path)) {
                return jsonResponse(200, localJobsListJson().toString());
            }
            if ("/api/app/health".equals(path)) {
                return jsonResponse(200, "{\"ok\":true,\"name\":\"utapractice-apk\",\"offline\":true}");
            }
            if (path != null && path.startsWith("/api/lyrics-workspace/")) {
                String name = Uri.decode(path.substring("/api/lyrics-workspace/".length()));
                File workspace = workspaceFile(name);
                if (workspace.exists()) return fileResponse("application/json", workspace);
                return jsonResponse(404, "{\"error\":\"Lyrics workspace not found\"}");
            }

            String audioPrefix = "/api/songs/";
            if (path != null && path.startsWith(audioPrefix) && path.endsWith("/audio")) {
                String name = Uri.decode(path.substring(audioPrefix.length(), path.length() - "/audio".length()));
                WebResourceResponse unavailable = audioUnavailableResponse(name);
                if (unavailable != null) return unavailable;
                File audio = audioFile(name);
                if (audio.exists()) return audioFileResponse(audioMimeFile(name), audio, request);
                return jsonResponse(404, "{\"error\":\"这首歌没有本地音频，请先导入或同步\"}");
            }

            if (path != null && path.startsWith(audioPrefix)) {
                String name = Uri.decode(path.substring(audioPrefix.length()));
                File song = songJsonFile(name);
                if (song.exists()) return fileResponse("application/json", song);
                return jsonResponse(404, "{\"error\":\"本地歌库没有这首歌\"}");
            }
        } catch (Exception error) {
            return jsonResponse(500, "{\"error\":\"读取 APK 离线缓存失败\"}");
        }
        return jsonResponse(503, "{\"error\":\"离线模式不支持这个接口\"}");
    }

    private class AndroidBridge {
        @JavascriptInterface
        public void setPlayerAppearance(boolean playerOpen) {
            runOnUiThread(() -> configureSystemBars(playerOpen));
        }

        @JavascriptInterface
        public void setPageAppearance(String page, boolean dimmed) {
            runOnUiThread(() -> configureSystemBars(page, dimmed));
        }

        @JavascriptInterface
        public void shareTrack(String text) {
            if (text == null || text.trim().isEmpty() || text.length() > 2000) return;
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, text);
                try {
                    startActivity(Intent.createChooser(send, "分享歌曲信息"));
                } catch (android.content.ActivityNotFoundException error) {
                    android.widget.Toast.makeText(MainActivity.this, "没有可用的分享应用", android.widget.Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public String apiRequest(String method, String path, String body) {
            try {
                String apiPath = apiPath(path);
                if (apiPath.startsWith("/api/netease/")) {
                    // 网易云桥接：由 Java 侧转发，绕开 WebView 的 CORS / 明文端口限制
                    return neteaseBridgeFetch(method, apiPath + queryStringOf(path), body);
                }
                if (isLocalPostPath(apiPath) || isLocalDeletePath(apiPath)) {
                    JSONObject result = handleLocalPost(method, apiPath, body);
                    return result.toString();
                }
                return proxyJsonRequest(method, apiPath, body);
            } catch (Exception error) {
                return errorJson(error.getMessage()).toString();
            }
        }

        @JavascriptInterface
        public String getServerUrl() {
            return serverUrl();
        }

        @JavascriptInterface
        public void setServerUrl(String value) {
            prefs.edit().putString(KEY_SERVER_URL, cleanUrl(value)).apply();
        }

        @JavascriptInterface
        public String getNeteaseBridgeUrl() {
            return neteaseBridgeUrl();
        }

        @JavascriptInterface
        public void setNeteaseBridgeUrl(String value) {
            prefs.edit().putString(KEY_NETEASE_BRIDGE_URL, cleanUrl(value)).apply();
        }

        @JavascriptInterface
        public String audioUrl(String songName, String keyText) {
            try {
                String name = cleanSongName(songName);
                if (name.isEmpty() || !audioFile(name).exists()) return "";
                JSONObject detail = readLocalSong(name);
                if (detail.optBoolean("remote_has_audio", false)) {
                    String syncedVersion = detail.optString("audio_synced_version", "");
                    String remoteVersion = detail.optString("audio_version", "");
                    int requestedKey = Integer.parseInt(keyText == null ? "0" : keyText.trim());
                    if (!syncedVersion.isEmpty() && !syncedVersion.equals(remoteVersion)) return "";
                    if (!syncedVersion.isEmpty() && detail.optInt("audio_synced_key", 0) != requestedKey) return "";
                }
                return localAudioUrl(name);
            } catch (Exception error) {
                return "";
            }
        }

        @JavascriptInterface
        public void ensureAudio(String songName, String keyText) {
            final String name = cleanSongName(songName);
            final int key;
            try {
                key = Integer.parseInt(keyText == null ? "0" : keyText.trim());
            } catch (NumberFormatException error) {
                emitAudio("failed", name, "调号无效");
                return;
            }
            if (name.isEmpty()) {
                emitAudio("failed", name, "歌曲名不能为空");
                return;
            }
            synchronized (activeAudioFetches) {
                if (activeAudioFetches.containsKey(name)) return;
                activeAudioFetches.put(name, true);
            }
            emitAudio("running", name, "正在按需下载音频…");
            new Thread(() -> {
                try {
                    JSONObject detail = readLocalSong(name);
                    if (!detail.optBoolean("remote_has_audio", false)) throw new IOException("远端没有这首歌的音频");
                    if (!detail.optBoolean("remote_audio_playable", true)) {
                        throw new IOException(detail.optString("remote_audio_error", "远端音频格式不支持"));
                    }
                    String baseUrl = serverUrl();
                    if (baseUrl.isEmpty()) throw new IOException("请先填写同步服务器地址");
                    String encodedName = URLEncoder.encode(name, "UTF-8").replace("+", "%20");
                    HttpResult audio = httpGet(baseUrl + "/api/songs/" + encodedName + "/audio?key=" + key);
                    writeFile(audioFile(name), audio.bytes);
                    markLocalAudioPlayable(detail, audio);
                    detail.put("audio_synced_version", detail.optString("audio_version", ""));
                    detail.put("audio_synced_key", key);
                    detail.put("remote_has_audio", true);
                    upsertLocalSong(detail);
                    emitAudio("done", name, "音频已下载，可以播放");
                } catch (Exception error) {
                    emitAudio("failed", name, "音频下载失败：" + error.getMessage());
                } finally {
                    synchronized (activeAudioFetches) {
                        activeAudioFetches.remove(name);
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public void setLoopKeepAlive(boolean enabled) {
            runOnUiThread(() -> MainActivity.this.setLoopKeepAlive(enabled));
        }

        @JavascriptInterface
        public void syncAll() {
            new Thread(() -> {
                try {
                    String baseUrl = serverUrl();
                    if (baseUrl.isEmpty()) throw new IOException("请先填写同步服务器地址");
                    emit("sync", "running", 0, "正在读取远端歌库");
                    byte[] manifestBytes = httpGetBytes(baseUrl + "/api/sync/manifest");
                    JSONObject manifest = new JSONObject(new String(manifestBytes, StandardCharsets.UTF_8));
                    JSONArray songs = manifest.optJSONArray("songs");
                    if (songs == null) songs = new JSONArray();
                    int failed = 0;
                    List<String> failedNames = new ArrayList<>();
                    JSONArray localSongs = localSongsListJson();
                    ExecutorService executor = Executors.newFixedThreadPool(Math.min(3, Math.max(1, songs.length())));
                    List<Future<String>> futures = new ArrayList<>();
                    for (int index = 0; index < songs.length(); index++) {
                        JSONObject summary = songs.optJSONObject(index);
                        if (summary == null) continue;
                        String name = summary.optString("name", "");
                        if (name.isEmpty()) continue;
                        JSONObject localSummary = findLocalSongSummary(localSongs, name);
                        futures.add(executor.submit(() -> {
                            syncSong(baseUrl, summary, localSummary);
                            return name;
                        }));
                    }
                    executor.shutdown();
                    int completed = 0;
                    for (Future<String> future : futures) {
                        try {
                            String name = future.get();
                            completed += 1;
                            emit("sync", "running", Math.round(completed * 100f / Math.max(futures.size(), 1)), "同步 " + completed + "/" + futures.size() + "：" + name);
                        } catch (Exception error) {
                            failed += 1;
                            Throwable cause = error.getCause() == null ? error : error.getCause();
                            failedNames.add("同步失败：" + (cause.getMessage() == null ? "未知错误" : cause.getMessage()));
                        }
                    }
                    prefs.edit().putString(KEY_LAST_SYNC, String.valueOf(System.currentTimeMillis())).apply();
                    String message = failed == 0
                        ? "同步完成，歌库已刷新，可离线使用"
                        : "同步完成，失败 " + failed + " 首：" + joinFirst(failedNames, 3);
                    emit("sync", "done", 100, message);
                } catch (Exception error) {
                    emit("sync", "failed", 0, "同步失败：" + error.getMessage());
                }
            }).start();
        }

        @JavascriptInterface
        public void chooseAudioForSong(String songName) {
            openImportPicker("audio", cleanSongName(songName), "", REQUEST_IMPORT_AUDIO, "audio/*");
        }

        @JavascriptInterface
        public void chooseLyricsForSong(String songName) {
            chooseLyricsForSong(songName, "");
        }

        @JavascriptInterface
        public void chooseLyricsForSong(String songName, String artist) {
            openImportPicker("lyrics", cleanSongName(songName), artist, REQUEST_IMPORT_LYRICS, "*/*");
        }
    }

    private void startLocalAudioServer() {
        try {
            localAudioServer = new LocalAudioHttpServer();
            localAudioServer.start();
        } catch (IOException ignored) {
            localAudioServer = null;
        }
    }

    private String localAudioUrl(String name) throws IOException {
        if (localAudioServer == null) return "";
        File audio = audioFile(name);
        if (!audio.exists() || audio.length() <= 0) return "";
        String encodedName = URLEncoder.encode(name, "UTF-8").replace("+", "%20");
        return "http://127.0.0.1:" + localAudioServer.port() + "/audio/" + encodedName + "?v=" + audio.lastModified() + "&size=" + audio.length();
    }

    private JSONObject handleLocalPost(String method, String rawPath, String body) throws Exception {
        String normalizedMethod = method == null ? "GET" : method.trim().toUpperCase();
        String path = apiPath(rawPath);
        if ("DELETE".equals(normalizedMethod) && path.startsWith("/api/convert-jobs/")) {
            String jobId = Uri.decode(path.substring("/api/convert-jobs/".length()));
            return handleConvertJobDelete(jobId);
        }
        if (!"POST".equals(normalizedMethod)) throw new IOException("APK 本地版暂不支持这个写方法");

        String songPrefix = "/api/songs/";
        if (path.startsWith(songPrefix) && path.endsWith("/meta")) {
            String name = Uri.decode(path.substring(songPrefix.length(), path.length() - "/meta".length()));
            return handleMetaPost(name, new JSONObject(emptyJsonObject(body)));
        }
        if (path.startsWith(songPrefix) && path.endsWith("/lyrics")) {
            String name = Uri.decode(path.substring(songPrefix.length(), path.length() - "/lyrics".length()));
            return handleLyricsPost(name, new JSONArray(emptyJsonArray(body)));
        }
        if (path.startsWith(songPrefix) && path.endsWith("/rename")) {
            String name = Uri.decode(path.substring(songPrefix.length(), path.length() - "/rename".length()));
            return handleRenamePost(name, new JSONObject(emptyJsonObject(body)));
        }
        if (path.startsWith(songPrefix) && path.endsWith("/delete")) {
            String name = Uri.decode(path.substring(songPrefix.length(), path.length() - "/delete".length()));
            return handleDeletePost(name);
        }
        if ("/api/upload/lyrics-text".equals(path)) {
            return handleLyricsTextPost(new JSONObject(emptyJsonObject(body)));
        }
        if ("/api/settings".equals(path)) {
            return handleSettingsPost(new JSONObject(emptyJsonObject(body)));
        }
        if ("/api/settings/test".equals(path)) {
            return handleSettingsTestPost();
        }
        if ("/api/lyrics-search".equals(path)) {
            return handleLyricsSearchPost(new JSONObject(emptyJsonObject(body)));
        }
        if ("/api/lyrics-preview".equals(path)) {
            return handleLyricsPreviewPost(new JSONObject(emptyJsonObject(body)));
        }
        if ("/api/convert-jobs".equals(path)) {
            return handleConvertJobPost(new JSONObject(emptyJsonObject(body)));
        }
        if (path.startsWith("/api/convert-jobs/") && path.endsWith("/stop")) {
            String jobId = Uri.decode(path.substring("/api/convert-jobs/".length(), path.length() - "/stop".length()));
            return handleConvertJobStop(jobId);
        }
        if (path.startsWith("/api/convert-jobs/") && path.endsWith("/retry")) {
            String jobId = Uri.decode(path.substring("/api/convert-jobs/".length(), path.length() - "/retry".length()));
            return handleConvertJobRetry(jobId);
        }
        if (path.startsWith("/api/lyrics-align/")) {
            String name = Uri.decode(path.substring("/api/lyrics-align/".length()));
            return handleWorkspaceAlignPost(name);
        }
        if (path.startsWith("/api/lyrics-workspace/") && path.endsWith("/from-song")) {
            String name = Uri.decode(path.substring("/api/lyrics-workspace/".length(), path.length() - "/from-song".length()));
            return handleWorkspaceFromSongPost(name, new JSONObject(emptyJsonObject(body)));
        }
        if (path.startsWith("/api/lyrics-workspace/") && path.endsWith("/apply-local")) {
            String name = Uri.decode(path.substring("/api/lyrics-workspace/".length(), path.length() - "/apply-local".length()));
            return handleWorkspaceApplyLocalPost(name, new JSONObject(emptyJsonObject(body)));
        }
        if (path.startsWith("/api/lyrics-workspace/") && path.endsWith("/use-preview")) {
            String name = Uri.decode(path.substring("/api/lyrics-workspace/".length(), path.length() - "/use-preview".length()));
            return handleWorkspaceUsePreviewPost(name, new JSONObject(emptyJsonObject(body)));
        }
        if (path.startsWith("/api/lyrics-workspace/")) {
            String name = Uri.decode(path.substring("/api/lyrics-workspace/".length()));
            return handleWorkspaceSavePost(name, new JSONObject(emptyJsonObject(body)));
        }
        throw new IOException("APK 本地版暂不支持这个接口");
    }

    private boolean isLocalPostPath(String path) {
        String songPrefix = "/api/songs/";
        return path != null && (
            "/api/upload/lyrics-text".equals(path)
                || "/api/settings".equals(path)
                || "/api/settings/test".equals(path)
                || "/api/lyrics-search".equals(path)
                || "/api/lyrics-preview".equals(path)
                || "/api/convert-jobs".equals(path)
                || path.startsWith("/api/lyrics-workspace/")
                || path.startsWith("/api/lyrics-align/")
                || path.startsWith("/api/convert-jobs/") && path.endsWith("/stop")
                || path.startsWith("/api/convert-jobs/") && path.endsWith("/retry")
                || path.startsWith(songPrefix) && (
                    path.endsWith("/meta")
                        || path.endsWith("/lyrics")
                        || path.endsWith("/rename")
                        || path.endsWith("/delete")
                )
        );
    }

    private boolean isLocalDeletePath(String path) {
        return path != null && path.startsWith("/api/convert-jobs/")
            && !path.endsWith("/stop") && !path.endsWith("/retry");
    }

    private String proxyJsonRequest(String method, String path, String body) throws IOException {
        String normalizedMethod = method == null ? "GET" : method.trim().toUpperCase();
        String baseUrl = serverUrl();
        if (baseUrl.isEmpty()) throw new IOException("这个功能需要先配置可选后端");
        return new String(httpRequest(normalizedMethod, baseUrl + path, body).bytes, StandardCharsets.UTF_8);
    }

    private JSONObject handleSettingsPost(JSONObject payload) throws Exception {
        JSONObject settings = readLocalSettings();
        if (payload.has("base_url")) settings.put("base_url", payload.optString("base_url", "").trim());
        if (payload.has("model")) settings.put("model", payload.optString("model", "deepseek-v4-pro").trim());
        if (payload.has("api_key") && !payload.optString("api_key", "").trim().isEmpty()) {
            settings.put("api_key", payload.optString("api_key", "").trim());
        }
        writeLocalSettings(settings);
        JSONObject result = new JSONObject();
        result.put("ok", true);
        return result;
    }

    private JSONObject handleSettingsTestPost() throws Exception {
        JSONObject settings = readLocalSettings();
        String apiKey = settings.optString("api_key", "").trim();
        if (apiKey.isEmpty()) throw new IOException("API key is not configured");

        JSONObject payload = new JSONObject();
        payload.put("model", settings.optString("model", "deepseek-v4-pro"));
        payload.put("temperature", 0);
        payload.put("max_tokens", 8);
        JSONArray messages = new JSONArray();
        messages.put(new JSONObject().put("role", "system").put("content", "Reply with OK only."));
        messages.put(new JSONObject().put("role", "user").put("content", "Connection test. Reply OK."));
        payload.put("messages", messages);

        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Authorization", "Bearer " + apiKey);
        HttpResult response = httpRequest("POST", openAiChatCompletionsUrl(settings.optString("base_url", "")), payload.toString(), headers);
        JSONObject raw = new JSONObject(new String(response.bytes, StandardCharsets.UTF_8));
        String message = "OK";
        JSONArray choices = raw.optJSONArray("choices");
        if (choices != null && choices.length() > 0) {
            JSONObject choice = choices.optJSONObject(0);
            JSONObject contentMessage = choice == null ? null : choice.optJSONObject("message");
            String content = contentMessage == null ? "" : contentMessage.optString("content", "").trim();
            if (!content.isEmpty()) message = content;
        }

        JSONObject result = new JSONObject();
        result.put("ok", true);
        result.put("message", message);
        return result;
    }

    private JSONObject handleLyricsSearchPost(JSONObject payload) throws Exception {
        String songName = payload.optString("song_name", "").trim();
        String artist = payload.optString("artist", "").trim();
        String album = payload.optString("album", "").trim();
        String provider = payload.optString("provider", "aggregate").trim();
        if (songName.isEmpty()) throw new IOException("Song name is required");

        JSONObject result = new JSONObject();
        JSONObject errors = new JSONObject();
        JSONArray results = new JSONArray();
        boolean aggregate = provider.isEmpty() || "aggregate".equals(provider);
        List<String> providers = new ArrayList<>();
        if (aggregate) {
            providers.add("lrclib");
            providers.add("netease");
            providers.add("qq");
            providers.add("kugou");
        } else if (isApkSearchProvider(provider)) {
            providers.add(provider);
        } else {
            errors.put(provider, "未知歌词源");
        }
        if (aggregate) {
            results = searchProvidersConcurrently(providers, songName, artist, album, errors);
        } else if (!providers.isEmpty()) {
            try {
                results = searchProvider(providers.get(0), songName, artist, album);
            } catch (Exception error) {
                errors.put(providers.get(0), error.getMessage());
            }
        }
        result.put("results", results);
        result.put("errors", errors);
        return result;
    }

    private JSONObject handleLyricsPreviewPost(JSONObject payload) throws Exception {
        JSONObject result = payload.optJSONObject("result");
        if (result == null) result = payload;
        String provider = result.optString("provider", "");
        if ("lrclib".equals(provider)) return previewLrclib(result);
        if ("netease".equals(provider)) return previewNetease(result);
        if ("qq".equals(provider)) return previewQq(result);
        if ("kugou".equals(provider)) return previewKugou(result);
        throw new IOException("未知歌词源");
    }

    private boolean isApkSearchProvider(String provider) {
        return "lrclib".equals(provider) || "netease".equals(provider) || "qq".equals(provider) || "kugou".equals(provider);
    }

    private JSONArray searchProvider(String provider, String songName, String artist, String album) throws Exception {
        if ("lrclib".equals(provider)) return searchLrclib(songName, artist, album);
        if ("netease".equals(provider)) return searchNetease(songName, artist, album);
        if ("qq".equals(provider)) return searchQq(songName, artist, album);
        if ("kugou".equals(provider)) return searchKugou(songName, artist, album);
        throw new IOException("未知歌词源");
    }

    private JSONArray searchProvidersConcurrently(List<String> providers, String songName, String artist, String album, JSONObject errors) throws Exception {
        JSONArray results = new JSONArray();
        if (providers.isEmpty()) return results;
        ExecutorService executor = Executors.newFixedThreadPool(Math.min(4, providers.size()));
        Map<String, Future<JSONArray>> futures = new LinkedHashMap<>();
        try {
            for (String provider : providers) {
                Callable<JSONArray> task = () -> searchProvider(provider, songName, artist, album);
                futures.put(provider, executor.submit(task));
            }
            long deadline = System.currentTimeMillis() + SEARCH_AGGREGATE_TIMEOUT_MS;
            for (Map.Entry<String, Future<JSONArray>> entry : futures.entrySet()) {
                long remaining = Math.max(1, deadline - System.currentTimeMillis());
                try {
                    results = mergeSearchResults(results, entry.getValue().get(remaining, TimeUnit.MILLISECONDS));
                } catch (TimeoutException error) {
                    entry.getValue().cancel(true);
                    errors.put(entry.getKey(), "Timed out");
                } catch (Exception error) {
                    errors.put(entry.getKey(), error.getMessage());
                }
            }
        } finally {
            executor.shutdownNow();
        }
        return results;
    }

    private JSONArray searchLrclib(String songName, String artist, String album) throws Exception {
        StringBuilder broad = new StringBuilder();
        appendQuery(broad, "q", (songName + " " + artist).trim());
        String raw = new String(httpGetSearchBytes("https://lrclib.net/api/search?" + broad), StandardCharsets.UTF_8);
        JSONArray items = new JSONArray(raw);
        if (items.length() == 0 && (!artist.trim().isEmpty() || !album.trim().isEmpty())) {
            StringBuilder exact = new StringBuilder();
            appendQuery(exact, "track_name", songName);
            appendQuery(exact, "artist_name", artist);
            appendQuery(exact, "album_name", album);
            items = new JSONArray(new String(httpGetSearchBytes("https://lrclib.net/api/search?" + exact), StandardCharsets.UTF_8));
        }
        JSONArray results = new JSONArray();
        int count = Math.min(items.length(), 20);
        for (int index = 0; index < count; index++) {
            JSONObject item = items.optJSONObject(index);
            if (item == null) continue;
            JSONObject row = new JSONObject();
            boolean hasSynced = !item.optString("syncedLyrics", "").trim().isEmpty();
            row.put("provider", "lrclib");
            row.put("source_song_id", String.valueOf(item.opt("id")));
            row.put("title", item.optString("trackName", ""));
            row.put("artist", item.optString("artistName", ""));
            row.put("album", item.optString("albumName", ""));
            row.put("duration", item.has("duration") ? item.opt("duration") : JSONObject.NULL);
            row.put("has_original", hasSynced || !item.optString("plainLyrics", "").trim().isEmpty());
            row.put("has_translation", false);
            row.put("has_roman", false);
            row.put("has_word_timing", false);
            row.put("score", hasSynced ? 1 : 0.6);
            row.put("match_hint", "lrclib · " + row.optString("artist", "unknown"));
            row.put("source_data", new JSONObject());
            results.put(row);
        }
        return results;
    }

    private JSONArray searchNetease(String songName, String artist, String album) throws Exception {
        String keyword = (songName + " " + artist).trim();
        StringBuilder query = new StringBuilder();
        appendQuery(query, "s", keyword);
        appendQuery(query, "type", "1");
        appendQuery(query, "offset", "0");
        appendQuery(query, "limit", "10");
        String url = "https://music.163.com/api/search/get/web?" + query;
        String raw = new String(httpGetSearchBytes(url, neteaseHeaders()), StandardCharsets.UTF_8);
        JSONObject data = new JSONObject(raw);
        JSONObject result = data.optJSONObject("result");
        JSONArray songs = result == null ? new JSONArray() : result.optJSONArray("songs");
        if (songs == null) songs = new JSONArray();

        JSONArray results = new JSONArray();
        int count = Math.min(songs.length(), 20);
        for (int index = 0; index < count; index++) {
            JSONObject item = songs.optJSONObject(index);
            if (item == null) continue;
            Object sourceId = item.opt("id");
            if (sourceId == null || JSONObject.NULL.equals(sourceId)) continue;
            JSONObject albumObject = item.optJSONObject("album");
            JSONObject row = new JSONObject();
            row.put("provider", "netease");
            row.put("source_song_id", String.valueOf(sourceId));
            row.put("title", item.optString("name", ""));
            row.put("artist", joinArtistNames(item.optJSONArray("artists")));
            row.put("album", albumObject == null ? "" : albumObject.optString("name", ""));
            long durationMs = item.optLong("duration", 0);
            if (durationMs > 0) {
                row.put("duration", Math.round(durationMs / 1000.0));
            } else {
                row.put("duration", JSONObject.NULL);
            }
            row.put("has_original", true);
            row.put("has_translation", true);
            row.put("has_roman", false);
            row.put("has_word_timing", false);
            row.put("score", JSONObject.NULL);
            row.put("match_hint", "netease · " + row.optString("artist", "unknown"));
            row.put("source_data", new JSONObject());
            results.put(row);
        }
        return results;
    }

    private JSONArray searchQq(String songName, String artist, String album) throws Exception {
        String keyword = (songName + " " + artist).trim();
        String url = "https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?format=json&key=" + urlEncode(keyword);
        String raw = new String(httpGetSearchBytes(url, qqHeaders()), StandardCharsets.UTF_8);
        JSONObject data = new JSONObject(raw);
        JSONObject rootData = data.optJSONObject("data");
        JSONObject song = rootData == null ? null : rootData.optJSONObject("song");
        JSONArray items = song == null ? new JSONArray() : song.optJSONArray("itemlist");
        if (items == null) items = new JSONArray();
        JSONArray results = new JSONArray();
        int count = Math.min(items.length(), 20);
        for (int index = 0; index < count; index++) {
            JSONObject item = items.optJSONObject(index);
            if (item == null) continue;
            String songId = firstNonEmpty(item.optString("mid", ""), item.optString("songmid", ""));
            if (songId.isEmpty()) continue;
            JSONObject sourceData = new JSONObject();
            sourceData.put("qq_id", item.optString("id", ""));
            sourceData.put("docid", item.optString("docid", ""));
            JSONObject row = new JSONObject();
            row.put("provider", "qq");
            row.put("source_song_id", songId);
            row.put("title", item.optString("name", ""));
            row.put("artist", item.optString("singer", ""));
            row.put("album", item.optString("albumname", ""));
            row.put("duration", JSONObject.NULL);
            row.put("has_original", true);
            row.put("has_translation", true);
            row.put("has_roman", false);
            row.put("has_word_timing", false);
            row.put("score", JSONObject.NULL);
            row.put("match_hint", "qq · " + row.optString("artist", "unknown"));
            row.put("source_data", sourceData);
            results.put(row);
        }
        return results;
    }

    private JSONArray searchKugou(String songName, String artist, String album) throws Exception {
        String keyword = (songName + " " + artist).trim();
        StringBuilder query = new StringBuilder();
        appendQuery(query, "keyword", keyword);
        appendQuery(query, "page", "1");
        appendQuery(query, "pagesize", "10");
        String url = "https://songsearch.kugou.com/song_search_v2?" + query;
        String raw = new String(httpGetSearchBytes(url), StandardCharsets.UTF_8);
        JSONObject data = new JSONObject(raw);
        JSONObject dataObject = data.optJSONObject("data");
        JSONArray songs = dataObject == null ? new JSONArray() : dataObject.optJSONArray("lists");
        if (songs == null) songs = new JSONArray();

        JSONArray results = new JSONArray();
        int count = Math.min(songs.length(), 20);
        for (int index = 0; index < count; index++) {
            JSONObject item = songs.optJSONObject(index);
            if (item == null) continue;
            String fileHash = firstNonEmpty(item.optString("FileHash", ""), item.optString("Hash", ""));
            if (fileHash.isEmpty()) continue;
            JSONObject sourceData = new JSONObject();
            sourceData.put("album_id", item.opt("AlbumID"));
            sourceData.put("file_hash", fileHash);
            JSONObject row = new JSONObject();
            row.put("provider", "kugou");
            row.put("source_song_id", fileHash);
            row.put("title", item.optString("SongName", ""));
            row.put("artist", item.optString("SingerName", ""));
            row.put("album", item.optString("AlbumName", ""));
            if (item.has("Duration")) {
                row.put("duration", item.opt("Duration"));
            } else {
                row.put("duration", JSONObject.NULL);
            }
            row.put("has_original", true);
            row.put("has_translation", false);
            row.put("has_roman", false);
            row.put("has_word_timing", false);
            row.put("score", JSONObject.NULL);
            row.put("match_hint", "kugou · " + row.optString("artist", "unknown"));
            row.put("source_data", sourceData);
            results.put(row);
        }
        return results;
    }

    private JSONObject previewLrclib(JSONObject result) throws Exception {
        String sourceId = result.optString("source_song_id", "").trim();
        if (sourceId.isEmpty()) throw new IOException("Search result is missing source_song_id");
        String raw = new String(httpGetSearchBytes("https://lrclib.net/api/get/" + urlEncode(sourceId)), StandardCharsets.UTF_8);
        JSONObject data = new JSONObject(raw);
        String original = data.optString("syncedLyrics", "");
        if (original.trim().isEmpty()) original = data.optString("plainLyrics", "");
        return previewPayload(result, original, "", "");
    }

    private JSONObject previewNetease(JSONObject result) throws Exception {
        String sourceId = result.optString("source_song_id", "").trim();
        if (sourceId.isEmpty()) throw new IOException("Search result is missing source_song_id");
        StringBuilder query = new StringBuilder();
        appendQuery(query, "id", sourceId);
        appendQuery(query, "lv", "1");
        appendQuery(query, "kv", "1");
        appendQuery(query, "tv", "-1");
        appendQuery(query, "rv", "1");
        String url = "https://music.163.com/api/song/lyric?" + query;
        String raw = new String(httpGetSearchBytes(url, neteaseHeaders()), StandardCharsets.UTF_8);
        JSONObject data = new JSONObject(raw);
        String original = optObjectString(data, "lrc", "lyric");
        String translation = optObjectString(data, "tlyric", "lyric");
        String roman = optObjectString(data, "romalrc", "lyric");
        return previewPayload(result, original, translation, roman);
    }

    private JSONObject previewQq(JSONObject result) throws Exception {
        String songMid = result.optString("source_song_id", "").trim();
        if (songMid.isEmpty()) throw new IOException("Search result is missing source_song_id");
        StringBuilder query = new StringBuilder();
        appendQuery(query, "songmid", songMid);
        appendQuery(query, "g_tk", "5381");
        appendQuery(query, "format", "json");
        appendQuery(query, "nobase64", "1");
        String url = "https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?" + query;
        String raw = new String(httpGetSearchBytes(url, qqHeaders()), StandardCharsets.UTF_8);
        JSONObject data = new JSONObject(raw);
        String original = data.optString("lyric", "");
        String translation = data.optString("trans", "");
        String roman = data.optString("roma", "");
        return previewPayload(result, original, translation, roman);
    }

    private JSONObject previewKugou(JSONObject result) throws Exception {
        JSONObject source = result.optJSONObject("source_data");
        if (source == null) source = new JSONObject();
        String keyword = (result.optString("title", "") + " " + result.optString("artist", "")).trim();
        String fileHash = firstNonEmpty(source.optString("file_hash", ""), result.optString("source_song_id", ""));
        StringBuilder searchQuery = new StringBuilder();
        appendQuery(searchQuery, "ver", "1");
        appendQuery(searchQuery, "man", "yes");
        appendQuery(searchQuery, "client", "pc");
        appendQuery(searchQuery, "keyword", keyword);
        appendQuery(searchQuery, "duration", result.optString("duration", "0"));
        appendQuery(searchQuery, "hash", fileHash);
        String searchUrl = "https://lyrics.kugou.com/search?" + searchQuery;
        String searchRaw = new String(httpGetSearchBytes(searchUrl), StandardCharsets.UTF_8);
        JSONObject searchData = new JSONObject(searchRaw);
        JSONArray candidates = searchData.optJSONArray("candidates");
        if (candidates == null || candidates.length() == 0) return previewPayload(result, "", "", "");
        JSONObject candidate = candidates.optJSONObject(0);
        if (candidate == null) return previewPayload(result, "", "", "");

        StringBuilder downloadQuery = new StringBuilder();
        appendQuery(downloadQuery, "ver", "1");
        appendQuery(downloadQuery, "client", "pc");
        appendQuery(downloadQuery, "id", candidate.optString("id", ""));
        appendQuery(downloadQuery, "accesskey", candidate.optString("accesskey", ""));
        appendQuery(downloadQuery, "fmt", "lrc");
        appendQuery(downloadQuery, "charset", "utf8");
        String downloadUrl = "https://lyrics.kugou.com/download?" + downloadQuery;
        String downloadRaw = new String(httpGetSearchBytes(downloadUrl), StandardCharsets.UTF_8);
        JSONObject data = new JSONObject(downloadRaw);
        String encoded = data.optString("content", "");
        String lyric = "";
        if (!encoded.trim().isEmpty()) {
            try {
                lyric = new String(Base64.decode(encoded, Base64.DEFAULT), StandardCharsets.UTF_8);
            } catch (Exception ignored) {
                lyric = "";
            }
        }
        return previewPayload(result, lyric, "", "");
    }

    private JSONObject previewPayload(JSONObject result, String original, String translation, String roman) throws Exception {
        JSONObject preview = new JSONObject();
        preview.put("result", result);
        preview.put("original_lrc", original == null ? "" : original);
        preview.put("translation_lrc", translation == null ? "" : translation);
        preview.put("roman_lrc", roman == null ? "" : roman);
        preview.put("line_rows", alignLrcSources(preview.optString("original_lrc", ""), preview.optString("translation_lrc", ""), preview.optString("roman_lrc", "")));
        preview.put("has_translation", !preview.optString("translation_lrc", "").trim().isEmpty());
        preview.put("has_roman", !preview.optString("roman_lrc", "").trim().isEmpty());
        return preview;
    }

    private JSONArray mergeSearchResults(JSONArray first, JSONArray second) throws Exception {
        JSONArray merged = new JSONArray();
        for (int source = 0; source < 2; source++) {
            JSONArray items = source == 0 ? first : second;
            for (int index = 0; index < items.length(); index++) {
                JSONObject candidate = items.optJSONObject(index);
                if (candidate == null) continue;
                String key = candidate.optString("provider", "") + ":" + candidate.optString("source_song_id", "");
                boolean seen = false;
                for (int existingIndex = 0; existingIndex < merged.length(); existingIndex++) {
                    JSONObject existing = merged.optJSONObject(existingIndex);
                    if (existing != null && key.equals(existing.optString("provider", "") + ":" + existing.optString("source_song_id", ""))) {
                        seen = true;
                        break;
                    }
                }
                if (!seen) merged.put(candidate);
            }
        }
        return merged;
    }

    private JSONObject handleWorkspaceSavePost(String name, JSONObject payload) throws Exception {
        String songName = cleanSongName(payload.optString("song_name", name));
        if (songName.isEmpty()) throw new IOException("Song name is required");
        JSONObject existing = readJsonObject(workspaceFile(songName));
        String originalLrc = payload.has("original_lrc") ? payload.optString("original_lrc", "") : existing.optString("original_lrc", "");
        String translationLrc = payload.has("translation_lrc") ? payload.optString("translation_lrc", "") : existing.optString("translation_lrc", "");
        String romanLrc = payload.has("roman_lrc") ? payload.optString("roman_lrc", "") : existing.optString("roman_lrc", "");

        JSONObject workspace = new JSONObject();
        workspace.put("song_name", songName);
        workspace.put("artist", payload.optString("artist", existing.optString("artist", "")));
        workspace.put("source", payload.optJSONObject("source") != null ? payload.optJSONObject("source") : existing.optJSONObject("source") != null ? existing.optJSONObject("source") : new JSONObject());
        workspace.put("original_lrc", originalLrc);
        workspace.put("translation_lrc", translationLrc);
        workspace.put("roman_lrc", romanLrc);
        workspace.put("line_rows", alignLrcSources(originalLrc, translationLrc, romanLrc));
        workspace.put("generated_lyrics", payload.optJSONArray("generated_lyrics") != null ? payload.optJSONArray("generated_lyrics") : new JSONArray());
        workspace.put("status", "draft");
        workspace.put("updated_at", nowText());
        writeJsonObject(workspaceFile(songName), workspace);
        return workspace;
    }

    private JSONObject handleWorkspaceUsePreviewPost(String name, JSONObject payload) throws Exception {
        JSONObject result = payload.optJSONObject("result");
        JSONObject preview = payload.optJSONObject("preview");
        if (result == null || preview == null) throw new IOException("Preview result is required");
        String songName = cleanSongName(payload.optString("song_name", name));
        if (songName.isEmpty()) throw new IOException("Song name is required");

        JSONObject source = new JSONObject();
        source.put("provider", result.optString("provider", ""));
        source.put("song_id", result.optString("source_song_id", ""));
        source.put("album", result.optString("album", ""));
        source.put("duration", result.has("duration") ? result.opt("duration") : JSONObject.NULL);

        JSONObject workspace = new JSONObject();
        workspace.put("song_name", songName);
        workspace.put("artist", payload.optString("artist", result.optString("artist", "")));
        workspace.put("source", source);
        workspace.put("original_lrc", preview.optString("original_lrc", ""));
        workspace.put("translation_lrc", preview.optString("translation_lrc", ""));
        workspace.put("roman_lrc", preview.optString("roman_lrc", ""));
        workspace.put("line_rows", alignLrcSources(workspace.optString("original_lrc", ""), workspace.optString("translation_lrc", ""), workspace.optString("roman_lrc", "")));
        workspace.put("generated_lyrics", new JSONArray());
        workspace.put("status", "draft");
        workspace.put("updated_at", nowText());
        writeJsonObject(workspaceFile(songName), workspace);
        return workspace;
    }

    private JSONObject handleWorkspaceAlignPost(String name) throws Exception {
        JSONObject workspace = readJsonObject(workspaceFile(name));
        if (workspace.length() == 0) throw new IOException("Lyrics workspace not found");
        workspace.put("line_rows", alignLrcSources(
            workspace.optString("original_lrc", ""),
            workspace.optString("translation_lrc", ""),
            workspace.optString("roman_lrc", "")
        ));
        workspace.put("generated_lyrics", new JSONArray());
        workspace.put("status", "draft");
        workspace.put("updated_at", nowText());
        writeJsonObject(workspaceFile(name), workspace);
        return workspace;
    }

    private JSONObject handleWorkspaceFromSongPost(String rawName, JSONObject payload) throws Exception {
        String songName = cleanSongName(rawName);
        JSONObject detail = readLocalSong(songName);
        JSONArray lyrics = detail.optJSONArray("lyrics");
        if (lyrics == null || lyrics.length() == 0) throw new IOException("这首歌还没有歌词，无法生成注音草稿");
        List<String> originals = new ArrayList<>();
        List<String> translations = new ArrayList<>();
        List<String> readings = new ArrayList<>();
        for (int index = 0; index < lyrics.length(); index++) {
            JSONObject line = lyrics.optJSONObject(index);
            if (line == null) continue;
            double timestamp = line.optDouble("time", 0);
            if (!Double.isFinite(timestamp) || timestamp < 0) throw new IOException("歌词时间戳必须是非负有限数字");
            long milliseconds = Math.round(timestamp * 1000);
            String stamp = String.format(Locale.ROOT, "[%02d:%02d.%03d]", milliseconds / 60000, milliseconds / 1000 % 60, milliseconds % 1000);
            String original = line.optString("original_html", "")
                .replaceAll("(?is)<\\s*(?:rt|rp)\\b[^>]*>.*?<\\s*/\\s*(?:rt|rp)\\s*>", "")
                .replaceAll("<[^>]+>", "");
            original = decodeLyricEntities(original).trim();
            String translation = line.optString("translation", "").trim();
            String roman = line.optString("roman", "").trim();
            if (roman.isEmpty()) roman = line.optString("roman_or_pronunciation", "").trim();
            if (!original.isEmpty()) originals.add(stamp + original);
            if (!translation.isEmpty()) translations.add(stamp + translation);
            if (!roman.isEmpty()) readings.add(stamp + roman);
        }
        String originalLrc = TextUtils.join("\n", originals);
        String translationLrc = TextUtils.join("\n", translations);
        String romanLrc = TextUtils.join("\n", readings);
        if (!payload.optString("original_lrc", "").trim().isEmpty()) {
            originalLrc = payload.getString("original_lrc");
            translationLrc = payload.optString("translation_lrc", "");
            romanLrc = payload.optString("roman_lrc", "");
        } else {
            if (!payload.optString("translation_lrc", "").trim().isEmpty()) translationLrc = payload.getString("translation_lrc");
            if (!payload.optString("roman_lrc", "").trim().isEmpty()) romanLrc = payload.getString("roman_lrc");
        }
        JSONObject source = detail.optJSONObject("source") == null ? new JSONObject() : new JSONObject(detail.getJSONObject("source").toString());
        source.put("album", detail.optString("album", ""));
        JSONObject workspace = new JSONObject();
        workspace.put("song_name", songName);
        workspace.put("artist", detail.optString("artist", ""));
        workspace.put("source", source);
        workspace.put("original_lrc", originalLrc);
        workspace.put("translation_lrc", translationLrc);
        workspace.put("roman_lrc", romanLrc);
        workspace.put("line_rows", alignLrcSources(originalLrc, translationLrc, romanLrc));
        workspace.put("generated_lyrics", new JSONArray());
        workspace.put("status", "draft");
        workspace.put("updated_at", nowText());
        writeJsonObject(workspaceFile(songName), workspace);
        return workspace;
    }

    private String decodeLyricEntities(String value) {
        // Decode one entity at a time: Html.fromHtml on the whole lyric would
        // collapse meaningful internal spaces while creating a source draft.
        Matcher entities = Pattern.compile("&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);").matcher(value);
        StringBuffer result = new StringBuffer();
        while (entities.find()) {
            String decoded = Html.fromHtml(entities.group(), Html.FROM_HTML_MODE_LEGACY).toString();
            entities.appendReplacement(result, Matcher.quoteReplacement(decoded));
        }
        entities.appendTail(result);
        return result.toString();
    }

    private JSONObject handleWorkspaceApplyLocalPost(String rawName, JSONObject payload) throws Exception {
        String songName = cleanSongName(rawName);
        JSONObject workspace = readJsonObject(workspaceFile(songName));
        if (workspace.length() == 0) throw new IOException("Lyrics workspace not found");
        for (String field : new String[] {"original_lrc", "translation_lrc", "roman_lrc"}) {
            if (!(payload.opt(field) instanceof String) || !payload.getString(field).equals(workspace.optString(field, ""))) {
                throw new IOException("歌词草稿已变化，请重新预览本地注音后再保存");
            }
        }
        JSONArray rows = workspace.optJSONArray("line_rows");
        JSONArray items = payload.optJSONArray("lyrics");
        if (rows == null || rows.length() == 0) throw new IOException("草稿中没有已对齐的歌词");
        if (items == null || items.length() != rows.length()) throw new IOException("本地注音的行数必须与草稿一致");
        JSONArray generated = new JSONArray();
        for (int index = 0; index < rows.length(); index++) {
            JSONObject source = rows.optJSONObject(index);
            JSONObject item = items.optJSONObject(index);
            String label = "第 " + (index + 1) + " 行";
            if (source == null || item == null) throw new IOException(label + "歌词必须是对象");
            Object timestamp = item.opt("time");
            if (!(timestamp instanceof Number) || !Double.isFinite(((Number) timestamp).doubleValue())
                    || ((Number) timestamp).doubleValue() < 0
                    || ((Number) timestamp).doubleValue() != source.optDouble("time", Double.NaN)) {
                throw new IOException(label + "的时间戳与草稿不一致");
            }
            if (!(item.opt("original_html") instanceof String)) throw new IOException(label + " original_html 必须是字符串");
            String originalHtml = item.getString("original_html");
            if (!localRubyBaseText(originalHtml).equals(source.optString("original", ""))) {
                throw new IOException(label + "的原文被改写，请重新预览");
            }
            JSONObject line = new JSONObject();
            line.put("time", source.get("time"));
            line.put("original_html", originalHtml);
            line.put("translation", source.optString("translation", ""));
            line.put("roman", source.optString("roman", ""));
            generated.put(line);
        }
        boolean existingSong = songJsonFile(songName).exists();
        JSONObject detail = readLocalSong(songName);
        if (!existingSong) {
            detail.put("title", workspace.optString("song_name", songName));
            String artist = workspace.optString("artist", "").trim();
            detail.put("artists", artist.isEmpty() ? new JSONArray() : new JSONArray().put(artist));
            detail.put("artist", artist);
            detail.put("source", workspace.optJSONObject("source") == null ? new JSONObject() : workspace.getJSONObject("source"));
        }
        detail.put("lyrics", generated);
        detail.put("has_lyrics", true);
        detail.put("lyrics_type", "json");
        workspace.put("song_name", songName);
        workspace.put("generated_lyrics", generated);
        workspace.put("status", "generated");
        workspace.put("generation_method", "local");
        workspace.put("errors", new JSONArray());
        workspace.put("updated_at", nowText());
        upsertLocalSong(detail);
        writeJsonObject(workspaceFile(songName), workspace);
        JSONObject result = new JSONObject(workspace.toString());
        result.put("ok", true);
        result.put("method", "local");
        return result;
    }

    // Keep this grammar identical to web_app.local_ruby_base_text: validation
    // must not trim, normalize, or silently sanitize the converter's output.
    private static String localRubyBaseText(String value) throws IOException {
        List<String> stack = new ArrayList<>();
        StringBuilder base = new StringBuilder();
        Matcher tokens = Pattern.compile("<[^>]*>|&[^;\\s<&]*;|[^<&]+|[<&]").matcher(value);
        while (tokens.find()) {
            String token = tokens.group();
            if (token.startsWith("<")) {
                Matcher tag = Pattern.compile("<(/?)(ruby|rt|rp)>").matcher(token);
                if (!tag.matches()) throw new IOException("本地注音仅允许无属性的 ruby、rt、rp 标签");
                String name = tag.group(2);
                if (!tag.group(1).isEmpty()) {
                    if (stack.isEmpty() || !stack.remove(stack.size() - 1).equals(name)) {
                        throw new IOException("注音标签未正确闭合");
                    }
                } else {
                    if (("ruby".equals(name) && !stack.isEmpty())
                            || (!"ruby".equals(name) && (stack.size() != 1 || !"ruby".equals(stack.get(0))))) {
                        throw new IOException("注音标签不能嵌套或脱离 ruby");
                    }
                    stack.add(name);
                }
                continue;
            }
            if (token.startsWith("&")) {
                if (token.length() < 3 || !token.endsWith(";")) throw new IOException("歌词中的 & 必须正确转义");
                String entity = token.substring(1, token.length() - 1);
                switch (entity) {
                    case "amp": token = "&"; break;
                    case "lt": token = "<"; break;
                    case "gt": token = ">"; break;
                    case "quot": token = "\""; break;
                    case "apos": token = "'"; break;
                    default:
                        if (!entity.matches("#(?:[0-9]+|x[0-9a-fA-F]+)")) throw new IOException("歌词中的 & 必须正确转义");
                        int codepoint;
                        try {
                            codepoint = entity.startsWith("#x") ? Integer.parseInt(entity.substring(2), 16) : Integer.parseInt(entity.substring(1));
                        } catch (NumberFormatException error) {
                            throw new IOException("无效的 HTML 字符实体");
                        }
                        if (codepoint <= 0 || codepoint > 0x10ffff || (codepoint >= 0xd800 && codepoint <= 0xdfff)
                                || (codepoint >= 0x80 && codepoint <= 0x9f)) {
                            throw new IOException("无效的 HTML 字符实体");
                        }
                        token = new String(Character.toChars(codepoint));
                }
            }
            if (stack.isEmpty() || "ruby".equals(stack.get(stack.size() - 1))) base.append(token);
        }
        if (!stack.isEmpty()) throw new IOException("注音标签未闭合");
        return base.toString();
    }

    private JSONObject handleConvertJobPost(JSONObject payload) throws Exception {
        String songName = cleanSongName(payload.optString("song_name", ""));
        String type = payload.optString("type", payload.optString("job_type", "generate_ruby_from_rows"));
        if (songName.isEmpty()) throw new IOException("Song name is required");
        if (!"generate_ruby_from_rows".equals(type)) throw new IOException("旧歌词生成流程已停用");
        if (!workspaceFile(songName).exists()) throw new IOException("Lyrics workspace not found");
        if (readLocalSettings().optString("api_key", "").trim().isEmpty()) throw new IOException("API key is not configured");

        String jobId = UUID.randomUUID().toString().replace("-", "");
        JSONObject job = new JSONObject();
        job.put("id", jobId);
        job.put("type", "generate_ruby_from_rows");
        job.put("song_name", songName);
        job.put("mode", "workspace");
        job.put("progress", 0);
        job.put("status", "queued");
        job.put("message", "APK 本地任务已加入后台队列");
        job.put("steps", new JSONArray().put(step("APK 本地任务已加入后台队列")));
        job.put("created_at", nowText());
        job.put("updated_at", nowText());
        job.put("payload", payload);
        saveJob(job);
        startLocalRubyJob(jobId, songName);
        return publicJob(job);
    }

    private JSONObject handleConvertJobStop(String jobId) throws Exception {
        JSONObject job = readJobsJson().optJSONObject(jobId);
        if (job == null) throw new IOException("Job not found");
        job.put("stop_requested", true);
        job.put("status", "stopped");
        job.put("message", "任务已停止");
        job.put("updated_at", nowText());
        saveJob(job);
        return publicJob(job);
    }

    private JSONObject handleConvertJobRetry(String jobId) throws Exception {
        JSONObject job = readJobsJson().optJSONObject(jobId);
        if (job == null) throw new IOException("Job not found");
        if (!"failed".equals(job.optString("status", "")) && !"stopped".equals(job.optString("status", ""))) {
            throw new IOException("Only failed or stopped jobs can be retried");
        }
        if (job.optJSONObject("payload") == null) throw new IOException("Job payload is missing, cannot retry");
        if (!"generate_ruby_from_rows".equals(job.optString("type", ""))) {
            throw new IOException("该历史任务使用的旧生成流程已停用，请重新生成");
        }
        String songName = cleanSongName(job.optString("song_name", ""));
        if (songName.isEmpty()) throw new IOException("Song name is required");
        if (!workspaceFile(songName).exists()) throw new IOException("Lyrics workspace not found");
        if (readLocalSettings().optString("api_key", "").trim().isEmpty()) throw new IOException("API key is not configured");
        job.put("status", "queued");
        job.put("progress", 0);
        job.remove("error");
        job.remove("result");
        job.remove("finished_at");
        job.put("stop_requested", false);
        String message = "任务已重新加入后台队列（重试）";
        job.put("message", message);
        job.put("steps", new JSONArray().put(step(message)));
        job.put("updated_at", nowText());
        saveJob(job);
        startLocalRubyJob(jobId, songName);
        return publicJob(job);
    }

    private JSONObject handleConvertJobDelete(String jobId) throws Exception {
        JSONObject jobs = readJobsJson();
        jobs.remove(jobId);
        writeJobsJson(jobs);
        JSONObject result = new JSONObject();
        result.put("ok", true);
        return result;
    }

    private void startLocalRubyJob(String jobId, String songName) {
        new Thread(() -> runLocalRubyJob(jobId, songName)).start();
    }

    private void runLocalRubyJob(String jobId, String songName) {
        try {
            updateJob(jobId, "running", 1, "任务已开始", false);
            performLocalRubyGeneration(jobId, songName);
            updateJob(jobId, "done", 100, "生成完成", true);
        } catch (Exception error) {
            try {
                if ("TASK_STOPPED".equals(error.getMessage())) {
                    updateJob(jobId, "stopped", 100, "任务已停止", true);
                } else {
                    updateJob(jobId, "failed", 100, "生成失败：" + error.getMessage(), true);
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void performLocalRubyGeneration(String jobId, String songName) throws Exception {
        JSONObject workspace = readJsonObject(workspaceFile(songName));
        if (workspace.length() == 0) throw new IOException("Lyrics workspace not found");
        JSONArray rows = workspace.optJSONArray("line_rows");
        if (rows == null || rows.length() == 0) throw new IOException("Workspace has no aligned lyric rows");
        JSONObject settings = readLocalSettings();
        if (settings.optString("api_key", "").trim().isEmpty()) throw new IOException("API key is not configured");

        workspace.put("status", "generating");
        workspace.put("errors", new JSONArray());
        workspace.put("generated_lyrics", new JSONArray());
        workspace.put("updated_at", nowText());
        writeJsonObject(workspaceFile(songName), workspace);

        JSONArray generated = new JSONArray();
        int chunkSize = 8;
        int totalChunks = Math.max(1, (int) Math.ceil(rows.length() / (double) chunkSize));
        for (int start = 0, chunkNumber = 1; start < rows.length(); start += chunkSize, chunkNumber++) {
            if (jobStopRequested(jobId)) throw new IOException("TASK_STOPPED");
            int end = Math.min(rows.length(), start + chunkSize);
            appendJobStep(jobId, "正在生成第 " + chunkNumber + "/" + totalChunks + " 段");
            JSONArray chunk = new JSONArray();
            for (int index = start; index < end; index++) chunk.put(rows.getJSONObject(index));
            JSONArray chunkResult = generateRubyChunk(settings, workspace, chunk, chunkNumber, totalChunks);
            for (int index = 0; index < chunkResult.length(); index++) generated.put(chunkResult.getJSONObject(index));
            int progress = 1 + Math.round((chunkNumber / (float) totalChunks) * 94);
            updateJob(jobId, "running", progress, "已完成 " + chunkNumber + "/" + totalChunks + " 段", false);
        }

        workspace.put("generated_lyrics", generated);
        workspace.put("status", "generated");
        workspace.put("errors", new JSONArray());
        workspace.put("updated_at", nowText());
        writeJsonObject(workspaceFile(songName), workspace);

        // 生成结果就是正式歌库数据；workspace 只保留任务状态和可回看结果。
        JSONObject detail = readLocalSong(cleanSongName(songName));
        detail.put("lyrics", generated);
        detail.put("has_lyrics", true);
        detail.put("lyrics_type", "json");
        upsertLocalSong(detail);
    }

    private JSONArray generateRubyChunk(JSONObject settings, JSONObject workspace, JSONArray rows, int chunkNumber, int totalChunks) throws Exception {
        JSONArray targetRows = new JSONArray();
        for (int index = 0; index < rows.length(); index++) {
            JSONObject row = rows.getJSONObject(index);
            JSONObject target = new JSONObject();
            target.put("row_number", index + 1);
            target.put("index", row.optInt("index", index));
            target.put("time", row.opt("time"));
            target.put("original", row.optString("original", ""));
            target.put("translation", row.optString("translation", ""));
            target.put("roman_or_pronunciation", row.optString("roman", ""));
            targetRows.put(target);
        }

        JSONObject task = new JSONObject();
        task.put("task", "Generate ruby annotated JSON for aligned lyric rows.");
        task.put("song_name", workspace.optString("song_name", ""));
        task.put("artist", workspace.optString("artist", ""));
        task.put("chunk_number", chunkNumber);
        task.put("total_chunks", totalChunks);
        task.put("rules", "Return JSON object only. Schema: {\"items\":[{\"row_number\":1,\"original_html\":\"lyrics with <ruby>漢字<rt>かんじ</rt></ruby>\",\"translation\":\"plain translation or empty\"}]}. Preserve every original lyric exactly outside ruby tags. Do not add rows or remove rows.");
        task.put("target_rows", targetRows);

        JSONObject request = new JSONObject();
        request.put("model", settings.optString("model", "deepseek-v4-pro"));
        request.put("temperature", 0.1);
        request.put("max_tokens", 6000);
        request.put("response_format", new JSONObject().put("type", "json_object"));
        JSONArray messages = new JSONArray();
        messages.put(new JSONObject().put("role", "system").put("content", "You generate strict JSON for Japanese lyric ruby annotation. Return JSON only."));
        messages.put(new JSONObject().put("role", "user").put("content", task.toString()));
        request.put("messages", messages);

        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Authorization", "Bearer " + settings.optString("api_key", ""));
        HttpResult response;
        try {
            response = httpRequest("POST", openAiChatCompletionsUrl(settings.optString("base_url", "")), request.toString(), headers);
        } catch (IOException error) {
            if (!unsupportedJsonMode(error.getMessage())) throw error;
            request.remove("response_format");
            response = httpRequest("POST", openAiChatCompletionsUrl(settings.optString("base_url", "")), request.toString(), headers);
        }
        JSONObject raw = new JSONObject(new String(response.bytes, StandardCharsets.UTF_8));
        JSONArray choices = raw.optJSONArray("choices");
        if (choices == null || choices.length() == 0) throw new IOException("模型没有返回 choices");
        JSONObject message = choices.getJSONObject(0).optJSONObject("message");
        String content = message == null ? "" : message.optString("content", "").trim();
        JSONArray items = modelItems(content);

        JSONArray normalized = new JSONArray();
        for (int index = 0; index < rows.length(); index++) {
            JSONObject source = rows.getJSONObject(index);
            JSONObject item = itemForRow(items, index + 1, index);
            JSONObject line = new JSONObject();
            line.put("time", source.opt("time"));
            String originalHtml = item == null ? "" : item.optString("original_html", "");
            if (originalHtml.trim().isEmpty()) originalHtml = source.optString("original", "");
            line.put("original_html", originalHtml);
            line.put("translation", item == null ? source.optString("translation", "") : item.optString("translation", source.optString("translation", "")));
            line.put("roman", source.optString("roman", ""));
            normalized.put(line);
        }
        return normalized;
    }

    private JSONObject handleMetaPost(String name, JSONObject payload) throws Exception {
        JSONObject detail = readLocalSong(cleanSongName(name));
        if (payload.has("saved_key")) detail.put("saved_key", payload.optInt("saved_key", 0));
        if (payload.has("range")) detail.put("range", payload.optString("range", ""));
        if (payload.has("learned")) detail.put("learned", payload.optBoolean("learned", false));
        upsertLocalSong(detail);

        JSONObject info = new JSONObject();
        info.put("saved_key", detail.optInt("saved_key", 0));
        info.put("range", detail.optString("range", ""));
        info.put("learned", detail.optBoolean("learned", false));
        JSONObject result = new JSONObject();
        result.put("ok", true);
        result.put("info", info);
        return result;
    }

    private JSONObject handleLyricsPost(String name, JSONArray lyrics) throws Exception {
        JSONObject detail = readLocalSong(cleanSongName(name));
        detail.put("lyrics", lyrics);
        detail.put("has_lyrics", true);
        detail.put("lyrics_type", "json");
        upsertLocalSong(detail);

        JSONObject result = new JSONObject();
        result.put("ok", true);
        result.put("song_name", detail.optString("name", name));
        result.put("lines", lyrics.length());
        return result;
    }

    private JSONObject handleLyricsTextPost(JSONObject payload) throws Exception {
        String targetSong = cleanSongName(payload.optString("target_song", ""));
        String songName = targetSong.isEmpty() ? cleanSongName(payload.optString("song_name", "")) : targetSong;
        String lyricsText = payload.optString("lyrics_text", "").trim();
        String lyricsType = payload.optString("lyrics_type", "lrc").trim().toLowerCase();
        if (songName.isEmpty()) throw new IOException("Song name is required");
        if (lyricsText.isEmpty()) throw new IOException("Lyrics text is required");
        if (!"lrc".equals(lyricsType) && !"json".equals(lyricsType)) throw new IOException("Lyrics type must be lrc or json");

        JSONObject detail = readLocalSong(songName);
        if (targetSong.length() > 0 && !detail.optBoolean("has_audio", false) && !detail.optBoolean("remote_has_audio", false)) {
            throw new IOException("这首歌尚未添加音频");
        }
        if (detail.optBoolean("has_lyrics", false)) {
            throw new IOException("这首歌已有歌词，可从歌曲菜单编辑");
        }

        JSONObject importedDocument = null;
        JSONArray lyrics;
        if ("json".equals(lyricsType)) {
            if (lyricsText.startsWith("[")) {
                lyrics = new JSONArray(lyricsText);
            } else {
                importedDocument = new JSONObject(lyricsText);
                lyrics = importedDocument.optJSONArray("lyrics");
                if (lyrics == null) throw new IOException("JSON lyrics document must contain a lyrics array");
            }
            applyImportedMetadata(detail, importedDocument, "");
        } else {
            lyrics = parseLrc(lyricsText);
        }
        if (!"json".equals(lyricsType) && lyrics.length() == 0) {
            throw new IOException("LRC lyrics must include timestamped lines");
        }
        if (payload.has("title") || (targetSong.isEmpty() && importedDocument == null)) {
            detail.put("title", payload.optString("title", songName));
        }
        applyExplicitMetadata(detail, payload.optString("artist", ""), payload.optString("album", ""), payload.optJSONObject("source"));
        detail.put("lyrics", lyrics);
        detail.put("has_lyrics", true);
        detail.put("lyrics_type", "json");
        upsertLocalSong(detail);

        JSONObject result = new JSONObject();
        result.put("ok", true);
        result.put("song_name", songName);
        result.put("saved", songName + ".json");
        result.put("lines", lyrics.length());
        return result;
    }

    private synchronized JSONObject handleRenamePost(String name, JSONObject payload) throws Exception {
        String oldName = cleanSongName(name);
        String newName = cleanSongName(payload.optString("new_name", ""));
        if (oldName.isEmpty() || newName.isEmpty()) throw new IOException("新歌名不能为空");
        if (oldName.equals(newName)) {
            JSONObject detail = readLocalSong(oldName);
            detail.put("title", newName);
            upsertLocalSong(detail);
            return new JSONObject().put("ok", true).put("renamed", false).put("song_name", oldName);
        }
        JSONArray existingSongs = localSongsListJson();
        for (int index = 0; index < existingSongs.length(); index++) {
            JSONObject existing = existingSongs.optJSONObject(index);
            String existingName = existing == null ? "" : existing.optString("name", "");
            if (!oldName.equals(existingName) && newName.equalsIgnoreCase(existingName)) {
                throw new IOException("歌库里已经有同名歌曲");
            }
        }
        if (songJsonFile(newName).exists() || audioFile(newName).exists()
                || audioMimeSidecar(newName).exists() || workspaceFile(newName).exists()) {
            throw new IOException("歌库里已经有同名歌曲");
        }

        JSONObject detail = readLocalSong(oldName);
        copyLocalFile(audioFile(oldName), audioFile(newName));
        copyLocalFile(audioMimeSidecar(oldName), audioMimeSidecar(newName));
        copyLocalFile(workspaceFile(oldName), workspaceFile(newName));
        detail.put("name", newName);
        detail.put("title", newName);
        writeText(songJsonFile(newName), detail.toString());

        JSONObject workspace = readJsonObject(workspaceFile(newName));
        if (workspace.length() > 0) {
            workspace.put("song_name", newName);
            workspace.put("updated_at", nowText());
            writeJsonObject(workspaceFile(newName), workspace);
        }

        JSONArray songs = localSongsListJson();
        JSONArray next = new JSONArray();
        for (int index = 0; index < songs.length(); index++) {
            JSONObject summary = songs.optJSONObject(index);
            if (summary == null) continue;
            if (oldName.equals(summary.optString("name", ""))) {
                next.put(songSummary(detail));
            } else {
                next.put(summary);
            }
        }
        writeSongsListJson(next);
        renameJobSong(oldName, newName);

        deleteIfExists(songJsonFile(oldName));
        deleteIfExists(audioFile(oldName));
        deleteIfExists(audioMimeSidecar(oldName));
        deleteIfExists(workspaceFile(oldName));
        return new JSONObject().put("ok", true).put("renamed", true).put("old_name", oldName).put("song_name", newName);
    }

    private void copyLocalFile(File source, File target) throws IOException {
        if (!source.exists()) return;
        try (InputStream input = new FileInputStream(source)) {
            writeStream(target, input);
        }
    }

    private synchronized void renameJobSong(String oldName, String newName) throws Exception {
        JSONObject jobs = readJobsJson();
        boolean changed = false;
        Iterator<String> keys = jobs.keys();
        while (keys.hasNext()) {
            JSONObject job = jobs.optJSONObject(keys.next());
            if (job == null || !oldName.equals(job.optString("song_name", ""))) continue;
            job.put("song_name", newName);
            JSONObject payload = job.optJSONObject("payload");
            if (payload != null) payload.put("song_name", newName);
            changed = true;
        }
        if (changed) writeJobsJson(jobs);
    }

    private synchronized JSONObject handleDeletePost(String name) throws Exception {
        String songName = cleanSongName(name);
        if (songName.isEmpty()) throw new IOException("Song name is required");
        deleteIfExists(songJsonFile(songName));
        deleteIfExists(audioFile(songName));
        deleteIfExists(audioMimeSidecar(songName));
        deleteIfExists(workspaceFile(songName));

        JSONArray songs = localSongsListJson();
        JSONArray next = new JSONArray();
        for (int index = 0; index < songs.length(); index++) {
            JSONObject song = songs.optJSONObject(index);
            if (song == null || songName.equals(song.optString("name", ""))) continue;
            next.put(song);
        }
        writeSongsListJson(next);
        JSONObject result = new JSONObject();
        result.put("ok", true);
        return result;
    }

    private void openImportPicker(String kind, String songName, String artist, int requestCode, String mimeType) {
        runOnUiThread(() -> {
            pendingImportKind = kind;
            pendingImportSongName = songName == null ? "" : songName;
            pendingImportArtist = artist == null ? "" : artist.trim();
            try {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(mimeType);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(intent, requestCode);
                emitImport(kind, "selecting", "请选择文件");
            } catch (Exception error) {
                clearPendingImport();
                emitImport(kind, "failed", "打开文件选择器失败：" + error.getMessage());
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_IMPORT_AUDIO && requestCode != REQUEST_IMPORT_LYRICS) return;
        String kind = requestCode == REQUEST_IMPORT_AUDIO ? "audio" : "lyrics";
        String songName = kind.equals(pendingImportKind) ? pendingImportSongName : "";
        String artist = kind.equals(pendingImportKind) ? pendingImportArtist : "";
        clearPendingImport();
        if (resultCode != RESULT_OK || data == null || data.getData() == null) {
            emitImport(kind, "cancelled", "已取消选择");
            return;
        }
        handlePickedImportFile(kind, data.getData(), songName, artist);
    }

    private void clearPendingImport() {
        pendingImportKind = "";
        pendingImportSongName = "";
        pendingImportArtist = "";
    }

    private void handlePickedImportFile(String kind, Uri uri, String requestedSongName, String requestedArtist) {
        new Thread(() -> {
            try {
                String displayName = displayNameForUri(uri);
                String fallbackName = cleanSongName(stemName(displayName));
                String songName = cleanSongName(requestedSongName);
                if (songName.isEmpty()) songName = fallbackName;
                if (songName.isEmpty()) throw new IOException("无法从文件名识别歌曲名");

                if ("audio".equals(kind)) {
                    importAudioUri(uri, songName, displayName);
                } else {
                    importLyricsUri(uri, songName, displayName, requestedArtist);
                }
                emitImport(kind, "done", "已导入：" + songName, songName);
            } catch (Exception error) {
                emitImport(kind, "failed", "导入失败：" + error.getMessage());
            }
        }).start();
    }

    private synchronized void importAudioUri(Uri uri, String songName, String displayName) throws Exception {
        JSONObject detail = readLocalSong(songName);
        if (detail.optBoolean("has_audio", false)) throw new IOException("这首歌已有音频，不能重复导入");
        String mime = getContentResolver().getType(uri);
        String audioMime = ImportFormats.audioMime(mime, displayName);
        ImportFiles.importAudio(audioFile(songName), getContentResolver().openInputStream(uri),
            new File[]{audioMimeSidecar(songName), songJsonFile(songName), songsListFile()}, size -> {
                writeText(audioMimeSidecar(songName), audioMime);
                detail.put("has_audio", true);
                detail.put("audio_playable", true);
                detail.put("audio_error", "");
                detail.put("audio_size", size);
                detail.put("audio_mime", audioMime);
                upsertLocalSong(detail);
            });
    }

    private synchronized void importLyricsUri(Uri uri, String songName, String displayName, String requestedArtist) throws Exception {
        JSONObject detail = readLocalSong(songName);
        if (detail.optBoolean("has_lyrics", false)) throw new IOException("这首歌已有歌词，可从歌曲菜单编辑");
        String raw;
        try (InputStream input = getContentResolver().openInputStream(uri)) {
            if (input == null) throw new IOException("无法读取歌词文件");
            raw = ImportFormats.lyricsText(readAll(input));
        }
        String lowerName = displayName == null ? "" : displayName.toLowerCase(Locale.ROOT);
        String lyricsType = lowerName.endsWith(".json") ? "json" : "lrc";
        JSONObject importedDocument = null;
        JSONArray lyrics;
        if ("json".equals(lyricsType)) {
            if (raw.startsWith("[")) {
                lyrics = new JSONArray(raw);
            } else {
                importedDocument = new JSONObject(raw);
                lyrics = importedDocument.optJSONArray("lyrics");
                if (lyrics == null) throw new IOException("JSON lyrics document must contain a lyrics array");
            }
            applyImportedMetadata(detail, importedDocument, requestedArtist);
        } else {
            lyrics = parseLrc(raw);
            applyExplicitMetadata(detail, requestedArtist, "", null);
        }
        if (!"json".equals(lyricsType) && lyrics.length() == 0) {
            throw new IOException("LRC lyrics must include timestamped lines");
        }
        detail.put("lyrics", lyrics);
        detail.put("has_lyrics", true);
        detail.put("lyrics_type", "json");
        ImportFiles.update(new File[]{songJsonFile(songName), songsListFile()}, () -> upsertLocalSong(detail));
    }

    private void applyImportedMetadata(JSONObject detail, JSONObject imported, String requestedArtist) throws Exception {
        if (imported != null) {
            String importedTitle = imported.optString("title", "").trim();
            if (!importedTitle.isEmpty() && detail.optString("title", "").equals(detail.optString("name", ""))) {
                detail.put("title", importedTitle);
            }
            if (detail.optString("album", "").trim().isEmpty() && imported.has("album")) {
                detail.put("album", imported.optString("album", ""));
            }
            if (imported.optJSONObject("source") != null) detail.put("source", imported.optJSONObject("source"));
            String importedArtist = imported.optString("artist", "").trim();
            JSONArray importedArtists = imported.optJSONArray("artists");
            boolean hasArtist = !detail.optString("artist", "").trim().isEmpty()
                || (detail.optJSONArray("artists") != null && detail.optJSONArray("artists").length() > 0);
            if (!hasArtist && importedArtists != null && importedArtists.length() > 0) {
                detail.put("artists", importedArtists);
                if (importedArtist.isEmpty()) importedArtist = joinArtistNames(importedArtists);
                detail.put("artist", importedArtist);
            } else if (!hasArtist && !importedArtist.isEmpty()) {
                applyExplicitMetadata(detail, importedArtist, "", null);
            }
        }
        if (requestedArtist != null && !requestedArtist.trim().isEmpty()) {
            applyExplicitMetadata(detail, requestedArtist, "", null);
        }
    }

    private void applyExplicitMetadata(JSONObject detail, String artist, String album, JSONObject source) throws Exception {
        String cleanArtist = artist == null ? "" : artist.trim();
        if (!cleanArtist.isEmpty()) {
            JSONArray artists = new JSONArray().put(cleanArtist);
            detail.put("artists", artists);
            detail.put("artist", cleanArtist);
        }
        if (album != null && !album.trim().isEmpty()) detail.put("album", album.trim());
        if (source != null) detail.put("source", source);
    }

    private JSONObject errorJson(String message) {
        JSONObject result = new JSONObject();
        try {
            result.put("ok", false);
            result.put("error", message == null || message.trim().isEmpty() ? "APK 本地操作失败" : message);
        } catch (Exception ignored) {
        }
        return result;
    }

    private String apiPath(String value) {
        String text = value == null ? "" : value.trim();
        if (text.startsWith("http://") || text.startsWith("https://")) {
            Uri uri = Uri.parse(text);
            text = uri.getEncodedPath();
        }
        int queryIndex = text.indexOf('?');
        if (queryIndex >= 0) text = text.substring(0, queryIndex);
        return text.startsWith("/") ? text : "/" + text;
    }

    private String emptyJsonObject(String value) {
        String text = value == null ? "" : value.trim();
        return text.isEmpty() ? "{}" : text;
    }

    private String emptyJsonArray(String value) {
        String text = value == null ? "" : value.trim();
        return text.isEmpty() ? "[]" : text;
    }

    private JSONArray localSongsListJson() {
        File file = songsListFile();
        if (!file.exists()) return new JSONArray();
        try (InputStream input = new FileInputStream(file)) {
            String raw = new String(readAll(input), StandardCharsets.UTF_8);
            JSONArray songs = new JSONArray(raw);
            for (int index = 0; index < songs.length(); index++) {
                JSONObject song = songs.optJSONObject(index);
                if (song != null) refreshLocalAudioState(song);
            }
            return songs;
        } catch (Exception error) {
            return new JSONArray();
        }
    }

    private void writeSongsListJson(JSONArray songs) throws IOException {
        writeText(songsListFile(), songs.toString());
    }

    private JSONObject localSettingsJson() {
        JSONObject settings = readLocalSettings();
        JSONObject visible = new JSONObject();
        try {
            visible.put("base_url", settings.optString("base_url", ""));
            visible.put("model", settings.optString("model", "deepseek-v4-pro"));
            visible.put("has_api_key", !settings.optString("api_key", "").trim().isEmpty());
        } catch (Exception ignored) {
        }
        return visible;
    }

    private JSONObject readLocalSettings() {
        File file = settingsFile();
        if (!file.exists()) return defaultSettings();
        try (InputStream input = new FileInputStream(file)) {
            JSONObject settings = new JSONObject(new String(readAll(input), StandardCharsets.UTF_8));
            if (!settings.has("base_url")) settings.put("base_url", "");
            if (!settings.has("model") || settings.optString("model", "").trim().isEmpty()) {
                settings.put("model", "deepseek-v4-pro");
            }
            if (!settings.has("api_key")) settings.put("api_key", "");
            return settings;
        } catch (Exception error) {
            return defaultSettings();
        }
    }

    private JSONObject defaultSettings() {
        JSONObject settings = new JSONObject();
        try {
            settings.put("base_url", "");
            settings.put("model", "deepseek-v4-pro");
            settings.put("api_key", "");
        } catch (Exception ignored) {
        }
        return settings;
    }

    private void writeLocalSettings(JSONObject settings) throws IOException {
        writeText(settingsFile(), settings.toString());
    }

    private JSONObject readJsonObject(File file) {
        if (!file.exists()) return new JSONObject();
        try (InputStream input = new FileInputStream(file)) {
            return new JSONObject(new String(readAll(input), StandardCharsets.UTF_8));
        } catch (Exception error) {
            return new JSONObject();
        }
    }

    private void writeJsonObject(File file, JSONObject value) throws IOException {
        writeText(file, value.toString());
    }

    private synchronized JSONObject readJobsJson() {
        return readJsonObject(jobsFile());
    }

    private synchronized void writeJobsJson(JSONObject jobs) throws IOException {
        writeJsonObject(jobsFile(), jobs);
    }

    private synchronized void saveJob(JSONObject job) throws Exception {
        JSONObject jobs = readJobsJson();
        jobs.put(job.optString("id", ""), job);
        writeJobsJson(jobs);
    }

    private synchronized void updateJob(String jobId, String status, int progress, String message, boolean finished) throws Exception {
        JSONObject jobs = readJobsJson();
        JSONObject job = jobs.optJSONObject(jobId);
        if (job == null) return;
        job.put("status", status);
        job.put("progress", progress);
        job.put("message", message);
        job.put("updated_at", nowText());
        if (finished) job.put("finished_at", nowText());
        jobs.put(jobId, job);
        writeJobsJson(jobs);
    }

    private synchronized void appendJobStep(String jobId, String message) throws Exception {
        JSONObject jobs = readJobsJson();
        JSONObject job = jobs.optJSONObject(jobId);
        if (job == null) return;
        JSONArray steps = job.optJSONArray("steps");
        if (steps == null) steps = new JSONArray();
        steps.put(step(message));
        job.put("steps", steps);
        job.put("message", message);
        job.put("updated_at", nowText());
        jobs.put(jobId, job);
        writeJobsJson(jobs);
    }

    private synchronized boolean jobStopRequested(String jobId) {
        JSONObject job = readJobsJson().optJSONObject(jobId);
        return job != null && job.optBoolean("stop_requested", false);
    }

    private JSONArray localJobsListJson() {
        JSONObject jobs = readJobsJson();
        JSONArray items = new JSONArray();
        Iterator<String> keys = jobs.keys();
        while (keys.hasNext()) {
            JSONObject job = jobs.optJSONObject(keys.next());
            if (job != null) items.put(publicJob(job));
        }
        return items;
    }

    private JSONObject publicJob(JSONObject job) {
        JSONObject result = new JSONObject();
        Iterator<String> keys = job.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if ("payload".equals(key)) continue;
            try {
                result.put(key, job.opt(key));
            } catch (Exception ignored) {
            }
        }
        return result;
    }

    private JSONObject step(String message) throws Exception {
        JSONObject step = new JSONObject();
        step.put("time", nowText());
        step.put("message", message);
        return step;
    }

    private String nowText() {
        return String.valueOf(System.currentTimeMillis());
    }

    private void appendQuery(StringBuilder query, String key, String value) throws Exception {
        String text = value == null ? "" : value.trim();
        if (text.isEmpty()) return;
        if (query.length() > 0) query.append('&');
        query.append(urlEncode(key)).append('=').append(urlEncode(text));
    }

    private String urlEncode(String value) throws Exception {
        return URLEncoder.encode(value == null ? "" : value, "UTF-8").replace("+", "%20");
    }

    private String firstNonEmpty(String... values) {
        for (String value : values) {
            String text = value == null ? "" : value.trim();
            if (!text.isEmpty()) return text;
        }
        return "";
    }

    private String joinArtistNames(JSONArray artists) {
        if (artists == null) return "";
        StringBuilder names = new StringBuilder();
        for (int index = 0; index < artists.length(); index++) {
            JSONObject artist = artists.optJSONObject(index);
            if (artist == null) continue;
            String name = artist.optString("name", "").trim();
            if (name.isEmpty()) continue;
            if (names.length() > 0) names.append('/');
            names.append(name);
        }
        return names.toString();
    }

    private String optObjectString(JSONObject parent, String objectKey, String valueKey) {
        JSONObject object = parent == null ? null : parent.optJSONObject(objectKey);
        return object == null ? "" : object.optString(valueKey, "");
    }

    private JSONArray modelItems(String content) throws Exception {
        String text = content == null ? "" : content.trim();
        if (text.startsWith("```")) {
            text = text.replaceFirst("^```(?:json)?\\s*", "").replaceFirst("\\s*```$", "").trim();
        }
        if (text.startsWith("[")) return new JSONArray(text);
        JSONObject object = new JSONObject(text);
        JSONArray items = object.optJSONArray("items");
        if (items != null) return items;
        JSONArray result = object.optJSONArray("result");
        if (result != null) return result;
        throw new IOException("模型返回 JSON 中没有 items 数组");
    }

    private JSONObject itemForRow(JSONArray items, int rowNumber, int fallbackIndex) {
        for (int index = 0; index < items.length(); index++) {
            JSONObject item = items.optJSONObject(index);
            if (item != null && item.optInt("row_number", -1) == rowNumber) return item;
        }
        return items.optJSONObject(fallbackIndex);
    }

    private boolean unsupportedJsonMode(String message) {
        String text = message == null ? "" : message.toLowerCase();
        return text.contains("response_format") || text.contains("json_object") || text.contains("unsupported") || text.contains("invalid parameter");
    }

    private String openAiChatCompletionsUrl(String baseUrl) {
        String base = baseUrl == null ? "" : baseUrl.trim();
        if (base.isEmpty()) base = "https://api.openai.com/v1";
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        if (base.endsWith("/chat/completions")) return base;
        return base + "/chat/completions";
    }

    private JSONObject readLocalSong(String rawName) throws Exception {
        String name = cleanSongName(rawName);
        if (name.isEmpty()) throw new IOException("Song name is required");
        File file = songJsonFile(name);
        JSONObject detail;
        if (file.exists()) {
            try (InputStream input = new FileInputStream(file)) {
                String raw = new String(readAll(input), StandardCharsets.UTF_8).trim();
                if (raw.startsWith("[")) {
                    detail = new JSONObject();
                    detail.put("lyrics", new JSONArray(raw));
                } else {
                    detail = new JSONObject(raw);
                }
            }
        } else {
            detail = new JSONObject();
        }
        detail.put("name", name);
        if (!detail.has("title") || detail.optString("title", "").trim().isEmpty()) detail.put("title", name);
        if (!detail.has("artists")) {
            JSONArray artists = new JSONArray();
            String artist = detail.optString("artist", "").trim();
            if (!artist.isEmpty()) artists.put(artist);
            detail.put("artists", artists);
        }
        if (!detail.has("artist")) detail.put("artist", joinArtistNames(detail.optJSONArray("artists")));
        if (!detail.has("album")) detail.put("album", "");
        if (!detail.has("source")) detail.put("source", new JSONObject());
        if (!detail.has("schema_version")) detail.put("schema_version", 1);
        if (!detail.has("lyrics")) detail.put("lyrics", new JSONArray());
        if (!detail.has("learned")) detail.put("learned", false);
        if (!detail.has("range")) detail.put("range", "");
        if (!detail.has("saved_key")) detail.put("saved_key", 0);
        refreshLocalAudioState(detail);
        if (!detail.has("audio_error")) detail.put("audio_error", "");
        detail.put("has_lyrics", detail.optBoolean("has_lyrics", false) || detail.optJSONArray("lyrics") != null && detail.optJSONArray("lyrics").length() > 0);
        if (!detail.optBoolean("has_lyrics", false)) detail.put("lyrics_type", JSONObject.NULL);
        return detail;
    }

    private synchronized void upsertLocalSong(JSONObject detail) throws Exception {
        String name = cleanSongName(detail.optString("name", ""));
        if (name.isEmpty()) throw new IOException("Song name is required");
        detail.put("name", name);
        if (!detail.has("title") || detail.optString("title", "").trim().isEmpty()) detail.put("title", name);
        if (!detail.has("artists")) detail.put("artists", new JSONArray());
        if (!detail.has("artist")) detail.put("artist", joinArtistNames(detail.optJSONArray("artists")));
        if (!detail.has("album")) detail.put("album", "");
        if (!detail.has("source")) detail.put("source", new JSONObject());
        detail.put("schema_version", 1);
        refreshLocalAudioState(detail);
        if (!detail.has("audio_error")) detail.put("audio_error", "");
        if (!detail.has("lyrics")) detail.put("lyrics", new JSONArray());
        JSONArray lyrics = detail.optJSONArray("lyrics");
        detail.put("has_lyrics", detail.optBoolean("has_lyrics", false) || lyrics != null && lyrics.length() > 0);
        if (!detail.optBoolean("has_lyrics", false)) detail.put("lyrics_type", JSONObject.NULL);
        writeText(songJsonFile(name), detail.toString());

        JSONArray songs = localSongsListJson();
        JSONArray next = new JSONArray();
        boolean replaced = false;
        JSONObject summary = songSummary(detail);
        for (int index = 0; index < songs.length(); index++) {
            JSONObject existing = songs.optJSONObject(index);
            if (existing == null) continue;
            if (name.equals(existing.optString("name", ""))) {
                next.put(summary);
                replaced = true;
            } else {
                next.put(existing);
            }
        }
        if (!replaced) next.put(summary);
        writeSongsListJson(next);
    }

    private void refreshLocalAudioState(JSONObject song) throws Exception {
        boolean hasAudio = ImportFiles.hasAudio(audioFile(song.optString("name", "")));
        song.put("has_audio", hasAudio);
        if (!hasAudio) {
            song.put("audio_playable", false);
            song.put("audio_size", 0);
        } else if (!song.has("audio_playable")) {
            song.put("audio_playable", true);
        }
    }

    private JSONObject songSummary(JSONObject detail) throws Exception {
        JSONObject summary = new JSONObject();
        summary.put("name", detail.optString("name", ""));
        summary.put("title", detail.optString("title", detail.optString("name", "")));
        summary.put("artists", detail.optJSONArray("artists") == null ? new JSONArray() : detail.optJSONArray("artists"));
        summary.put("artist", detail.optString("artist", ""));
        summary.put("album", detail.optString("album", ""));
        summary.put("source", detail.optJSONObject("source") == null ? new JSONObject() : detail.optJSONObject("source"));
        summary.put("schema_version", detail.optInt("schema_version", 1));
        summary.put("has_audio", detail.optBoolean("has_audio", false));
        summary.put("audio_playable", detail.optBoolean("audio_playable", true));
        summary.put("audio_error", detail.optString("audio_error", ""));
        summary.put("audio_size", detail.optLong("audio_size", 0));
        summary.put("audio_mime", detail.optString("audio_mime", ""));
        summary.put("has_lyrics", detail.optBoolean("has_lyrics", false));
        summary.put("lyrics_type", detail.optBoolean("has_lyrics", false) ? detail.optString("lyrics_type", "json") : JSONObject.NULL);
        summary.put("learned", detail.optBoolean("learned", false));
        summary.put("range", detail.optString("range", ""));
        summary.put("saved_key", detail.optInt("saved_key", 0));
        summary.put("document_version", detail.optString("document_version", ""));
        summary.put("audio_version", detail.optString("audio_version", ""));
        summary.put("audio_synced_version", detail.optString("audio_synced_version", ""));
        summary.put("audio_synced_key", detail.optInt("audio_synced_key", 0));
        summary.put("remote_has_audio", detail.optBoolean("remote_has_audio", false));
        summary.put("remote_audio_playable", detail.optBoolean("remote_audio_playable", false));
        summary.put("remote_audio_error", detail.optString("remote_audio_error", ""));
        return summary;
    }

    private JSONArray parseLrc(String text) throws Exception {
        JSONArray lines = new JSONArray();
        Pattern pattern = Pattern.compile("\\[(\\d{1,2}):(\\d{2})(?:[.:](\\d{1,3}))?\\]");
        String[] rawLines = text == null ? new String[0] : text.split("\\r?\\n");
        for (String rawLine : rawLines) {
            Matcher matcher = pattern.matcher(rawLine);
            JSONArray times = new JSONArray();
            while (matcher.find()) {
                int minutes = Integer.parseInt(matcher.group(1));
                int seconds = Integer.parseInt(matcher.group(2));
                String fraction = matcher.group(3) == null ? "0" : matcher.group(3);
                double fractionSeconds = Integer.parseInt(fraction) / (fraction.length() == 3 ? 1000.0 : 100.0);
                times.put(Math.round((minutes * 60 + seconds + fractionSeconds) * 1000.0) / 1000.0);
            }
            if (times.length() == 0) continue;
            String lyric = pattern.matcher(rawLine).replaceAll("").trim();
            for (int index = 0; index < times.length(); index++) {
                JSONObject line = new JSONObject();
                line.put("time", times.getDouble(index));
                line.put("original_html", lyric);
                line.put("translation", "");
                lines.put(line);
            }
        }
        return sortLyricsByTime(lines);
    }

    private JSONArray alignLrcSources(String originalLrc, String translationLrc, String romanLrc) throws Exception {
        JSONArray originalRows = groupLrcRows(parseLrcTextRows(originalLrc));
        JSONArray translationRows = groupLrcRows(parseLrcTextRows(translationLrc));
        JSONArray romanRows = groupLrcRows(parseLrcTextRows(romanLrc));
        JSONArray lineRows = new JSONArray();
        for (int index = 0; index < originalRows.length(); index++) {
            JSONObject row = originalRows.getJSONObject(index);
            double time = row.optDouble("time", 0);
            JSONObject line = new JSONObject();
            line.put("index", index);
            line.put("time", row.opt("time"));
            line.put("original", row.optString("text", ""));
            line.put("translation", nearestText(translationRows, time));
            line.put("roman", nearestText(romanRows, time));
            lineRows.put(line);
        }
        return lineRows;
    }

    private JSONArray parseLrcTextRows(String text) throws Exception {
        JSONArray lines = new JSONArray();
        Pattern pattern = Pattern.compile("\\[(\\d{1,2}):(\\d{2})(?:[.:](\\d{1,3}))?\\]");
        String[] rawLines = text == null ? new String[0] : text.split("\\r?\\n");
        for (String rawLine : rawLines) {
            Matcher matcher = pattern.matcher(rawLine);
            JSONArray times = new JSONArray();
            while (matcher.find()) {
                int minutes = Integer.parseInt(matcher.group(1));
                int seconds = Integer.parseInt(matcher.group(2));
                String fraction = matcher.group(3) == null ? "0" : matcher.group(3);
                double fractionSeconds = Integer.parseInt(fraction) / (fraction.length() == 3 ? 1000.0 : 100.0);
                times.put(Math.round((minutes * 60 + seconds + fractionSeconds) * 1000.0) / 1000.0);
            }
            if (times.length() == 0) continue;
            String lyric = pattern.matcher(rawLine).replaceAll("").trim();
            for (int index = 0; index < times.length(); index++) {
                JSONObject line = new JSONObject();
                line.put("time", times.getDouble(index));
                line.put("text", lyric);
                lines.put(line);
            }
        }
        return sortRowsByTime(lines);
    }

    private JSONArray groupLrcRows(JSONArray rows) throws Exception {
        JSONArray grouped = new JSONArray();
        for (int index = 0; index < rows.length(); index++) {
            JSONObject row = rows.getJSONObject(index);
            double time = row.optDouble("time", 0);
            String text = row.optString("text", "").trim();
            JSONObject current = grouped.length() == 0 ? null : grouped.getJSONObject(grouped.length() - 1);
            if (current == null || current.optDouble("time", 0) != time) {
                current = new JSONObject();
                current.put("time", row.opt("time"));
                current.put("text", text);
                current.put("texts", new JSONArray());
                grouped.put(current);
            }
            if (!text.isEmpty()) {
                JSONArray texts = current.optJSONArray("texts");
                if (texts == null) texts = new JSONArray();
                texts.put(text);
                current.put("texts", texts);
                current.put("text", joinTexts(texts));
            }
        }
        return grouped;
    }

    private String nearestText(JSONArray rows, double time) {
        if (rows == null || rows.length() == 0) return "";
        String exact = "";
        double bestDistance = Double.MAX_VALUE;
        String best = "";
        for (int index = 0; index < rows.length(); index++) {
            JSONObject row = rows.optJSONObject(index);
            if (row == null) continue;
            double distance = Math.abs(row.optDouble("time", 0) - time);
            if (distance == 0) exact = exact.isEmpty() ? row.optString("text", "") : exact + " / " + row.optString("text", "");
            if (distance < bestDistance) {
                bestDistance = distance;
                best = row.optString("text", "");
            }
        }
        if (!exact.isEmpty()) return exact;
        return bestDistance <= 0.75 ? best : "";
    }

    private String joinTexts(JSONArray texts) {
        StringBuilder builder = new StringBuilder();
        for (int index = 0; index < texts.length(); index++) {
            String text = texts.optString(index, "").trim();
            if (text.isEmpty()) continue;
            if (builder.length() > 0) builder.append(" / ");
            builder.append(text);
        }
        return builder.toString();
    }

    private JSONArray sortRowsByTime(JSONArray source) throws Exception {
        JSONArray sorted = new JSONArray();
        for (int sourceIndex = 0; sourceIndex < source.length(); sourceIndex++) {
            JSONObject line = source.getJSONObject(sourceIndex);
            int insertAt = sorted.length();
            for (int sortedIndex = 0; sortedIndex < sorted.length(); sortedIndex++) {
                if (line.optDouble("time", 0) < sorted.getJSONObject(sortedIndex).optDouble("time", 0)) {
                    insertAt = sortedIndex;
                    break;
                }
            }
            JSONArray next = new JSONArray();
            for (int index = 0; index < insertAt; index++) next.put(sorted.getJSONObject(index));
            next.put(line);
            for (int index = insertAt; index < sorted.length(); index++) next.put(sorted.getJSONObject(index));
            sorted = next;
        }
        return sorted;
    }

    private JSONArray sortLyricsByTime(JSONArray source) throws Exception {
        JSONArray sorted = new JSONArray();
        for (int sourceIndex = 0; sourceIndex < source.length(); sourceIndex++) {
            JSONObject line = source.getJSONObject(sourceIndex);
            int insertAt = sorted.length();
            for (int sortedIndex = 0; sortedIndex < sorted.length(); sortedIndex++) {
                if (line.optDouble("time", 0) < sorted.getJSONObject(sortedIndex).optDouble("time", 0)) {
                    insertAt = sortedIndex;
                    break;
                }
            }
            JSONArray next = new JSONArray();
            for (int index = 0; index < insertAt; index++) next.put(sorted.getJSONObject(index));
            next.put(line);
            for (int index = insertAt; index < sorted.length(); index++) next.put(sorted.getJSONObject(index));
            sorted = next;
        }
        return sorted;
    }

    private String displayNameForUri(Uri uri) {
        String name = null;
        if (ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) {
            try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (index >= 0) name = cursor.getString(index);
                }
            } catch (Exception ignored) {
            }
        }
        if (name == null || name.trim().isEmpty()) name = uri.getLastPathSegment();
        return name == null ? "untitled" : name;
    }

    private String stemName(String filename) {
        String name = filename == null ? "" : filename.trim();
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0) name = name.substring(slash + 1);
        int dot = name.lastIndexOf('.');
        if (dot > 0) name = name.substring(0, dot);
        return name;
    }

    private String cleanSongName(String value) {
        String text = Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFKC).trim();
        text = text.replaceAll("[\\\\/*?:\"<>|\\x00-\\x1f\\x7f]", "_");
        text = text.replaceAll("\\s+", " ").replaceAll("^[ .]+|[ .]+$", "");
        if (text.length() > 180) text = text.substring(0, 180);
        for (int index = 0; index < text.length(); index++) {
            if (Character.isLetterOrDigit(text.charAt(index))) return text;
        }
        return "";
    }

    private void deleteIfExists(File file) throws IOException {
        if (file.exists() && !file.delete()) throw new IOException("删除本地文件失败：" + file.getName());
    }

    private String joinFirst(List<String> values, int limit) {
        StringBuilder builder = new StringBuilder();
        int count = Math.min(values.size(), limit);
        for (int index = 0; index < count; index++) {
            if (builder.length() > 0) builder.append("；");
            builder.append(values.get(index));
        }
        if (values.size() > limit) builder.append("；另有 ").append(values.size() - limit).append(" 首");
        return builder.toString();
    }

    private String normalizeAudioMime(String contentType, String fallback) {
        String mime = contentType == null ? "" : contentType.split(";", 2)[0].trim().toLowerCase();
        if (mime.isEmpty() || "application/octet-stream".equals(mime)) {
            mime = fallback == null ? "" : fallback.split(";", 2)[0].trim().toLowerCase();
        }
        if (mime.isEmpty() || "application/octet-stream".equals(mime)) return "audio/mpeg";
        return mime;
    }

    private void markLocalAudioPlayable(JSONObject song, HttpResult audio) throws Exception {
        String mime = normalizeAudioMime(audio.contentType, song.optString("audio_mime", ""));
        song.put("has_audio", true);
        song.put("audio_playable", true);
        song.put("audio_error", "");
        song.put("audio_size", audio.bytes.length);
        song.put("audio_mime", mime);
    }

    private WebResourceResponse audioUnavailableResponse(String name) {
        JSONObject detail = readJsonObject(songJsonFile(name));
        if (detail.optBoolean("audio_playable", true)) return null;
        return jsonResponse(415, errorJson(detail.optString("audio_error", "音频格式不支持")).toString());
    }

    private JSONObject findLocalSongSummary(JSONArray songs, String name) {
        for (int index = 0; index < songs.length(); index++) {
            JSONObject song = songs.optJSONObject(index);
            if (song != null && name.equals(song.optString("name", ""))) return song;
        }
        return null;
    }

    private boolean sameVersion(JSONObject local, JSONObject remote, String field) {
        String localValue = local == null ? "" : local.optString(field, "");
        String remoteValue = remote == null ? "" : remote.optString(field, "");
        return !remoteValue.isEmpty() && remoteValue.equals(localValue);
    }

    private void copySongMetadata(JSONObject target, JSONObject source) throws Exception {
        for (String key : new String[]{"title", "artists", "artist", "album", "source", "schema_version", "document_version", "audio_version", "saved_key", "range", "learned"}) {
            if (source.has(key)) target.put(key, source.opt(key));
        }
    }

    private void syncSong(String baseUrl, JSONObject summary, JSONObject localSummary) throws Exception {
        String name = summary.optString("name", "");
        if (name.isEmpty()) throw new IOException("远端歌曲缺少名称");
        String encodedName = URLEncoder.encode(name, "UTF-8").replace("+", "%20");
        File localFile = songJsonFile(name);
        JSONObject song;
        boolean needsDocument = !localFile.exists() || !sameVersion(localSummary, summary, "document_version");
        if (needsDocument) {
            byte[] songBytes = httpGetBytes(baseUrl + "/api/songs/" + encodedName);
            song = new JSONObject(new String(songBytes, StandardCharsets.UTF_8));
        } else {
            song = readLocalSong(name);
        }
        copySongMetadata(song, summary);

        boolean remoteHasAudio = summary.optBoolean("has_audio", false);
        // Audio is deliberately deferred.  The manifest/detail pass stays
        // small; the first playback request downloads this song only.
        boolean localHasAudio = audioFile(name).exists();
        song.put("has_audio", localHasAudio);
        song.put("audio_playable", localHasAudio ? song.optBoolean("audio_playable", true) : false);
        song.put("audio_error", localHasAudio ? song.optString("audio_error", "") : summary.optString("audio_error", ""));
        song.put("audio_synced_version", localHasAudio && localSummary != null ? localSummary.optString("audio_synced_version", "") : "");
        song.put("remote_has_audio", remoteHasAudio);
        song.put("remote_audio_playable", summary.optBoolean("audio_playable", true));
        song.put("remote_audio_error", summary.optString("audio_error", ""));
        upsertLocalSong(song);
    }

    private void emit(String channel, String status, int progress, String message) {
        try {
            JSONObject detail = new JSONObject();
            detail.put("channel", channel);
            detail.put("status", status);
            detail.put("progress", progress);
            detail.put("message", message);
            if ("cloud".equals(channel) && "done".equals(status)) detail.put("serverUrl", message);
            String script = "window.dispatchEvent(new CustomEvent('utapractice-android', { detail: " + detail + " }));";
            runOnUiThread(() -> webView.evaluateJavascript(script, null));
        } catch (Exception ignored) {
        }
    }

    private void emitAudio(String status, String songName, String message) {
        try {
            JSONObject detail = new JSONObject();
            detail.put("channel", "audio");
            detail.put("status", status);
            detail.put("progress", "done".equals(status) ? 100 : 0);
            detail.put("song_name", songName == null ? "" : songName);
            detail.put("message", message);
            String script = "window.dispatchEvent(new CustomEvent('utapractice-android', { detail: " + detail + " }));";
            runOnUiThread(() -> webView.evaluateJavascript(script, null));
        } catch (Exception ignored) {
        }
    }

    private void emitImport(String kind, String status, String message) {
        emitImport(kind, status, message, "");
    }

    private void emitImport(String kind, String status, String message, String songName) {
        try {
            JSONObject detail = new JSONObject();
            detail.put("channel", "import");
            detail.put("kind", kind);
            detail.put("status", status);
            detail.put("progress", "done".equals(status) ? 100 : 0);
            detail.put("message", message);
            detail.put("song_name", songName == null ? "" : songName);
            String script = "window.dispatchEvent(new CustomEvent('utapractice-android', { detail: " + detail + " }));";
            runOnUiThread(() -> webView.evaluateJavascript(script, null));
        } catch (Exception ignored) {
        }
    }

    private String serverUrl() {
        return cleanUrl(prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL));
    }

    private String cleanUrl(String value) {
        String text = value == null ? "" : value.trim();
        while (text.endsWith("/")) text = text.substring(0, text.length() - 1);
        return text;
    }

    private String neteaseBridgeUrl() {
        String configured = cleanUrl(prefs.getString(KEY_NETEASE_BRIDGE_URL, ""));
        if (!configured.isEmpty()) return configured;
        // 默认从同步后端地址推导：同一主机的 8503 端口
        String server = serverUrl();
        if (server.isEmpty()) return "";
        try {
            Uri uri = Uri.parse(server);
            String scheme = uri.getScheme() == null || uri.getScheme().isEmpty() ? "http" : uri.getScheme();
            String host = uri.getHost();
            if (host == null || host.isEmpty()) return "";
            return scheme + "://" + host + ":8503";
        } catch (Exception error) {
            return "";
        }
    }

    private String queryStringOf(String value) {
        String text = value == null ? "" : value.trim();
        int queryIndex = text.indexOf('?');
        return queryIndex >= 0 ? text.substring(queryIndex) : "";
    }

    private String neteaseBridgeFetch(String method, String pathAndQuery, String body) throws IOException {
        String base = neteaseBridgeUrl();
        if (base.isEmpty()) {
            throw new IOException("请先在连接设置里填写网易云桥接地址（或填写同步后端地址）");
        }
        String urlText = base + pathAndQuery;
        HttpURLConnection connection = (HttpURLConnection) new URL(urlText).openConnection();
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(130000);
        connection.setRequestProperty("User-Agent", "utapractice-android");
        connection.setRequestMethod(method);
        if (!"GET".equals(method)) {
            byte[] bytes = (body == null ? "" : body).getBytes(StandardCharsets.UTF_8);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            try (OutputStream output = connection.getOutputStream()) {
                output.write(bytes);
            }
        }
        int status = connection.getResponseCode();
        InputStream stream = status >= 200 && status < 300 ? connection.getInputStream() : connection.getErrorStream();
        String text;
        try (InputStream input = stream == null ? new ByteArrayInputStream(new byte[0]) : stream) {
            text = new String(readAll(input), StandardCharsets.UTF_8).trim();
        } finally {
            connection.disconnect();
        }
        if (status < 200 || status >= 300) {
            // 桥接错误体通常是 {"error": "..."}，原样返回让 JS 侧抛出；否则包装成错误 JSON
            if (text.startsWith("{")) return text;
            return errorJson(text.isEmpty() ? "HTTP " + status : text).toString();
        }
        return text;
    }

    private HttpResult httpGet(String urlText) throws IOException {
        return httpRequest("GET", urlText, null);
    }

    private HttpResult httpRequest(String method, String urlText, String body) throws IOException {
        return httpRequest(method, urlText, body, null);
    }

    private HttpResult httpRequest(String method, String urlText, String body, Map<String, String> extraHeaders) throws IOException {
        return httpRequest(method, urlText, body, extraHeaders, 10000, 120000);
    }

    private HttpResult httpRequest(String method, String urlText, String body, Map<String, String> extraHeaders, int connectTimeoutMs, int readTimeoutMs) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(urlText).openConnection();
        connection.setConnectTimeout(connectTimeoutMs);
        connection.setReadTimeout(readTimeoutMs);
        connection.setRequestProperty("User-Agent", "utapractice-android");
        if (extraHeaders != null) {
            for (Map.Entry<String, String> entry : extraHeaders.entrySet()) {
                connection.setRequestProperty(entry.getKey(), entry.getValue());
            }
        }
        connection.setRequestMethod(method);
        if (!"GET".equals(method)) {
            byte[] bytes = (body == null ? "" : body).getBytes(StandardCharsets.UTF_8);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Content-Length", String.valueOf(bytes.length));
            try (OutputStream output = connection.getOutputStream()) {
                output.write(bytes);
            }
        }
        int status = connection.getResponseCode();
        String contentType = connection.getContentType();
        InputStream stream = status >= 200 && status < 300 ? connection.getInputStream() : connection.getErrorStream();
        try (InputStream input = stream == null ? new ByteArrayInputStream(new byte[0]) : stream) {
            byte[] bytes = readAll(input);
            if (status < 200 || status >= 300) {
                String text = new String(bytes, StandardCharsets.UTF_8).trim();
                throw new IOException(text.isEmpty() ? "HTTP " + status : text);
            }
            return new HttpResult(bytes, contentType);
        } finally {
            connection.disconnect();
        }
    }

    private byte[] httpGetBytes(String urlText) throws IOException {
        return httpGet(urlText).bytes;
    }

    private byte[] httpGetSearchBytes(String urlText) throws IOException {
        return httpGetSearchBytes(urlText, null);
    }

    private byte[] httpGetSearchBytes(String urlText, Map<String, String> headers) throws IOException {
        return httpRequest("GET", urlText, null, headers, SEARCH_TIMEOUT_MS, SEARCH_TIMEOUT_MS).bytes;
    }

    private Map<String, String> qqHeaders() {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Referer", "https://y.qq.com/");
        return headers;
    }

    private Map<String, String> neteaseHeaders() {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Referer", "https://music.163.com/");
        return headers;
    }

    private byte[] readAll(InputStream input) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int count;
        while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
        return output.toByteArray();
    }

    private WebResourceResponse assetResponse(String mimeType, String assetPath) {
        try {
            return new WebResourceResponse(mimeType, "UTF-8", getAssets().open(assetPath));
        } catch (IOException error) {
            return jsonResponse(404, "{\"error\":\"asset not found\"}");
        }
    }

    private WebResourceResponse bytesResponse(String mimeType, byte[] bytes) {
        return new WebResourceResponse(mimeType, "UTF-8", new ByteArrayInputStream(bytes));
    }

    private WebResourceResponse fileResponse(String mimeType, File file) throws IOException {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Content-Type", mimeType);
        headers.put("Content-Length", String.valueOf(file.length()));
        return new WebResourceResponse(mimeType, null, 200, "OK", headers, new FileInputStream(file));
    }

    private WebResourceResponse audioFileResponse(String mimeType, File file, WebResourceRequest request) throws IOException {
        long fileLength = file.length();
        String rangeHeader = request.getRequestHeaders() == null ? null : request.getRequestHeaders().get("Range");
        if (rangeHeader == null) rangeHeader = requestHeader(request, "Range");

        if (rangeHeader == null || rangeHeader.trim().isEmpty()) {
            Map<String, String> headers = audioHeaders(mimeType, fileLength);
            return new WebResourceResponse(mimeType, null, 200, "OK", headers, new FileInputStream(file));
        }

        RangeSpec range = parseRangeHeader(rangeHeader, fileLength);
        if (range == null) {
            Map<String, String> headers = audioHeaders(mimeType, 0);
            headers.put("Content-Range", "bytes */" + fileLength);
            return new WebResourceResponse(mimeType, null, 416, "Range Not Satisfiable", headers, new ByteArrayInputStream(new byte[0]));
        }

        Map<String, String> headers = audioHeaders(mimeType, range.length());
        headers.put("Content-Range", "bytes " + range.start + "-" + range.end + "/" + fileLength);
        return new WebResourceResponse(
            mimeType,
            null,
            206,
            "Partial Content",
            headers,
            new BoundedInputStream(openFileAt(file, range.start), range.length())
        );
    }

    private Map<String, String> audioHeaders(String mimeType, long contentLength) {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Accept-Ranges", "bytes");
        headers.put("Content-Type", mimeType);
        headers.put("Content-Length", String.valueOf(contentLength));
        return headers;
    }

    private String requestHeader(WebResourceRequest request, String name) {
        Map<String, String> headers = request.getRequestHeaders();
        if (headers == null) return null;
        String value = headers.get(name);
        if (value != null) return value;
        for (Map.Entry<String, String> entry : headers.entrySet()) {
            if (name.equalsIgnoreCase(entry.getKey())) return entry.getValue();
        }
        return null;
    }

    private RangeSpec parseRangeHeader(String header, long fileLength) {
        if (header == null || fileLength <= 0) return null;
        String value = header.trim();
        if (!value.startsWith("bytes=") || value.contains(",")) return null;

        String range = value.substring("bytes=".length()).trim();
        int dash = range.indexOf('-');
        if (dash < 0) return null;

        String startText = range.substring(0, dash).trim();
        String endText = range.substring(dash + 1).trim();
        try {
            long start;
            long end;
            if (startText.isEmpty()) {
                long suffixLength = Long.parseLong(endText);
                if (suffixLength <= 0) return null;
                start = Math.max(fileLength - suffixLength, 0);
                end = fileLength - 1;
            } else {
                start = Long.parseLong(startText);
                end = endText.isEmpty() ? fileLength - 1 : Long.parseLong(endText);
            }
            if (start < 0 || start >= fileLength || end < start) return null;
            return new RangeSpec(start, Math.min(end, fileLength - 1));
        } catch (NumberFormatException error) {
            return null;
        }
    }

    private FileInputStream openFileAt(File file, long offset) throws IOException {
        FileInputStream input = new FileInputStream(file);
        try {
            skipFully(input, offset);
            return input;
        } catch (IOException error) {
            input.close();
            throw error;
        }
    }

    private void skipFully(InputStream input, long offset) throws IOException {
        long remaining = offset;
        while (remaining > 0) {
            long skipped = input.skip(remaining);
            if (skipped <= 0) {
                if (input.read() == -1) throw new IOException("Unable to seek cached audio");
                skipped = 1;
            }
            remaining -= skipped;
        }
    }

    private WebResourceResponse jsonResponse(int status, String json) {
        WebResourceResponse response = bytesResponse("application/json", json.getBytes(StandardCharsets.UTF_8));
        response.setStatusCodeAndReasonPhrase(status, status == 200 ? "OK" : "Error");
        return response;
    }

    private String mimeForPath(String path) {
        if (path == null) return "application/octet-stream";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".json") || path.startsWith("/api/")) return "application/json";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        return "application/octet-stream";
    }

    private File cacheDir(String name) {
        File dir = new File(getFilesDir(), name);
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private File songsListFile() {
        return new File(cacheDir("cache"), "songs.json");
    }

    private File settingsFile() {
        return new File(cacheDir("config"), "settings.local.json");
    }

    private File jobsFile() {
        return new File(cacheDir("jobs"), "lyrics_jobs.json");
    }

    private File songJsonFile(String name) {
        return new File(cacheDir("songs"), safeName(name) + ".json");
    }

    private File workspaceFile(String name) {
        return new File(cacheDir("workspaces"), safeName(cleanSongName(name)) + ".lyrics_source.json");
    }

    private File audioFile(String name) {
        return new File(cacheDir("audio"), safeName(name) + ".bin");
    }

    private File audioMimeSidecar(String name) {
        return new File(cacheDir("audio"), safeName(name) + ".mime");
    }

    private String audioMimeFile(String name) {
        File sidecar = audioMimeSidecar(name);
        if (!sidecar.exists()) return "audio/mpeg";
        try (InputStream input = new FileInputStream(sidecar)) {
            return new String(readAll(input), StandardCharsets.UTF_8).trim();
        } catch (IOException error) {
            return "audio/mpeg";
        }
    }

    private String safeName(String value) {
        return Base64.encodeToString(value.getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP);
    }

    private synchronized void writeFile(File file, byte[] bytes) throws IOException {
        File parent = file.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        File temporary = temporarySibling(file);
        try {
            try (FileOutputStream output = new FileOutputStream(temporary)) {
                output.write(bytes);
                output.flush();
                output.getFD().sync();
            }
            replaceFile(temporary, file);
        } finally {
            if (temporary.exists()) temporary.delete();
        }
    }

    private synchronized void writeStream(File file, InputStream input) throws IOException {
        File parent = file.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        File temporary = temporarySibling(file);
        try {
            try (FileOutputStream output = new FileOutputStream(temporary)) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                output.flush();
                output.getFD().sync();
            }
            replaceFile(temporary, file);
        } finally {
            if (temporary.exists()) temporary.delete();
        }
    }

    private File temporarySibling(File file) {
        return new File(file.getParentFile(), "." + file.getName() + "." + UUID.randomUUID() + ".tmp");
    }

    private void replaceFile(File temporary, File target) throws IOException {
        File backup = new File(target.getParentFile(), "." + target.getName() + "." + UUID.randomUUID() + ".bak");
        boolean hadTarget = target.exists();
        try {
            if (hadTarget && !target.renameTo(backup)) throw new IOException("无法暂存旧文件：" + target.getName());
            if (!temporary.renameTo(target)) {
                if (hadTarget) backup.renameTo(target);
                throw new IOException("无法写入本地文件：" + target.getName());
            }
            if (hadTarget && backup.exists() && !backup.delete()) backup.deleteOnExit();
        } finally {
            if (temporary.exists()) temporary.delete();
        }
    }

    private void writeText(File file, String value) throws IOException {
        writeFile(file, value.getBytes(StandardCharsets.UTF_8));
    }

    @Override
    public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript("Boolean(window.UtaShell && window.UtaShell.handleBack())", handled -> {
                if ("true".equals(handled)) return;
                finish();
            });
            return;
        }
        super.onBackPressed();
    }

    private class LocalAudioHttpServer extends Thread {
        private final ServerSocket serverSocket;
        private volatile boolean running = true;

        LocalAudioHttpServer() throws IOException {
            serverSocket = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
            setName("utapractice-local-audio");
            setDaemon(true);
        }

        int port() {
            return serverSocket.getLocalPort();
        }

        void shutdown() {
            running = false;
            try {
                serverSocket.close();
            } catch (IOException ignored) {
            }
        }

        @Override
        public void run() {
            while (running) {
                try {
                    Socket socket = serverSocket.accept();
                    Thread worker = new Thread(() -> handle(socket), "utapractice-local-audio-client");
                    worker.setDaemon(true);
                    worker.start();
                } catch (IOException error) {
                    if (running) running = false;
                }
            }
        }

        private void handle(Socket socket) {
            try (Socket client = socket) {
                client.setSoTimeout(10000);
                BufferedReader reader = new BufferedReader(new InputStreamReader(client.getInputStream(), StandardCharsets.US_ASCII));
                String requestLine = reader.readLine();
                if (requestLine == null || requestLine.trim().isEmpty()) return;

                String[] parts = requestLine.split(" ");
                if (parts.length < 2) {
                    sendError(client.getOutputStream(), 400, "Bad Request");
                    return;
                }

                String method = parts[0].trim().toUpperCase();
                String target = parts[1].trim();
                Map<String, String> headers = readHttpHeaders(reader);
                if (!"GET".equals(method) && !"HEAD".equals(method)) {
                    sendError(client.getOutputStream(), 405, "Method Not Allowed");
                    return;
                }

                int queryIndex = target.indexOf('?');
                String path = queryIndex >= 0 ? target.substring(0, queryIndex) : target;
                String prefix = "/audio/";
                if (!path.startsWith(prefix)) {
                    sendError(client.getOutputStream(), 404, "Not Found");
                    return;
                }

                String name = URLDecoder.decode(path.substring(prefix.length()), "UTF-8");
                sendAudio(client.getOutputStream(), name, "HEAD".equals(method), headers.get("range"));
            } catch (IOException ignored) {
            }
        }

        private Map<String, String> readHttpHeaders(BufferedReader reader) throws IOException {
            Map<String, String> headers = new LinkedHashMap<>();
            String line;
            while ((line = reader.readLine()) != null && !line.isEmpty()) {
                int colon = line.indexOf(':');
                if (colon <= 0) continue;
                headers.put(line.substring(0, colon).trim().toLowerCase(), line.substring(colon + 1).trim());
            }
            return headers;
        }

        private void sendAudio(OutputStream output, String name, boolean headOnly, String rangeHeader) throws IOException {
            File audio = audioFile(name);
            if (!audio.exists() || audio.length() <= 0) {
                sendError(output, 404, "Not Found");
                return;
            }

            String mimeType = audioMimeFile(name);
            long fileLength = audio.length();
            if (rangeHeader == null || rangeHeader.trim().isEmpty()) {
                Map<String, String> headers = audioHeaders(mimeType, fileLength);
                writeHttpHeaders(output, 200, "OK", headers);
                if (!headOnly) {
                    try (InputStream input = new FileInputStream(audio)) {
                        copy(input, output);
                    }
                }
                return;
            }

            RangeSpec range = parseRangeHeader(rangeHeader, fileLength);
            if (range == null) {
                Map<String, String> headers = audioHeaders(mimeType, 0);
                headers.put("Content-Range", "bytes */" + fileLength);
                writeHttpHeaders(output, 416, "Range Not Satisfiable", headers);
                return;
            }

            Map<String, String> headers = audioHeaders(mimeType, range.length());
            headers.put("Content-Range", "bytes " + range.start + "-" + range.end + "/" + fileLength);
            writeHttpHeaders(output, 206, "Partial Content", headers);
            if (!headOnly) {
                try (InputStream input = new BoundedInputStream(openFileAt(audio, range.start), range.length())) {
                    copy(input, output);
                }
            }
        }

        private void sendError(OutputStream output, int status, String reason) throws IOException {
            byte[] body = reason.getBytes(StandardCharsets.UTF_8);
            Map<String, String> headers = new LinkedHashMap<>();
            headers.put("Content-Type", "text/plain; charset=utf-8");
            headers.put("Content-Length", String.valueOf(body.length));
            writeHttpHeaders(output, status, reason, headers);
            output.write(body);
        }

        private void writeHttpHeaders(OutputStream output, int status, String reason, Map<String, String> headers) throws IOException {
            StringBuilder builder = new StringBuilder();
            builder.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n");
            headers.put("Connection", "close");
            headers.put("Cache-Control", "no-cache");
            for (Map.Entry<String, String> entry : headers.entrySet()) {
                builder.append(entry.getKey()).append(": ").append(entry.getValue()).append("\r\n");
            }
            builder.append("\r\n");
            output.write(builder.toString().getBytes(StandardCharsets.ISO_8859_1));
        }

        private void copy(InputStream input, OutputStream output) throws IOException {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
        }
    }

    private static class HttpResult {
        final byte[] bytes;
        final String contentType;

        HttpResult(byte[] bytes, String contentType) {
            this.bytes = bytes;
            this.contentType = contentType;
        }
    }

    private static class RangeSpec {
        final long start;
        final long end;

        RangeSpec(long start, long end) {
            this.start = start;
            this.end = end;
        }

        long length() {
            return end - start + 1;
        }
    }

    private static class BoundedInputStream extends InputStream {
        private final InputStream input;
        private long remaining;

        BoundedInputStream(InputStream input, long length) {
            this.input = input;
            this.remaining = length;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) return -1;
            int value = input.read();
            if (value != -1) remaining -= 1;
            return value;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            if (remaining <= 0) return -1;
            int count = input.read(buffer, offset, (int) Math.min(length, remaining));
            if (count != -1) remaining -= count;
            return count;
        }

        @Override
        public void close() throws IOException {
            input.close();
        }
    }
}
