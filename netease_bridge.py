#!/usr/bin/env python3
import json
import mimetypes
import os
import re
import tempfile
import threading
import time
import unicodedata
import uuid
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import Request, urlopen

from song_document import normalize_document

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("NETEASE_DATA_DIR", str(BASE_DIR))).expanduser().resolve()
NCM_API_BASE = os.environ.get("NCM_API_BASE", "http://ncm-api:3000").rstrip("/")
SONG_DIR = Path(os.environ.get("SONG_DIR", str(DATA_DIR / "songs"))).expanduser().resolve()
STATE_PATH = Path(os.environ.get("STATE_PATH", str(DATA_DIR / "netease_session.json"))).expanduser().resolve()
PORT = int(os.environ.get("PORT", "8503"))
CORS_ALLOW_ORIGIN = os.environ.get("CORS_ALLOW_ORIGIN", "*")
HTTP_TIMEOUT = float(os.environ.get("HTTP_TIMEOUT", "20"))
DOWNLOAD_TIMEOUT = float(os.environ.get("DOWNLOAD_TIMEOUT", "120"))
MAX_DOWNLOAD_BYTES = int(os.environ.get("MAX_DOWNLOAD_BYTES", str(500 * 1024 * 1024)))
AUDIO_EXTENSIONS = {".mp3", ".flac", ".m4a", ".wav"}
PLAYLIST_JOBS_PATH = STATE_PATH.parent / "playlist_jobs.json"
MAX_PLAYLIST_TRACKS = 2000
ALLOWED_LEVELS = {"standard", "higher", "exhigh", "lossless", "hires"}
playlist_jobs_lock = threading.Lock()

SONG_DIR.mkdir(parents=True, exist_ok=True)
STATE_PATH.parent.mkdir(parents=True, exist_ok=True)


def json_load(path, default):
    try:
        with path.open("r", encoding="utf-8") as f:
            value = json.load(f)
        return value if isinstance(value, dict) else default
    except (FileNotFoundError, json.JSONDecodeError, OSError):
        return default


