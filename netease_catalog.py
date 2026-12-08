"""Allowlisted, read-only NetEase catalog with an injected upstream transport.

Only explicit public fields leave this module. Never propagate upstream exceptions,
messages, cookies, arbitrary paths or caller-supplied authentication parameters.
"""
import re
from urllib.parse import urlsplit
from urllib.error import HTTPError


SEARCH_KINDS = {
    'music': (1, 'songs', 'songCount'), 'album': (10, 'albums', 'albumCount'),
    'artist': (100, 'artists', 'artistCount'), 'playlist': (1000, 'playlists', 'playlistCount'),
    'user': (1002, 'userprofiles', 'userprofileCount'), 'mv': (1004, 'mvs', 'mvCount'),
    'lyrics': (1006, 'songs', 'songCount'), 'radio': (1009, 'djRadios', 'djRadiosCount'),
    'video': (1014, 'videos', 'videoCount'), 'voice': (2000, 'resources', 'totalCount'),
}
DETAIL_KINDS = {'playlist', 'album', 'artist', 'user', 'radio', 'mv', 'video', 'voice'}
READ_PATHS = {'/cloudsearch', '/search', '/login/status', '/user/playlist', '/playlist/detail',
              '/song/detail', '/album', '/artist/detail', '/artist/songs', '/user/detail',
              '/dj/detail', '/dj/program', '/dj/program/detail', '/mv/detail', '/mv/url',
              '/video/detail', '/video/url'}


class CatalogError(Exception):
    def __init__(self, code, message, status=502):
        super().__init__(message)
        self.code = code
        self.status = status


def invalid():
    return CatalogError('upstream_invalid', '网易云返回的数据不完整，请稍后重试')


def obj(value):
    return value if isinstance(value, dict) else {}


def text(value):
    return value if isinstance(value, str) else ''


def number(value, default=0):
    try:
        return max(0, int(value))
    except (ValueError, TypeError, OverflowError):
        return default


def safe_url(value):
    value = text(value)
    try:
        parsed = urlsplit(value)
        if parsed.scheme in {'http', 'https'} and parsed.hostname and not parsed.username and not parsed.password:
            return value
    except ValueError:
        pass
    return ''


def pagination(query):
    values = []
    for key, default, low, high in [('offset', 0, 0, 10000), ('limit', 20, 1, 100)]:
        raw = str(query.get(key, default))
        if not re.fullmatch(r'\d+', raw):
            raise CatalogError('invalid_parameter', '分页参数必须为非负整数', 400)
        values.append(min(high, max(low, int(raw))))
    return tuple(values)


def keyword(query, required=True):
    value = str(query.get('q') or '').strip()
    if (required and not value) or len(value) > 200:
        raise CatalogError('invalid_parameter', '请输入不超过 200 字的搜索词', 400)
    return value


def identity(value):
    return isinstance(value, (str, int)) and bool(re.fullmatch(r'[A-Za-z0-9_-]{1,128}', str(value)))


def names(value):
    if isinstance(value, list):
        return ' / '.join(text(obj(x).get('name') or obj(x).get('nickname') or obj(x).get('userName')) for x in value if isinstance(x, dict))
    return text(obj(value).get('name') or obj(value).get('nickname'))


def rows(payload, key, count_key=None):
    value = payload.get(key)
    if value is None and count_key and payload.get(count_key) == 0:
        return []
    if not isinstance(value, list) or any(not isinstance(row, dict) for row in value):
        raise invalid()
    return value


def total_count(payload, keys, fallback):
    for key in keys:
        if payload.get(key) is not None:
            return number(payload[key], fallback)
    return fallback


