import http.client
import html as html_module
import os
import pathlib
import re
import subprocess
import unittest
import uuid
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parents[1]


class HtmlCacheGalleryTests(unittest.TestCase):
    def run_php(self, mode):
        result = subprocess.run(['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
            'run', '--rm', '-T', '--no-deps', '-v', f'{ROOT}:/workspace:ro', '-e', 'WEACT_STAGE_TEST_ALLOW=1',
            '-e', 'WEACT_TEST_RUN_ID=' + self.run_id, '-e', 'WEACT_TEST_MODE=' + mode,
            'wpcli', 'eval-file', '/workspace/tests/php/html-cache-gallery.php'],
            cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        return result.stdout

    def get(self, path):
        c = http.client.HTTPConnection('127.0.0.1', 18080, timeout=15)
        try:
            c.request('GET', path, headers={'Host': 'localhost:18080'})
            r = c.getresponse()
            return r.status, dict(r.getheaders()), r.read().decode('utf-8', 'replace')
        finally:
            c.close()

    def test_adoption_and_rights_invalidate_warmed_detail_og(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Explicit stage opt-in required')
        self.run_id = str(uuid.uuid4())
        try:
            markers = dict(re.findall(r'WEACT_TEST_(\w+)=([a-f0-9-]{36})', self.run_php('setup')))
            path = '/?animal=' + markers['ANIMAL']
            status, headers, html = self.get(path)
            self.assertEqual(status, 200)
            self.assertEqual(headers.get('X-Weact-HTML-Cache'), 'MISS')
            self.assertIn('id="apply-adoption"', html)
            self.assertIn('property="og:image"', html)
            self.assertEqual(self.get(path)[1].get('X-Weact-HTML-Cache'), 'HIT')
            self.run_php('adopt')
            status, headers, html = self.get(path)
            self.assertEqual(status, 200)
            self.assertEqual(headers.get('X-Weact-HTML-Cache'), 'MISS')
            self.assertNotIn('id="apply-adoption"', html)
            self.assertIn('가족을 만났어요', html)
            old_photo = html_module.unescape(re.search(r'property="og:image" content="([^"]+)"', html).group(1))
            parsed = urllib.parse.urlparse(old_photo)
            self.assertIn(parsed.hostname, ('localhost', '127.0.0.1'))
            old_path = parsed.path + ('?' + parsed.query if parsed.query else '')
            self.assertEqual(self.get(path)[1].get('X-Weact-HTML-Cache'), 'HIT')
            self.run_php('revoke')
            status, headers, html = self.get(path)
            self.assertEqual(status, 200)
            self.assertEqual(headers.get('X-Weact-HTML-Cache'), 'MISS')
            self.assertIn('no-store', headers.get('Cache-Control', ''))
            self.assertNotIn('property="og:image"', html)
            self.assertNotIn(markers['ASSET'], html)
            self.assertEqual(self.get(old_path)[0], 404)
        finally:
            self.run_php('cleanup')