def json_save(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    temporary = Path(temporary_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(value, handle, ensure_ascii=False, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def load_cookie():
    return str(json_load(STATE_PATH, {}).get("cookie") or "").strip()


def save_cookie(cookie):
    state = json_load(STATE_PATH, {})
    state["cookie"] = cookie
    state["updated_at"] = int(time.time())
    json_save(STATE_PATH, state)


def clear_cookie():
    try:
        STATE_PATH.unlink()
    except FileNotFoundError:
        pass


def safe_name(value):
    text = unicodedata.normalize("NFKC", str(value or "")).strip()
    text = re.sub(r'[\\/*?:"<>|\x00-\x1f\x7f]', "_", text)
    text = re.sub(r"\s+", " ", text).strip(" .")[:180]
    if not any(character.isalnum() for character in text):
        raise ValueError("歌曲名无效")
    return text


def ncm_request(path, params=None, method="GET"):
    params = dict(params or {})
    params.setdefault("timestamp", str(int(time.time() * 1000)))
    cookie = load_cookie()
    if cookie:
        params.setdefault("cookie", cookie)

    url = f"{NCM_API_BASE}{path}"
    data = None
    if method == "GET":
        url = f"{url}?{urlencode(params, doseq=True)}"
    else:
        data = urlencode(params, doseq=True).encode("utf-8")

    req = Request(
        url,
        data=data,
        headers={
            "User-Agent": "UtaPractice/1.0",
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method=method,
    )
    with urlopen(req, timeout=HTTP_TIMEOUT) as response:
        set_cookie_headers = response.headers.get_all("Set-Cookie") or []
        raw = response.read()
    payload = json.loads(raw.decode("utf-8"))
    if not isinstance(payload, dict):
        raise RuntimeError("网易云接口返回格式异常")
    if set_cookie_headers:
        jar = SimpleCookie()
        for header_value in set_cookie_headers:
            try:
                jar.load(header_value)
            except Exception:
                continue
        cookie_header = "; ".join(f"{morsel.key}={morsel.value}" for morsel in jar.values())
        if cookie_header:
            payload["_set_cookie"] = cookie_header
    return payload


def nested_url_info(payload):
    queue = [payload]
    seen = set()
    while queue:
        value = queue.pop(0)
        if id(value) in seen:
            continue
        seen.add(id(value))
        if isinstance(value, dict):
            if value.get("url"):
                return value
            queue.extend(value.values())
        elif isinstance(value, list):
            queue.extend(value)
    return None


def normalize_search_song(song):
    artists = song.get("ar") or song.get("artists") or []
    album = song.get("al") or song.get("album") or {}
    artist_names = [str(a.get("name") or "") for a in artists if isinstance(a, dict) and a.get("name")]
    return {
        "id": song.get("id"),
        "name": song.get("name") or "",
        "title": song.get("name") or "",
        "artists": artist_names,
        "artist": " / ".join(artist_names),
        "album": album.get("name") if isinstance(album, dict) else "",
        "duration": song.get("dt") or song.get("duration") or 0,
        "fee": song.get("fee"),
    }


def playlist_id_from_input(value):
    value = str(value or "").strip()
    if value.isdigit():
        playlist_id = value
    else:
        parsed = urlparse(value)
        if parsed.scheme not in {"http", "https"} or (parsed.hostname or "").lower() not in {
            "music.163.com", "y.music.163.com", "m.music.163.com"
        }:
            raise ValueError("请输入网易云歌单链接或数字 ID")
        route = parsed.fragment.lstrip("/") if parsed.fragment.startswith("/") else parsed.path.lstrip("/")
        route_path, _, route_query = route.partition("?")
        if route_path not in {"playlist", "m/playlist"} and not re.fullmatch(r"playlist/\d+", route_path):
            raise ValueError("请输入网易云歌单链接或数字 ID")
        ids = parse_qs(route_query or parsed.query).get("id", [])
        playlist_id = ids[0] if ids else route_path.removeprefix("playlist/")
    if not playlist_id.isdigit() or len(playlist_id) > 20:
        raise ValueError("歌单 ID 无效")
    return playlist_id


def resolve_playlist(value):
    playlist_id = playlist_id_from_input(value)
    payload = ncm_request("/playlist/detail", {"id": playlist_id})
    playlist = payload.get("playlist")
    if not isinstance(playlist, dict):
        raise RuntimeError(payload.get("message") or payload.get("msg") or "歌单不存在或无权访问")
    track_ids = playlist.get("trackIds") or []
    tracks = playlist.get("tracks") or []
    if not isinstance(track_ids, list) or not isinstance(tracks, list):
        raise RuntimeError("歌单曲目格式异常")
    ids = [str(row.get("id")) for row in (track_ids or tracks) if isinstance(row, dict) and str(row.get("id") or "").isdigit()]
    ids = list(dict.fromkeys(ids))
    if not ids:
        raise ValueError("歌单没有可导入歌曲")
    if len(ids) > MAX_PLAYLIST_TRACKS:
        raise ValueError(f"歌单超过 {MAX_PLAYLIST_TRACKS} 首，请拆分后导入")
    details = {str(song.get("id")): song for song in tracks if isinstance(song, dict)}
    missing = [song_id for song_id in ids if song_id not in details]
    for offset in range(0, len(missing), 100):
        try:
            result = ncm_request("/song/detail", {"ids": ",".join(missing[offset:offset + 100])})
        except Exception:
            continue
        for song in result.get("songs") or []:
            if isinstance(song, dict):
                details[str(song.get("id"))] = song
    songs = []
    unavailable = 0
    for song_id in ids:
        song = details.get(song_id)
        normalized = normalize_search_song(song) if song else None
        if not normalized or not normalized["name"]:
            unavailable += 1
            normalized = {"id": song_id, "name": f"歌曲 ID {song_id}", "artist": "", "album": "", "unavailable": True}
        songs.append(normalized)
    return {"id": playlist_id, "name": str(playlist.get("name") or "未命名歌单"), "songs": songs,
            "total": len(songs), "unavailable": unavailable}


def lyrics_data(song_id):
    """返回 (原文, 翻译, 罗马音) 三份歌词 LRC；拿不到的字段为空字符串。

    网易云 /lyric 接口同时返回 lrc / tlyric / romalrc 三份歌词，
    原逻辑只取 lrc 原文，翻译和罗马音被丢弃——这里一并取回。
    """
    for path in ("/lyric/new", "/lyric"):
        try:
            payload = ncm_request(
                path,
                {"id": str(song_id), "lv": "1", "kv": "1", "tv": "-1", "rv": "1"},
            )
        except Exception:
            continue

        def lyric_text(key):
            value = payload.get(key)
            if isinstance(value, dict):
                return str(value.get("lyric") or "").strip()
            return ""

        original = lyric_text("lrc")
        if original:
            return original, lyric_text("tlyric"), lyric_text("romalrc")
    return "", "", ""


_LRC_TAG_RE = re.compile(r"\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]")


def _parse_lrc_rows(text):
    rows = []
    for raw_line in str(text or "").splitlines():
        tags = list(_LRC_TAG_RE.finditer(raw_line))
        if not tags:
            continue
        lyric = _LRC_TAG_RE.sub("", raw_line).strip()
        for tag in tags:
            fraction = tag.group(3) or "0"
            seconds = int(tag.group(2)) + int(fraction) / (1000 if len(fraction) == 3 else 100)
            rows.append((round(int(tag.group(1)) * 60 + seconds, 3), lyric))
    return sorted(rows, key=lambda row: row[0])


def _group_lrc_rows(rows):
    grouped = []
    for timestamp, text in rows:
        if not grouped or grouped[-1]["time"] != timestamp:
            grouped.append({"time": timestamp, "text": ""})
        if text:
            grouped[-1]["text"] = " / ".join(filter(None, [grouped[-1]["text"], text]))
    return grouped


def merge_lyrics_single_file(original_lrc, translation_lrc, roman_lrc):
    """将网易云三份 LRC 合成歌库唯一的正式 JSON 文件。"""
    original_rows = _group_lrc_rows(_parse_lrc_rows(original_lrc))
    if not original_rows:
        return None
    translation_rows = _group_lrc_rows(_parse_lrc_rows(translation_lrc))
    roman_rows = _group_lrc_rows(_parse_lrc_rows(roman_lrc))

    def nearest(rows, timestamp):
        if not rows:
            return ""
        best = min(rows, key=lambda row: abs(row["time"] - timestamp))
        return best["text"] if abs(best["time"] - timestamp) <= 0.75 else ""

    return [
        {
            "time": row["time"],
            "original_html": row["text"],
            "translation": nearest(translation_rows, row["time"]),
            "roman": nearest(roman_rows, row["time"]),
        }
        for row in original_rows
    ]


def existing_audio_for_stem(stem):
    for path in SONG_DIR.iterdir():
        if path.is_file() and path.stem == stem and path.suffix.lower() in AUDIO_EXTENSIONS:
            return path
    return None


def extension_for(info, response):
    kind = str((info or {}).get("type") or "").lower().strip(".")
    if kind in {"mp3", "flac", "m4a", "wav"}:
        return "." + kind

    content_type = (response.headers.get_content_type() or "").lower()
    guessed = mimetypes.guess_extension(content_type)
    if guessed in AUDIO_EXTENSIONS:
        return guessed

    suffix = Path(urlparse(response.geturl()).path).suffix.lower()
    if suffix in AUDIO_EXTENSIONS:
        return suffix
    return ".mp3"


def _remote_audio_size(remote_url):
    """HEAD 请求远端音频，返回 Content-Length；拿不到则返回 0。"""
    try:
        req = Request(
            remote_url,
            method="HEAD",
            headers={
                "User-Agent": "Mozilla/5.0 UtaPractice",
                "Referer": "https://music.163.com/",
            },
        )
        with urlopen(req, timeout=DOWNLOAD_TIMEOUT) as response:
            try:
                return int(response.headers.get("Content-Length") or 0)
            except (TypeError, ValueError):
                return 0
    except Exception:
        return 0


def download_song(song_id, name, artist, level, album="", storage_name=None):
    stem = safe_name(storage_name or name)
    existing = existing_audio_for_stem(stem)

    url_payload = None
    errors = []
    for path in ("/song/download/url/v1", "/song/url/v1"):
        try:
            payload = ncm_request(path, {"id": str(song_id), "level": level})
            info = nested_url_info(payload)
            if info and info.get("url"):
                url_payload = info
                break
            errors.append(str(payload.get("message") or payload.get("msg") or f"{path} 没有返回可用链接"))
        except Exception as exc:
            errors.append(str(exc))

    if not url_payload and not existing:
        raise RuntimeError("无法取得歌曲下载地址：" + "；".join(errors[-2:]))

    remote_url = str((url_payload or {}).get("url") or "")
    if remote_url:
        parsed = urlparse(remote_url)
        if parsed.scheme not in {"http", "https"}:
            raise RuntimeError("网易云返回了不支持的下载地址")

    # 已有音频时对比文件信息，决定覆盖还是跳过——绝不因已存在而卡住歌词/AI 流程。
    skipped = False
    overwritten = False
    if existing and remote_url:
        remote_size = _remote_audio_size(remote_url)
        local_size = existing.stat().st_size if existing.exists() else 0
        if local_size <= 0:
            overwritten = True  # 本地文件损坏/为空 → 覆盖
        elif remote_size and abs(remote_size - local_size) < 1024 * 1024:
            skipped = True  # 远端与本地大小基本一致 → 同一首，跳过
        elif remote_size and remote_size > local_size + 1024 * 1024:
            overwritten = True  # 远端明显更大 → 更高音质，覆盖
        else:
            skipped = True  # 远端更小或未知 → 保留本地更大的文件

    if existing and not remote_url:
        skipped = True

    temp_path = None
    final_path = None
    total = 0
    try:
        if not skipped:
            req = Request(
                remote_url,
                headers={
                    "User-Agent": "Mozilla/5.0 UtaPractice",
                    "Referer": "https://music.163.com/",
                },
            )
            with urlopen(req, timeout=DOWNLOAD_TIMEOUT) as response:
                ext = extension_for(url_payload, response)
                final_path = SONG_DIR / f"{stem}{ext}"
                fd, temp_name = tempfile.mkstemp(prefix=f".{stem}.", suffix=".download", dir=SONG_DIR)
                temp_path = Path(temp_name)
                with os.fdopen(fd, "wb") as out:
                    while True:
                        chunk = response.read(1024 * 1024)
                        if not chunk:
                            break
                        total += len(chunk)
                        if total > MAX_DOWNLOAD_BYTES:
                            raise RuntimeError("音频超过下载大小限制")
                        out.write(chunk)
                os.replace(temp_path, final_path)
                temp_path = None
                for candidate in SONG_DIR.iterdir():
                    if candidate != final_path and candidate.is_file() and candidate.stem == stem and candidate.suffix.lower() in AUDIO_EXTENSIONS:
                        candidate.unlink()
            overwritten = bool(existing)
        else:
            final_path = existing
            total = existing.stat().st_size if existing and existing.exists() else 0

        lyrics_saved = False
        lyrics_translation_saved = False
        lyrics_roman_saved = False
        lyrics_existing = any((SONG_DIR / f"{stem}{suffix}").exists() for suffix in (".json", ".lrc"))
        original_lrc = ""
        translation_lrc = ""
        roman_lrc = ""
        original_lrc, translation_lrc, roman_lrc = lyrics_data(song_id)
        document_path = SONG_DIR / f"{stem}.json"
        if original_lrc.strip():
            merged = merge_lyrics_single_file(original_lrc, translation_lrc, roman_lrc)
            if merged:
                document = normalize_document(
                    merged,
                    title=name,
                    artist=artist,
                    album=album,
                    source={"provider": "netease", "song_id": str(song_id)},
                )
                document["lyrics"] = merged
                json_save(document_path, document)
                lyrics_saved = True
                # Clean up files produced by the previously shipped
                # companion-file implementation after the canonical JSON
                # has been written successfully.
                for suffix in (".lrc", ".zh.lrc", ".roma.lrc"):
                    legacy = SONG_DIR / f"{stem}{suffix}"
                    if legacy.exists():
                        legacy.unlink()
            lyrics_translation_saved = bool(translation_lrc.strip())
            lyrics_roman_saved = bool(roman_lrc.strip())
        elif document_path.exists():
            # Even when the provider temporarily has no lyrics response, a
            # successful download must still update the song metadata.
            existing = json_load(document_path, {})
            document = normalize_document(
                existing,
                title=name,
                artist=artist,
                album=album,
                source={"provider": "netease", "song_id": str(song_id)},
            )
            json_save(document_path, document)

        return {
            "ok": True,
            "song_name": stem,
            "title": name,
            "artists": normalize_document({}, title=name, artist=artist)["artists"],
            "artist": artist,
            "album": album,
            "filename": final_path.name if final_path else "",
            "bytes": total,
            "lyrics_saved": lyrics_saved,
            "lyrics_translation_saved": lyrics_translation_saved,
            "lyrics_roman_saved": lyrics_roman_saved,
            "lyrics_existing": lyrics_existing,
            "original_lrc": original_lrc,
            "translation_lrc": translation_lrc,
            "roman_lrc": roman_lrc,
            "level": level,
            "skipped": skipped,
            "overwritten": overwritten,
        }
    except Exception:
        if temp_path and temp_path.exists():
            temp_path.unlink(missing_ok=True)
        if final_path and final_path.exists() and final_path.stat().st_size == 0:
            final_path.unlink(missing_ok=True)
        raise


def storage_name_for_playlist_song(song):
    """Keep an existing source ID together and never overwrite a different same-titled song."""
    song_id = str(song["id"])
    for path in SONG_DIR.glob("*.json"):
        source = json_load(path, {}).get("source") or {}
        if isinstance(source, dict) and source.get("provider") == "netease" and str(source.get("song_id")) == song_id:
            return path.stem
    stem = safe_name(song["name"])
    if (SONG_DIR / f"{stem}.json").exists() or existing_audio_for_stem(stem):
        suffix = f" ({song_id})"
        stem = safe_name(stem[:180 - len(suffix)].rstrip() + suffix)
    return stem


def load_playlist_jobs():
    jobs = json_load(PLAYLIST_JOBS_PATH, {})
    changed = False
    for job in jobs.values():
        if job.get("status") in {"queued", "running"}:
            job.update(status="interrupted", current="", message="服务重启，导入中断；可重新导入以跳过已有音频")
            changed = True
    if changed:
        json_save(PLAYLIST_JOBS_PATH, jobs)
    return jobs


playlist_jobs = load_playlist_jobs()


def playlist_job_snapshot(job_id):
    with playlist_jobs_lock:
        job = playlist_jobs.get(job_id)
        return json.loads(json.dumps(job, ensure_ascii=False)) if job else None


def update_playlist_job(job_id, **changes):
    with playlist_jobs_lock:
        playlist_jobs[job_id].update(changes, updated_at=int(time.time()))
        json_save(PLAYLIST_JOBS_PATH, playlist_jobs)


def run_playlist_import(job_id, songs, level):
    update_playlist_job(job_id, status="running", message="正在导入")
    imported = skipped = failed = 0
    results = []
    try:
        for index, song in enumerate(songs, 1):
            update_playlist_job(job_id, current=song["name"], message=f"正在导入 {index}/{len(songs)}：{song['name']}")
            try:
                if song.get("unavailable"):
                    raise RuntimeError("歌曲详情不可用")
                result = download_song(
                    song["id"], song["name"], song["artist"], level, song["album"],
                    storage_name=storage_name_for_playlist_song(song),
                )
                status = "skipped" if result["skipped"] else "imported"
                if result["skipped"]:
                    skipped += 1
                else:
                    imported += 1
                item = {"id": song["id"], "name": song["name"], "song_name": result["song_name"],
                        "status": status, "lyrics_saved": result["lyrics_saved"],
                        "lyrics_existing": result["lyrics_existing"]}
            except Exception as exc:
                failed += 1
                item = {"id": song["id"], "name": song["name"], "status": "failed", "error": str(exc)}
            results.append(item)
            update_playlist_job(job_id, completed=index, imported=imported, skipped=skipped,
                                failed=failed, results=list(results))
    finally:
        update_playlist_job(job_id, status="completed", current="",
                            message=f"完成：新导入 {imported}，跳过 {skipped}，失败 {failed}")


class PlaylistBusyError(Exception):
    pass


def start_playlist_import(value, level):
    if level not in ALLOWED_LEVELS:
        raise ValueError("不支持的音质")
    playlist = resolve_playlist(value)
    job_id = uuid.uuid4().hex
    now = int(time.time())
    job = {"id": job_id, "playlist_id": playlist["id"], "playlist_name": playlist["name"],
           "total": playlist["total"], "unavailable": playlist["unavailable"],
           "completed": 0, "imported": 0, "skipped": 0, "failed": 0,
           "current": "", "status": "queued", "message": "等待导入", "results": [],
           "created_at": now, "updated_at": now}
    with playlist_jobs_lock:
        if any(item.get("status") in {"queued", "running"} for item in playlist_jobs.values()):
            raise PlaylistBusyError("已有歌单正在导入，请等待完成")
        playlist_jobs[job_id] = job
        # Keep recent job history small; successful songs remain in the library.
        for old_id in sorted(playlist_jobs, key=lambda key: playlist_jobs[key].get("created_at", 0))[:-20]:
            playlist_jobs.pop(old_id, None)
        json_save(PLAYLIST_JOBS_PATH, playlist_jobs)
    threading.Thread(target=run_playlist_import, args=(job_id, playlist["songs"], level), daemon=True).start()
    return playlist_job_snapshot(job_id)


class Handler(BaseHTTPRequestHandler):
    server_version = "UtaPracticeNeteaseBridge/1.0"

    def log_message(self, fmt, *args):
        print(f"[netease-bridge] {self.address_string()} - {fmt % args}", flush=True)

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", CORS_ALLOW_ORIGIN)
        self.send_header("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "86400")

    def send_json(self, status, payload):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        value = json.loads(raw.decode("utf-8"))
        if not isinstance(value, dict):
            raise ValueError("请求正文必须是 JSON 对象")
        return value

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.cors()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        query = {k: values[-1] for k, values in parse_qs(parsed.query).items() if values}
        try:
            if parsed.path == "/health":
                return self.send_json(200, {"ok": True})

            if parsed.path == "/api/netease/status":
                cookie = load_cookie()
                if not cookie:
                    return self.send_json(200, {"connected": False})
                payload = ncm_request("/login/status")
                data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
                profile = data.get("profile") if isinstance(data, dict) else None
                account = data.get("account") if isinstance(data, dict) else None
                nickname = profile.get("nickname") if isinstance(profile, dict) else ""
                return self.send_json(
                    200,
                    {
                        "connected": bool(profile or account),
                        "nickname": nickname or "",
                        "profile": {
                            "userId": profile.get("userId"),
                            "nickname": nickname,
                            "avatarUrl": profile.get("avatarUrl"),
                        } if isinstance(profile, dict) else None,
                    },
                )

            if parsed.path == "/api/netease/qr/check":
                key = str(query.get("key") or "").strip()
                if not key:
                    return self.send_json(400, {"error": "缺少二维码 key"})
                payload = ncm_request("/login/qr/check", {"key": key})
                code = payload.get("code")
                cookie = str(payload.pop("_set_cookie", "") or payload.get("cookie") or "").strip()
                if code == 803 and cookie:
                    save_cookie(cookie)
                return self.send_json(
                    200,
                    {
                        "code": code,
                        "message": payload.get("message") or payload.get("msg") or "",
                        "connected": code == 803 and bool(cookie),
                    },
                )

            if parsed.path == "/api/netease/playlist":
                return self.send_json(200, resolve_playlist(query.get("input")))

            if parsed.path == "/api/netease/playlist-import/latest":
                with playlist_jobs_lock:
                    latest = max(playlist_jobs.values(), key=lambda job: job.get("created_at", 0), default=None)
                    snapshot = json.loads(json.dumps(latest, ensure_ascii=False)) if latest else None
                return self.send_json(200, snapshot or {"job": None})

            if parsed.path.startswith("/api/netease/playlist-import/"):
                job_id = parsed.path.rsplit("/", 1)[-1]
                job = playlist_job_snapshot(job_id)
                return self.send_json(200, job) if job else self.send_json(404, {"error": "导入任务不存在"})

            if parsed.path == "/api/netease/search":
                keywords = str(query.get("q") or "").strip()
                if not keywords:
                    return self.send_json(400, {"error": "请输入歌曲名或歌手"})
                limit = min(30, max(1, int(query.get("limit") or 20)))
                payload = ncm_request(
                    "/cloudsearch",
                    {"keywords": keywords, "type": "1", "limit": str(limit), "offset": "0"},
                )
                result = payload.get("result") if isinstance(payload.get("result"), dict) else {}
                songs = result.get("songs") if isinstance(result, dict) else []
                normalized = [normalize_search_song(song) for song in (songs or []) if isinstance(song, dict)]
                return self.send_json(200, {"songs": normalized})

            return self.send_json(404, {"error": "接口不存在"})
        except ValueError as exc:
            return self.send_json(400, {"error": str(exc)})
        except Exception as exc:
            return self.send_json(502, {"error": str(exc)})

    def do_POST(self):
        parsed = urlparse(self.path)
        try:
            if parsed.path == "/api/netease/qr/start":
                key_payload = ncm_request("/login/qr/key")
                key_data = key_payload.get("data") if isinstance(key_payload.get("data"), dict) else {}
                key = str(key_data.get("unikey") or "").strip()
                if not key:
                    raise RuntimeError("网易云没有返回二维码 key")
                qr_payload = ncm_request("/login/qr/create", {"key": key, "qrimg": "true"})
                qr_data = qr_payload.get("data") if isinstance(qr_payload.get("data"), dict) else {}
                return self.send_json(
                    200,
                    {
                        "key": key,
                        "qrimg": qr_data.get("qrimg") or "",
                        "qrurl": qr_data.get("qrurl") or "",
                    },
                )

            if parsed.path == "/api/netease/cookie":
                body = self.read_json()
                cookie = str(body.get("cookie") or "").strip()
                if not cookie:
                    return self.send_json(400, {"error": "Cookie 不能为空"})
                save_cookie(cookie)
                connected = False
                nickname = ""
                try:
                    status_payload = ncm_request("/login/status")
                    data = status_payload.get("data") if isinstance(status_payload.get("data"), dict) else {}
                    profile = data.get("profile") if isinstance(data, dict) else None
                    account = data.get("account") if isinstance(data, dict) else None
                    connected = bool(profile or account)
                    nickname = (profile or {}).get("nickname") if isinstance(profile, dict) else ""
                except Exception:
                    pass
                return self.send_json(
                    200,
                    {
                        "ok": True,
                        "connected": connected,
                        "nickname": nickname or "",
                        "message": "Cookie 已保存" + ("，登录有效" if connected else "，但尚未登录有效账号"),
                    },
                )

            if parsed.path == "/api/netease/captcha/sent":
                body = self.read_json()
                phone = str(body.get("phone") or "").strip()
                if not phone:
                    return self.send_json(400, {"error": "手机号不能为空"})
                countrycode = str(body.get("countrycode") or body.get("ctcode") or "86").strip()
                payload = ncm_request("/captcha/sent", {"phone": phone, "ctcode": countrycode})
                code = payload.get("code")
                if code != 200:
                    raise RuntimeError(payload.get("message") or payload.get("msg") or "验证码发送失败")
                return self.send_json(200, {"ok": True, "message": payload.get("message") or "验证码已发送"})

            if parsed.path == "/api/netease/captcha/verify":
                body = self.read_json()
                phone = str(body.get("phone") or "").strip()
                captcha = str(body.get("captcha") or "").strip()
                if not phone or not captcha:
                    return self.send_json(400, {"error": "手机号和验证码不能为空"})
                countrycode = str(body.get("countrycode") or body.get("ctcode") or "86").strip()
                payload = ncm_request(
                    "/captcha/verify",
                    {"phone": phone, "ctcode": countrycode, "captcha": captcha},
                )
                code = payload.get("code")
                if code != 200:
                    raise RuntimeError(payload.get("message") or payload.get("msg") or "验证码校验失败")
                return self.send_json(200, {"ok": True, "message": "验证码校验通过，请登录"})

            if parsed.path == "/api/netease/login/cellphone":
                body = self.read_json()
                phone = str(body.get("phone") or "").strip()
                captcha = str(body.get("captcha") or "").strip()
                if not phone or not captcha:
                    return self.send_json(400, {"error": "手机号和验证码不能为空"})
                countrycode = str(body.get("countrycode") or "86").strip()
                payload = ncm_request(
                    "/login/cellphone",
                    {"phone": phone, "countrycode": countrycode, "captcha": captcha},
                    method="POST",
                )
                code = payload.get("code")
                if code != 200:
                    raise RuntimeError(payload.get("message") or payload.get("msg") or "登录失败")
                cookie = str(payload.pop("_set_cookie", "") or payload.get("cookie") or "").strip()
                if not cookie:
                    raise RuntimeError("网易云没有返回登录 Cookie")
                save_cookie(cookie)
                connected = False
                nickname = ""
                try:
                    status_payload = ncm_request("/login/status")
                    data = status_payload.get("data") if isinstance(status_payload.get("data"), dict) else {}
                    profile = data.get("profile") if isinstance(data, dict) else None
                    account = data.get("account") if isinstance(data, dict) else None
                    connected = bool(profile or account)
                    nickname = (profile or {}).get("nickname") if isinstance(profile, dict) else ""
                except Exception:
                    pass
                return self.send_json(
                    200,
                    {
                        "ok": True,
                        "connected": connected,
                        "nickname": nickname or "",
                        "message": "登录成功",
                    },
                )

            if parsed.path == "/api/netease/playlist-import":
                body = self.read_json()
                job = start_playlist_import(body.get("input"), str(body.get("level") or "exhigh").strip().lower())
                return self.send_json(202, job)

            if parsed.path == "/api/netease/download":
                body = self.read_json()
                song_id = str(body.get("id") or "").strip()
                if not song_id.isdigit():
                    return self.send_json(400, {"error": "歌曲 ID 无效"})
                name = str(body.get("name") or "").strip()
                if not name:
                    return self.send_json(400, {"error": "歌曲名不能为空"})
                artist = str(body.get("artist") or "").strip()
                album = str(body.get("album") or "").strip()
                level = str(body.get("level") or "exhigh").strip().lower()
                if level not in ALLOWED_LEVELS:
                    return self.send_json(400, {"error": "不支持的音质"})
                result = download_song(
                    song_id,
                    name,
                    artist,
                    level,
                    album,
                )
                return self.send_json(200, result)

            if parsed.path == "/api/netease/logout":
                try:
                    if load_cookie():
                        ncm_request("/logout")
                except Exception:
                    pass
                clear_cookie()
                return self.send_json(200, {"ok": True})

            return self.send_json(404, {"error": "接口不存在"})
        except PlaylistBusyError as exc:
            return self.send_json(409, {"error": str(exc)})
        except (ValueError, json.JSONDecodeError) as exc:
            return self.send_json(400, {"error": str(exc)})
        except Exception as exc:
            return self.send_json(502, {"error": str(exc)})


if __name__ == "__main__":
    print(f"[netease-bridge] listening on 0.0.0.0:{PORT}; ncm={NCM_API_BASE}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
