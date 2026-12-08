"""Read-only catalog contracts; upstream fixtures contain deliberate private fields."""
import importlib.util
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import netease_bridge


SONG = {'id': 7, 'name': 'Song', 'ar': [{'name': 'Artist'}],
        'al': {'name': 'Album', 'picUrl': 'https://p.example/cover.jpg'}, 'dt': 1000,
        'cookie': 'PRIVATE', 'token': 'PRIVATE'}


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(importlib.util.find_spec('netease_catalog'), 'catalog feature is missing')
        import netease_catalog
        self.module = netease_catalog
        self.calls = []

    def catalog(self, responses):
        def request(path, params=None):
            self.calls.append((path, params or {}))
            response = responses[path]
            if isinstance(response, Exception):
                raise response
            return response
        return self.module.Catalog(request, netease_bridge.normalize_search_song)

    def test_all_search_kinds_preserve_entity_identity_and_totals(self):
        fixtures = [
            ('music', 1, 'songs', 'songCount', SONG, 7),
            ('lyrics', 1006, 'songs', 'songCount', SONG, 7),
            ('album', 10, 'albums', 'albumCount', {'id': 8, 'name': 'Album', 'artist': {'name': 'A'}}, 8),
            ('artist', 100, 'artists', 'artistCount', {'id': 9, 'name': 'Artist'}, 9),
            ('playlist', 1000, 'playlists', 'playlistCount', {'id': 10, 'name': 'List', 'trackCount': 3}, 10),
            ('user', 1002, 'userprofiles', 'userprofileCount', {'userId': 11, 'nickname': 'User'}, 11),
            ('mv', 1004, 'mvs', 'mvCount', {'id': 12, 'name': 'MV', 'artistName': 'A'}, 12),
            ('video', 1014, 'videos', 'videoCount', {'vid': 'ABC123', 'title': 'Video'}, 'ABC123'),
        ]
        for kind, code, key, count, row, identity in fixtures:
            with self.subTest(kind=kind):
                c = self.catalog({'/cloudsearch': {'code': 200, 'result': {key: [row], count: 4}}})
                result = c.search({'kind': kind, 'q': 'q', 'offset': '2', 'limit': '1'})
                self.assertEqual(result['items'][0]['id'], identity)
                self.assertEqual(result['items'][0]['type'], 'music' if kind == 'lyrics' else kind)
                self.assertEqual((result['total'], result['offset'], result['limit'], result['more']), (4, 2, 1, True))
                self.assertEqual(self.calls[-1], ('/cloudsearch', {'keywords': 'q', 'type': str(code), 'offset': '2', 'limit': '1'}))

    def test_radio_snapshot_paginates_locally_and_discloses_upstream_limit(self):
        c = self.catalog({'/cloudsearch': {'code': 200, 'result': {'djRadios': [
            {'id': 1, 'name': 'One'}, {'id': 2, 'name': 'Two'}], 'djRadiosCount': 20}}})
        result = c.search({'kind': 'radio', 'q': 'q', 'offset': 1, 'limit': 1})
        self.assertEqual(result['items'][0]['id'], 2)
        self.assertEqual(result['total'], 20)
        self.assertFalse(result['more'])
        self.assertTrue(result['warning'])
        self.assertEqual(self.calls[-1][1]['offset'], '0')

    def test_voice_search_uses_voice_endpoint_shape(self):
        c = self.catalog({'/search': {'code': 200, 'data': {'totalCount': 2, 'resources': [
            {'resourceId': 17, 'resourceType': 'VOICE', 'baseInfo': {'name': 'Voice', 'mainSong': SONG,
             'dj': {'nickname': 'DJ'}, 'coverUrl': 'https://p.example/a.jpg'}}]}}})
        result = c.search({'kind': 'voice', 'q': 'q', 'limit': 1})
        self.assertEqual((result['items'][0]['id'], result['items'][0]['title'], result['total']), (17, 'Voice', 2))
        self.assertEqual(self.calls[-1][0], '/search')
        self.assertTrue(result['more'])

    def test_old_music_search_songs_and_safe_projection(self):
        c = self.catalog({'/cloudsearch': {'code': 200, 'cookie': 'PRIVATE', 'result': {'songs': [SONG], 'songCount': 1}}})
        result = c.search({'q': 'Song'})
        self.assertEqual(result['songs'], [netease_bridge.normalize_search_song(SONG)])
        self.assertEqual(result['items'][0]['song'], result['songs'][0])
        self.assertNotIn('PRIVATE', json.dumps(result))

    def test_pagination_is_bounded_and_does_not_forward_unknown_parameters(self):
        c = self.catalog({'/cloudsearch': {'code': 200, 'result': {'songs': [], 'songCount': 0}}})
        result = c.search({'q': 'q', 'limit': 99999, 'offset': 99999999, 'cookie': 'PRIVATE', 'uid': '999'})
        self.assertEqual((result['limit'], result['offset']), (100, 10000))
        self.assertNotIn('PRIVATE', json.dumps(self.calls))
        self.assertFalse(result['more'])
        for params in ({'q': 'q', 'limit': 'abc'}, {'q': 'q', 'offset': -1}, {'q': 'q', 'kind': '../../logout'}, {'q': ''}):
            with self.subTest(params=params), self.assertRaises(self.module.CatalogError):
                c.search(params)

    def test_duplicate_results_do_not_change_upstream_pagination(self):
        c = self.catalog({'/cloudsearch': {'code': 200, 'result': {'songs': [SONG, SONG], 'songCount': 2}}})
        result = c.search({'q': 'q', 'limit': 2})
        self.assertEqual(len(result['items']), 1)
        self.assertFalse(result['more'])

    def test_errors_never_look_like_empty_or_reveal_request_secrets(self):
        for response, code in [({'code': 301, 'message': 'PRIVATE'}, 'login_required'),
                               ({'code': 403, 'message': 'PRIVATE'}, 'forbidden'),
                               ({'code': 200}, 'upstream_invalid'),
                               (RuntimeError('https://upstream?cookie=PRIVATE'), 'upstream_unavailable')]:
            with self.subTest(code=code):
                c = self.catalog({'/cloudsearch': response})
                with self.assertRaises(self.module.CatalogError) as caught:
                    c.search({'q': 'q'})
                self.assertEqual(caught.exception.code, code)
                self.assertNotIn('PRIVATE', str(caught.exception))

    def test_upstream_http_status_preserves_auth_and_access_errors(self):
        for status, code in [(401, 'login_required'), (403, 'forbidden'), (404, 'not_found')]:
            c = self.catalog({'/cloudsearch': HTTPError('https://upstream?cookie=PRIVATE', status, 'PRIVATE', {}, None)})
            with self.subTest(status=status), self.assertRaises(self.module.CatalogError) as caught:
                c.search({'q': 'q'})
            self.assertEqual(caught.exception.code, code)
            self.assertEqual(caught.exception.status, status)
            self.assertNotIn('PRIVATE', str(caught.exception))
        c = self.catalog({'/login/status': HTTPError('https://upstream', 401, 'PRIVATE', {}, None)})
        self.assertFalse(c.account_playlists({})['connected'])

    def test_genuine_empty_search(self):
        c = self.catalog({'/cloudsearch': {'code': 200, 'result': {'songCount': 0}}})
        self.assertEqual(c.search({'q': 'q'})['items'], [])

    def test_account_uses_login_uid_and_reports_created_vs_collected(self):
        c = self.catalog({'/login/status': {'code': 200, 'data': {'code': 200, 'profile': {'userId': 4, 'nickname': 'Account', 'token': 'PRIVATE'}}},
            '/user/playlist': {'code': 200, 'more': False, 'playlist': [
                {'id': 1, 'name': 'Mine', 'creator': {'userId': 4, 'nickname': 'Account'}, 'trackCount': 3},
                {'id': 2, 'name': 'Other', 'creator': {'userId': 5}, 'subscribed': True},
                {'id': 3, 'name': 'Next', 'creator': {'userId': 5}}]}})
        result = c.account_playlists({'uid': '999', 'limit': 2})
        self.assertTrue(result['connected'])
        self.assertEqual(self.calls[-1][1]['uid'], '4')
        self.assertEqual([x['owned'] for x in result['items']], [True, False])
        self.assertNotIn('PRIVATE', json.dumps(result))
        self.assertTrue(result['more'])

    def test_account_snapshot_pages_without_gaps_when_upstream_ignores_limit(self):
        playlists = [{'id': i, 'name': 'List', 'creator': {'userId': 4}} for i in range(1, 43)]
        def request(path, params):
            if path == '/login/status':
                return {'data': {'profile': {'userId': 4}}}
            # Observed upstream shape: ignores limit, offset>0 skips an extra pinned row.
            offset = int(params['offset'])
            return {'code': 200, 'playlist': playlists[offset + bool(offset):], 'more': False}
        c = self.module.Catalog(request, netease_bridge.normalize_search_song)
        pages = [c.account_playlists({'offset': offset, 'limit': 2}) for offset in range(0, 42, 2)]
        self.assertEqual([item['id'] for page in pages for item in page['items']], list(range(1, 43)))
        self.assertTrue(all(page['more'] for page in pages[:-1]))
        self.assertFalse(pages[-1]['more'])
        self.assertEqual(c.account_playlists({'offset': 42, 'limit': 2})['items'], [])

    def test_account_snapshot_deduplicates_before_slicing_and_warns_if_truncated(self):
        playlists = [{'id': i, 'name': 'List'} for i in (1, 2, 2, 3)]
        c = self.catalog({'/login/status': {'data': {'profile': {'userId': 4}}},
                          '/user/playlist': {'playlist': playlists, 'more': True}})
        first = c.account_playlists({'offset': 0, 'limit': 2})
        last = c.account_playlists({'offset': 2, 'limit': 2})
        self.assertEqual([item['id'] for item in first['items'] + last['items']], [1, 2, 3])
        self.assertTrue(first['more'])
        self.assertFalse(last['more'])
        self.assertTrue(first['warning'])

    def test_removed_discovery_routes_are_not_available(self):
        handler = object.__new__(netease_bridge.Handler)
        handler.send_json = lambda status, payload: (status, payload)
        for route in ('discovery', 'suggest?q=q'):
            handler.path = '/api/netease/' + route
            with patch.object(netease_bridge, 'ncm_request', side_effect=AssertionError('must not call upstream')):
                status, _ = handler.do_GET()
            self.assertEqual(status, 404)
        self.assertTrue({'/search/default', '/search/hot/detail', '/search/suggest'}.isdisjoint(self.module.READ_PATHS))

    def test_account_id_fallback_and_disconnected_state(self):
        for status in ({'data': {'code': 200, 'profile': None, 'account': None}}, {'code': 301}):
            c = self.catalog({'/login/status': status})
            result = c.account_playlists({})
            self.assertEqual((result['connected'], result['profile'], result['items'], result['more']), (False, None, [], False))
        c = self.catalog({'/login/status': {'data': {'code': 200, 'account': {'id': 4}, 'profile': None}}, '/user/playlist': {'code': 200, 'playlist': [], 'more': False}})
        self.assertTrue(c.account_playlists({})['connected'])
        self.assertEqual(self.calls[-1][1]['uid'], '4')

    def test_account_upstream_failure_is_not_signed_out(self):
        c = self.catalog({'/login/status': RuntimeError('PRIVATE')})
        with self.assertRaises(self.module.CatalogError) as caught:
            c.account_playlists({})
        self.assertEqual(caught.exception.code, 'upstream_unavailable')

    def test_playlist_detail_fetches_only_requested_track_ids_and_orders_results(self):
        c = self.catalog({'/playlist/detail': {'code': 200, 'playlist': {'id': 8, 'name': 'List', 'trackCount': 4,
            'trackIds': [{'id': 5}, {'id': 7}, {'id': 8}, {'id': 9}], 'tracks': []}},
            '/song/detail': {'code': 200, 'songs': [{'id': 8, 'name': 'Eight'}, SONG]}})
        result = c.detail({'kind': 'playlist', 'id': 8, 'offset': 1, 'limit': 2})
        self.assertEqual(self.calls[-1], ('/song/detail', {'ids': '7,8'}))
        self.assertEqual([s['id'] for s in result['songs']], [7, 8])
        self.assertEqual((result['total'], result['more']), (4, True))

    def test_album_details_slice_complete_upstream_song_list(self):
        c = self.catalog({'/album': {'code': 200, 'album': {'id': 8, 'name': 'Album'}, 'songs': [SONG, {'id': 8, 'name': 'Next'}]}})
        result = c.detail({'kind': 'album', 'id': 8, 'offset': 1, 'limit': 1})
        self.assertEqual([s['id'] for s in result['songs']], [8])
        self.assertEqual((result['total'], result['more']), (2, False))

    def test_artist_details_use_paged_songs_not_hot_song_subset(self):
        c = self.catalog({'/artist/detail': {'code': 200, 'data': {'artist': {'id': 8, 'name': 'Artist', 'musicSize': 90}}},
            '/artist/songs': {'code': 200, 'songs': [SONG], 'total': 90, 'more': True}})
        result = c.detail({'kind': 'artist', 'id': 8, 'offset': 30})
        self.assertEqual((result['total'], result['more']), (90, True))
        self.assertEqual(self.calls[-1][1]['offset'], '30')

    def test_user_details_expose_public_playlists(self):
        c = self.catalog({'/user/detail': {'code': 200, 'profile': {'userId': 8, 'nickname': 'User', 'signature': 'About'}},
            '/user/playlist': {'code': 200, 'playlist': [{'id': 1, 'name': 'Public'}], 'more': False}})
        result = c.detail({'kind': 'user', 'id': 8})
        self.assertEqual((result['title'], result['description'], result['items'][0]['type']), ('User', 'About', 'playlist'))

    def test_radio_and_voice_details_preserve_playable_song_id(self):
        program = {'id': 99, 'name': 'Program', 'mainSong': SONG, 'coverUrl': 'https://p.example/a'}
        c = self.catalog({'/dj/detail': {'code': 200, 'data': {'id': 8, 'name': 'Radio', 'programCount': 1}},
            '/dj/program': {'code': 200, 'programs': [program], 'count': 1, 'more': False},
            '/dj/program/detail': {'code': 200, 'program': program}})
        radio = c.detail({'kind': 'radio', 'id': 8})
        self.assertEqual((radio['items'][0]['type'], radio['items'][0]['id'], radio['items'][0]['song']['id']), ('voice', 99, 7))
        voice = c.detail({'kind': 'voice', 'id': 99})
        self.assertEqual(voice['songs'][0]['id'], 7)

    def test_mv_and_video_media_are_safe_urls_only(self):
        c = self.catalog({'/mv/detail': {'code': 200, 'data': {'id': 8, 'name': 'MV', 'desc': 'About'}},
            '/mv/url': {'code': 200, 'data': {'url': 'https://media.example/file.mp4'}},
            '/video/detail': {'code': 200, 'data': {'vid': 'ABC', 'title': 'Video'}},
            '/video/url': {'code': 200, 'urls': [{'url': 'https://media.example/video.mp4'}]}})
        self.assertEqual(c.detail({'kind': 'mv', 'id': 8})['mediaUrl'], 'https://media.example/file.mp4')
        self.assertEqual(c.detail({'kind': 'video', 'id': 'ABC'})['title'], 'Video')
        bad = self.catalog({'/mv/detail': {'code': 200, 'data': {'id': 8, 'name': 'MV'}},
            '/mv/url': {'code': 200, 'data': {'url': 'javascript:PRIVATE'}}})
        with self.assertRaises(self.module.CatalogError):
            bad.detail({'kind': 'mv', 'id': 8})

    def test_unknown_detail_missing_metadata_and_unavailable_tracks_are_errors(self):
        c = self.catalog({'/album': {'code': 200, 'songs': []}, '/playlist/detail': {'code': 200, 'playlist': {'id': 8, 'name': 'List', 'trackCount': 2, 'trackIds': []}}})
        for query in ({'kind': 'logout', 'id': 1}, {'kind': 'album', 'id': '../1'}, {'kind': 'album', 'id': 1}, {'kind': 'playlist', 'id': 8}):
            with self.subTest(query=query), self.assertRaises(self.module.CatalogError):
                c.detail(query)

    def test_http_routes_preserve_music_compatibility_and_safe_error_status(self):
        handler = object.__new__(netease_bridge.Handler)
        handler.send_json = lambda status, payload: (status, payload)
        handler.path = '/api/netease/search?q=q'
        with patch.object(netease_bridge, 'ncm_request', return_value={'code': 200, 'result': {'songs': [SONG], 'songCount': 1}}):
            status, payload = handler.do_GET()
        self.assertEqual(status, 200)
        self.assertEqual(payload['kind'], 'music')
        self.assertEqual(payload['songs'][0]['id'], 7)
        for route in ('search?q=q', 'account/playlists', 'catalog/detail?kind=album&id=1'):
            handler.path = '/api/netease/' + route
            with patch.object(netease_bridge, 'ncm_request', side_effect=RuntimeError('cookie=PRIVATE')):
                status, payload = handler.do_GET()
            self.assertEqual(status, 502)
            self.assertEqual(payload['code'], 'upstream_unavailable')
            self.assertNotIn('PRIVATE', json.dumps(payload))


if __name__ == '__main__':
    unittest.main()
