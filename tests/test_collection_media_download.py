"""Offline contract tests for the public collection photo downloader."""
import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

MODULE_PATH = Path(__file__).resolve().parents[1] / 'scripts/migration/download_collection_media.py'
JPG = b'\xff\xd8\xff\xe0' + b'photo-data'
URL = 'https://weactkorea.org/base/img/adopt/Puchi_00.jpg'

class DownloadTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('download_collection_media', MODULE_PATH)
        cls.m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.m)

    def test_allowed_url(self):
        self.assertEqual(self.m.validate_url(URL), URL)

    def test_denies_unsafe_urls(self):
        for url in [URL.replace('https:', 'http:'), URL.replace('weactkorea.org', 'evil.test'),
                    URL.replace('weactkorea.org', 'weactkorea.org.evil.test'),
                    URL.replace('weactkorea.org', 'user@weactkorea.org'),
                    URL.replace('weactkorea.org', 'weactkorea.org:443'),
                    URL + '?x=1', URL + '#x', URL + '?', URL + '#',
                    URL.replace('Puchi_00.jpg', '../Puchi_00.jpg'),
                    URL.replace('Puchi_00.jpg', '%2e%2e/Puchi_00.jpg'),
                    URL.replace('Puchi_00.jpg', '%252e%252e/Puchi_00.jpg'),
                    URL.replace('Puchi_00.jpg', 'a%2fb.jpg'),
                    URL.replace('/adopt/', '/icons/'), URL.replace('.jpg', '.svg'),
                    URL.replace('Puchi_00.jpg', 'Puchi\\00.jpg'), URL + '\n']:
            with self.subTest(url=url), self.assertRaises(ValueError):
                self.m.validate_url(url)

    def test_redirect_handler_validates_destination(self):
        from urllib.request import Request
        handler = self.m.RestrictedRedirectHandler()
        with self.assertRaises(ValueError):
            handler.redirect_request(Request(URL), None, 302, 'Found', {}, 'https://evil.test/a.jpg')
        with patch.object(self.m.time, 'sleep') as sleep:
            self.assertEqual(handler.redirect_request(Request(URL), None, 302, 'Found', {}, URL).full_url, URL)
            sleep.assert_called_once_with(0.2)

    def test_magic_mime(self):
        self.assertEqual(self.m.sniff_mime(JPG), 'image/jpeg')
        self.assertEqual(self.m.sniff_mime(b'\x89PNG\r\n\x1a\nxx'), 'image/png')
        self.assertEqual(self.m.sniff_mime(b'RIFF\x04\x00\x00\x00WEBPxx'), 'image/webp')
        for body in [b'<html>', b'GIF89a', b'RIFFxxxxxxxxBAD!']:
            with self.assertRaises(ValueError): self.m.sniff_mime(body)

    def test_reads_bounded_response(self):
        import io
        class Response(io.BytesIO):
            def geturl(self): return URL
        class Opener:
            def open(self, request, timeout): return Response(JPG)
        self.assertEqual(self.m.fetch_photo(URL, Opener(), 100), JPG)
        with self.assertRaises(ValueError): self.m.fetch_photo(URL, Opener(), 4)

    def test_response_final_url_is_validated(self):
        import io
        class Response(io.BytesIO):
            def geturl(self): return 'https://evil.test/a.jpg'
        class Opener:
            def open(self, request, timeout): return Response(JPG)
        with self.assertRaises(ValueError): self.m.fetch_photo(URL, Opener())

    def test_manifest_dedup_cache_errors_and_determinism(self):
        data = {'records': [{'source_key': 'board:11:596', 'animal': {'public_id': 'abc'},
                            'gallery_urls': [URL, URL, URL.replace('Puchi', 'Second'), 'https://evil.test/a.jpg']}]}
        calls = []
        def fetch(url):
            calls.append(url)
            if 'Second' in url: raise OSError('unavailable')
            return JPG
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            with patch.object(self.m.time, 'sleep') as sleep:
                first = self.m.download_collection(data, root, fetcher=fetch, retries=2)
                self.assertEqual(len(first['records'][0]['photos']), 1)
                self.assertEqual(len(first['records'][0]['errors']), 2)
                self.assertEqual(first['records'][0]['public_id'], 'abc')
                self.assertEqual(len(calls), 4)
                self.assertTrue(all(c.args[0] >= 0.2 for c in sleep.call_args_list))
                item = first['records'][0]['photos'][0]
                self.assertEqual(item['sha256'], hashlib.sha256(JPG).hexdigest())
                self.assertEqual((root / item['path']).read_bytes(), JPG)
                before = (root / 'artifacts/collection-media/manifest.json').read_bytes()
                calls.clear()
                second = self.m.download_collection(data, root, fetcher=fetch, retries=2)
                self.assertEqual(first, second)
                self.assertEqual(before, (root / 'artifacts/collection-media/manifest.json').read_bytes())
                self.assertNotIn(URL, calls)
                (root / item['path']).write_bytes(b'corrupt')
                calls.clear()
                third = self.m.download_collection(data, root, fetcher=fetch, retries=0)
                self.assertEqual(len(third['records'][0]['photos']), 0)
                self.assertNotIn(URL, calls)
                self.assertEqual((root / item['path']).read_bytes(), b'corrupt')

    def test_cache_receipt_type_tampering_is_reported_without_refetch(self):
        data = [{'source_key': 'a', 'public_id': 'id', 'gallery_urls': [URL]}]
        with tempfile.TemporaryDirectory() as td, patch.object(self.m.time, 'sleep'):
            root = Path(td)
            self.m.download_collection(data, root, fetcher=lambda u: JPG)
            receipt = root / 'artifacts/collection-media' / (hashlib.sha256(URL.encode()).hexdigest() + '.json')
            receipt.write_text('[]')
            def forbidden_fetch(url):
                self.fail('Tampered cache must never be overwritten')
            result = self.m.download_collection(data, root, fetcher=forbidden_fetch)
            self.assertEqual(len(result['records'][0]['photos']), 0)
            self.assertEqual(len(result['records'][0]['errors']), 1)

    def test_maximum_forty_unique_photos(self):
        data = [{'source_key': 'a', 'public_id': 'id', 'gallery_urls': [URL.replace('Puchi_00', f'p{i}') for i in range(45)]}]
        with tempfile.TemporaryDirectory() as td, patch.object(self.m.time, 'sleep'):
            result = self.m.download_collection(data, Path(td), fetcher=lambda u: JPG)
            self.assertEqual(len(result['records'][0]['photos']), 40)
            self.assertEqual(len(result['records'][0]['errors']), 5)

    def test_prewarm_uses_distinct_output_manifest(self):
        data = [{'source_key': 'a', 'public_id': 'prewarm', 'gallery_urls': [URL]}]
        with tempfile.TemporaryDirectory() as td, patch.object(self.m.time, 'sleep'):
            root = Path(td)
            result = self.m.download_collection(data, root, fetcher=lambda u: JPG,
                                                manifest_name='prewarm-manifest.json')
            self.assertFalse((root / 'artifacts/collection-media/manifest.json').exists())
            self.assertEqual(json.loads((root / 'artifacts/collection-media/prewarm-manifest.json').read_text()), result)
            with self.assertRaises(ValueError):
                self.m.download_collection(data, root, manifest_name='../escape.json')

    def test_rejects_non_records_and_negative_limits(self):
        with tempfile.TemporaryDirectory() as td:
            for bad in [None, {}, {'records': 'bad'}]:
                with self.assertRaises(ValueError): self.m.download_collection(bad, Path(td))
            with self.assertRaises(ValueError): self.m.download_collection([], Path(td), retries=-1)
            with self.assertRaises(ValueError): self.m.download_collection([], Path(td), rate_seconds=0.01)

if __name__ == '__main__': unittest.main()
