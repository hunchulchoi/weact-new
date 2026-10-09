"""Offline tests for source-linked news metadata preparation."""
import copy
import importlib.util
import io
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
MODULE = ROOT / 'scripts/migration/prepare_collection_news.py'
URL = 'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=62&com_board_id=7'


class NewsMappingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('prepare_collection_news', MODULE)
        cls.m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.m)

    def record(self, board=7, index=62):
        path = {7: 'news_read.php', 16: 'act_read.php', 18: 'thehome_read.php'}[board]
        return {'source_system': 'weact_public', 'status': 'ok', 'page_kind': 'content',
                'source_key': f'board:{board}:{index}',
                'source_url': f'https://weactkorea.org/base/board/{path}?com_board_basic=read_form&com_board_idx={index}&com_board_id={board}',
                'fields': {'summary': 'WEACT content 관찰 표본'}, 'fetched_at': '2026-10-08T00:00:00Z'}

    def test_selects_max_index_per_correct_korean_board(self):
        rows = [self.record(18, 438), self.record(18, 439), self.record(16, 420), self.record()]
        english = self.record(7, 329)
        english['source_url'] = english['source_url'].replace('/base/board/news_read.php', '/base_1/adopt/adopted.php')
        rows.append(english)
        self.assertEqual([r['source_key'] for r in self.m.select_records(rows)],
                         ['board:18:439', 'board:16:420', 'board:7:62'])

    def test_url_identity_and_scope(self):
        self.assertEqual(self.m.validate_url(URL), (7, 62))
        for url in [URL.replace('https:', 'http:'), URL.replace('weactkorea.org', 'evil.test'),
                    URL.replace('weactkorea.org', 'user@weactkorea.org'), URL + '#x',
                    URL + '&com_board_idx=999', URL.replace('com_board_id=7', 'com_board_id=18'),
                    URL.replace('weactkorea.org', 'weactkorea.org:443'), URL + '\n']:
            with self.subTest(url=url), self.assertRaises(ValueError):
                self.m.validate_url(url)

    def test_title_and_date_from_metadata_rows_only(self):
        html = '''<title>WEACT</title><h1>소식</h1><table>
            <tr><th>제목</th><td><span>새 가족 &amp; 새로운 시작</span></td></tr>
            <tr><td>작성일</td><td>2026.09.28 12:40</td></tr></table>
            <article>다른 이야기의 2020-01-01 날짜와 전문</article>'''
        metadata = self.m.parse_article(html)
        self.assertEqual(metadata['title'], '새 가족 & 새로운 시작')
        self.assertEqual(metadata['publication_date'], '2026-09-28')
        self.assertNotIn('전문', str(metadata))

    def test_class_title_missing_date_stays_null(self):
        result = self.m.parse_article('<div class="board_view_title">구조 소식 <b>함께</b></div><p>2026-10-01</p>')
        self.assertEqual(result['title'], '구조 소식 함께')
        self.assertIsNone(result['publication_date'])

    def test_legacy_title_cell_class_on_label_is_not_the_title(self):
        result = self.m.parse_article('<table><tr><td class="board_title">제목</td><td>위액트 마켓 막을 내립니다</td></tr></table>')
        self.assertEqual(result['title'], '위액트 마켓 막을 내립니다')

    def test_actual_metadata_rows_with_no_date(self):
        for title in ['위액트 마켓 막을 내립니다', '마포구 불법 신종 펫숍', '위액트마켓 라인업을 공개합니다!']:
            result = self.m.parse_article(f'<table><tr><td class="board_bgcolor">제목</td><td>{title}</td></tr></table>')
            self.assertEqual(result['title'], title)
            self.assertIsNone(result['publication_date'])

    def test_generic_and_ambiguous_titles_fail_closed(self):
        for html in ['<title>WEACT</title><h1>관찰 표본</h1>',
                     '<div class="board_view_title">WEACT</div>',
                     '<table><tr><th>제목</th><td>첫 소식</td></tr><tr><th>제목</th><td>다른 소식</td></tr></table>']:
            with self.subTest(html=html), self.assertRaises(ValueError):
                self.m.parse_article(html)

    def test_invalid_explicit_date_is_rejected(self):
        with self.assertRaises(ValueError):
            self.m.parse_article('<table><tr><th>제목</th><td>소식 제목</td></tr><tr><th>작성일</th><td>2026-02-30</td></tr></table>')

    def test_legacy_korean_charset_is_lossless(self):
        html = '<meta http-equiv="Content-Type" content="text/html; charset=ks_c_5601-1987"><table><tr><th>제목</th><td>새로운 가족</td></tr></table>'
        decoded = self.m.decode_html(html.encode('cp949'), None)
        self.assertEqual(self.m.parse_article(decoded)['title'], '새로운 가족')

    def test_rejects_redirect_and_oversize_response(self):
        from urllib.request import Request
        with self.assertRaises(ValueError):
            self.m.NoRedirect().redirect_request(Request(URL), None, 302, 'Found', {}, URL)
        class Response(io.BytesIO):
            headers = {}
            status = 200
            def geturl(self): return URL
        class Opener:
            def open(self, request, timeout): return Response(b'x' * 11)
        with self.assertRaises(ValueError):
            self.m.fetch_html(URL, opener=Opener(), max_bytes=10)

    def test_prepare_preserves_raw_observation_and_uses_own_summary(self):
        rows = [self.record(18, 439), self.record(16, 420), self.record()]
        original = copy.deepcopy(rows)
        calls = []
        def fetch(url):
            calls.append(url)
            return '<table><tr><th>제목</th><td>명시된 소식</td></tr></table>'
        result = self.m.prepare_news(rows, fetcher=fetch, delay_seconds=0)
        self.assertEqual(len(calls), 3)
        self.assertEqual(rows, original)
        self.assertTrue(result['metadata_only'])
        for item, raw in zip(result['records'], rows):
            self.assertEqual(item['raw_observation'], raw)
            self.assertEqual(item['summary'], '공식 위액트 사이트에서 명시된 소식 소식을 확인할 수 있습니다.')
            self.assertIsNone(item['publication_date'])
            self.assertNotIn('관찰 표본', item['body_text'])


if __name__ == '__main__':
    unittest.main()