class Catalog:
    def __init__(self, request, normalize_song):
        self.request = request
        self.normalize_song = normalize_song

    def fetch(self, path, params=None, allow_logged_out=False):
        if path not in READ_PATHS:
            raise CatalogError('invalid_parameter', '不支持的目录接口', 400)
        try:
            payload = self.request(path, params or {})
        except HTTPError as exc:
            # urllib raises before the JSON status can reach the normal mapping.
            payload = {'code': exc.code}
        except Exception:
            raise CatalogError('upstream_unavailable', '网易云暂时无法连接，请稍后重试') from None
        if not isinstance(payload, dict):
            raise invalid()
        for code in (payload.get('code'), obj(payload.get('data')).get('code')):
            if code is None or str(code) == '200':
                continue
            if str(code) in {'301', '401', '-101'}:
                if allow_logged_out:
                    return {'data': {'profile': None, 'account': None}}
                raise CatalogError('login_required', '网易云登录已失效，请在设置中连接账号', 401)
            if str(code) in {'403', '404'}:
                raise CatalogError('forbidden' if str(code) == '403' else 'not_found', '内容不存在或无权访问', int(code))
            raise CatalogError('upstream_unavailable', '网易云暂时无法提供此内容，请稍后重试')
        return payload

    def song(self, raw):
        if not identity(raw.get('id')) or not text(raw.get('name')):
            raise invalid()
        try:
            return self.normalize_song(raw)
        except (ValueError, TypeError, AttributeError):
            raise invalid() from None

    def item(self, kind, raw):
        if kind == 'lyrics':
            kind = 'music'
        if kind == 'voice' and isinstance(raw.get('baseInfo'), dict):
            base = dict(raw['baseInfo'])
            base.setdefault('id', raw.get('resourceId'))
            base.setdefault('name', raw.get('resourceName'))
            raw = base
        ident = raw.get('userId') if kind == 'user' else raw.get('vid') if kind == 'video' else raw.get('id')
        if not identity(ident):
            raise invalid()
        title = text(raw.get('nickname') if kind == 'user' else raw.get('title') or raw.get('name'))
        subtitle = names(raw.get('artists') or raw.get('artist') or raw.get('creator') or raw.get('dj')) or text(raw.get('artistName'))
        cover = safe_url(raw.get('coverImgUrl') or raw.get('picUrl') or raw.get('coverUrl') or raw.get('cover') or raw.get('avatarUrl'))
        result = {'id': ident, 'type': kind, 'title': title, 'subtitle': subtitle, 'cover': cover}
        if kind == 'music':
            result['song'] = self.song(raw)
            result['subtitle'] = result['song']['artist']
            result['cover'] = safe_url(obj(raw.get('al') or raw.get('album')).get('picUrl'))
        elif kind == 'voice' and isinstance(raw.get('mainSong'), dict):
            result['song'] = self.song(raw['mainSong'])
        count_key = {'playlist': 'trackCount', 'album': 'size', 'artist': 'musicSize', 'user': 'playlistCount', 'radio': 'programCount'}.get(kind)
        if count_key and raw.get(count_key) is not None:
            result['count'] = number(raw[count_key])
        return result

    def items(self, kind, source):
        result, seen = [], set()
        for raw in source:
            item = self.item(kind, raw)
            key = (item['type'], str(item['id']))
            if key not in seen:
                seen.add(key)
                result.append(item)
        return result

    def page(self, kind, source, total, offset, limit, more=None):
        items = self.items(kind, source[:limit])
        has_more = bool(source) and offset + len(source[:limit]) < total if more is None else bool(more and source)
        return {'kind': kind, 'items': items, 'total': total, 'offset': offset, 'limit': limit,
                'more': has_more and offset + limit <= 10000}

    def search(self, query):
        kind = str(query.get('kind') or 'music')
        if kind not in SEARCH_KINDS:
            raise CatalogError('invalid_parameter', '不支持的搜索分类', 400)
        offset, limit = pagination(query)
        code, key, count_key = SEARCH_KINDS[kind]
        payload = self.fetch('/search' if kind == 'voice' else '/cloudsearch', {
            'keywords': keyword(query), 'type': str(code),
            'offset': '0' if kind == 'radio' else str(offset), 'limit': '100' if kind == 'radio' else str(limit)})
        result = payload.get('data' if kind == 'voice' else 'result')
        if not isinstance(result, dict):
            raise invalid()
        source = rows(result, key, count_key)
        total = total_count(result, [count_key], offset + len(source))
        if kind == 'radio':
            page = self.page(kind, source[offset:offset + limit], total, offset, limit, offset + limit < len(source))
            page['warning'] = '电台搜索仅展示上游返回的首批结果，无法继续获取更多结果'
        else:
            more = result.get('hasMore', result.get('more'))
            page = self.page(kind, source, total, offset, limit, more)
        if kind in {'music', 'lyrics'}:
            page['songs'] = [x['song'] for x in page['items']]
        return page

    def playlist_page(self, uid, offset, limit):
        # The upstream may ignore limit and count the pinned playlist differently
        # for offset>0. Always slice an offset-zero snapshot to avoid skipped rows.
        payload = self.fetch('/user/playlist', {'uid': str(uid), 'offset': '0', 'limit': '10000'})
        raw_source = rows(payload, 'playlist')
        source, seen = [], set()
        for row in raw_source[:10000]:
            if not identity(row.get('id')):
                raise invalid()
            key = str(row['id'])
            if key not in seen:
                seen.add(key)
                source.append(row)
        total = total_count(payload, ['count', 'total'], len(source))
        info = {'more': offset + limit < len(source)}
        if payload.get('more') or len(raw_source) > 10000 or total > len(source):
            info['warning'] = '歌单仅展示上游返回的首批结果，最多 10000 个'
        return info, source[offset:offset + limit], total

    def account_playlists(self, query):
        offset, limit = pagination(query)
        payload = self.fetch('/login/status', allow_logged_out=True)
        data = payload.get('data')
        if not isinstance(data, dict) or not ('profile' in data or 'account' in data):
            raise invalid()
        profile, account = obj(data.get('profile')), obj(data.get('account'))
        uid = profile.get('userId') or account.get('id')
        if not uid:
            return {'connected': False, 'profile': None, 'items': [], 'offset': offset, 'limit': limit, 'more': False}
        if not str(uid).isdigit():
            raise invalid()
        payload, source, total = self.playlist_page(uid, offset, limit)
        page = self.page('playlist', source, total, offset, limit, payload.get('more'))
        creators = {str(row.get('id')): obj(row.get('creator')).get('userId') or row.get('userId') for row in source}
        for item in page['items']:
            item['owned'] = str(creators.get(str(item['id']))) == str(uid)
        result = {'connected': True, 'profile': {'userId': uid, 'nickname': text(profile.get('nickname')),
                'avatarUrl': safe_url(profile.get('avatarUrl'))}, 'items': page['items'],
                'offset': offset, 'limit': limit, 'more': page['more']}
        if payload.get('warning'):
            result['warning'] = payload['warning']
        return result

    def detail(self, query):
        kind, ident = str(query.get('kind') or ''), str(query.get('id') or '')
        if kind not in DETAIL_KINDS or not identity(ident) or (kind != 'video' and not ident.isdigit()):
            raise CatalogError('invalid_parameter', '目录分类或 ID 无效', 400)
        offset, limit = pagination(query)
        more, media_url = None, None
        item_kind = 'music'
        if kind == 'playlist':
            metadata = self.fetch('/playlist/detail', {'id': ident}).get('playlist')
            if not isinstance(metadata, dict):
                raise CatalogError('not_found', '歌单不存在或无权访问', 404)
            tracks = metadata.get('tracks') or []
            ids = metadata.get('trackIds')
            total = number(metadata.get('trackCount'), len(ids or tracks))
            if ids is None:
                ids = [{'id': row.get('id')} for row in tracks]
            if not isinstance(ids, list) or any(not isinstance(row, dict) or not identity(row.get('id')) for row in ids):
                raise invalid()
            if len(ids) < total and offset < total:
                raise CatalogError('forbidden', '歌单曲目受限，暂时无法读取完整列表', 403)
            selected = list(dict.fromkeys(str(row['id']) for row in ids))[offset:offset + limit]
            available = {str(row.get('id')): row for row in tracks if isinstance(row, dict)}
            missing = [key for key in selected if key not in available]
            if missing:
                fetched = self.fetch('/song/detail', {'ids': ','.join(missing)})
                available.update({str(row.get('id')): row for row in rows(fetched, 'songs')})
            if any(key not in available for key in selected):
                raise CatalogError('forbidden', '部分歌曲不存在或无权访问', 403)
            source = [available[key] for key in selected]
        elif kind == 'album':
            payload = self.fetch('/album', {'id': ident})
            metadata = payload.get('album')
            all_songs = rows(payload, 'songs')
            total, source = len(all_songs), all_songs[offset:offset + limit]
        elif kind == 'artist':
            metadata = obj(self.fetch('/artist/detail', {'id': ident}).get('data')).get('artist')
            payload = self.fetch('/artist/songs', {'id': ident, 'offset': str(offset), 'limit': str(limit), 'order': 'hot'})
            source = rows(payload, 'songs')
            total = total_count(payload, ['total'], number(obj(metadata).get('musicSize'), offset + len(source)))
            more = payload.get('more')
        elif kind == 'user':
            metadata = self.fetch('/user/detail', {'uid': ident}).get('profile')
            payload, source, total = self.playlist_page(ident, offset, limit)
            more, item_kind = payload.get('more'), 'playlist'
        elif kind == 'radio':
            metadata = self.fetch('/dj/detail', {'rid': ident}).get('data')
            payload = self.fetch('/dj/program', {'rid': ident, 'offset': str(offset), 'limit': str(limit)})
            source = rows(payload, 'programs')
            total = total_count(payload, ['count', 'total'], number(obj(metadata).get('programCount'), offset + len(source)))
            more, item_kind = payload.get('more'), 'voice'
        elif kind == 'voice':
            metadata = self.fetch('/dj/program/detail', {'id': ident}).get('program')
            main_song = obj(metadata).get('mainSong')
            if not isinstance(main_song, dict):
                raise CatalogError('forbidden', '声音暂时无法播放', 403)
            total, source = 1, [main_song] if offset == 0 else []
        else:
            metadata = self.fetch('/mv/detail' if kind == 'mv' else '/video/detail',
                                  {'mvid' if kind == 'mv' else 'id': ident}).get('data')
            payload = self.fetch('/mv/url' if kind == 'mv' else '/video/url', {'id': ident})
            url_rows = payload.get('urls') or []
            media_url = safe_url(obj(payload.get('data')).get('url') if kind == 'mv' else obj(url_rows[0] if url_rows else {}).get('url'))
            if not media_url:
                raise CatalogError('media_unavailable', '视频暂时无法播放或无权访问', 403)
            total, source = 0, []
        if not isinstance(metadata, dict) or not metadata:
            raise CatalogError('not_found', '内容不存在或无权访问', 404)
        header = self.item(kind, dict(metadata, **{'userId' if kind == 'user' else 'vid' if kind == 'video' else 'id': ident}))
        page = self.page(item_kind, source, total, offset, limit, more)
        page.update({'kind': kind, 'id': ident, 'title': header['title'], 'subtitle': header['subtitle'],
                     'cover': header['cover'], 'description': text(metadata.get('description') or metadata.get('desc') or metadata.get('briefDesc') or metadata.get('signature')),
                     'songs': [item['song'] for item in page['items'] if 'song' in item]})
        if kind == 'user' and payload.get('warning'):
            page['warning'] = payload['warning']
        if media_url:
            page['mediaUrl'] = media_url
        return page
