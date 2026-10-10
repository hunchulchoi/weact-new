"""Synthetic public CMS cards, local assets and intercepted iframe; no WP/DB/S3."""
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import html
import json
import os
from pathlib import Path
import struct
import threading
import time
import unittest
from urllib.parse import urlsplit
import zlib

ROOT = Path(__file__).resolve().parents[1]
THEME = ROOT / 'wp-content/themes/weact'
VIDEO_ID = 'AbCdEfGhI_1'
PLAYER = f'https://www.youtube-nocookie.com/embed/{VIDEO_ID}?autoplay=0&playsinline=1&rel=0'
MEDIA = '/wp-json/weact/v1/cms-media/42/81/12345678-1234-4234-8234-123456789abc/v1/' + 'a' * 64 + '/detail_960.webp'
TITLE = ('구조 동물과 함께하는 현장 이야기 🐶 ' * 9).strip()


def png():
    def chunk(name, data):
        return struct.pack('!I', len(data)) + name + data + struct.pack('!I', zlib.crc32(name + data))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 20, 10, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress((b'\0' + b'\x18\x68\x72' * 20) * 10)) + chunk(b'IEND', b''))


def fixture():
    anchor = ('<a href="https://www.youtube.com/watch?v=' + VIDEO_ID + '" rel="noopener noreferrer">'
              '<strong>' + html.escape(TITLE) + '</strong><span>www.youtube.com</span></a>')
    thumb = ('<figure class="wp-block-image"><img src="' + MEDIA + '" alt="검사용 합성 사진" '
             'class="wp-image-81" width="320" height="180"><figcaption></figcaption></figure>')
    return ('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" '
            'content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head>'
            '<body><main style="max-width:960px;margin:auto;padding:16px"><div class="cms-body">'
            '<aside class="weact-link-card">' + anchor + '</aside>'
            '<aside class="weact-link-card" data-fetched-at="2026-10-10T06:00:00.123Z">' + anchor + '</aside>'
            '<aside class="weact-link-card" data-fetched-at="2026-10-10T06:00:00.123Z">' + thumb + anchor + '</aside>'
            '</div></main><script src="/assets/link-player.js" defer></script></body></html>').encode()


class LinkPlayerAssetContract(unittest.TestCase):
    def test_local_public_script_is_content_versioned(self):
        template = (THEME / 'template.php').read_text()
        versions = (THEME / 'asset-versions.php').read_text()
        self.assertIn("'assets/link-player.js'", versions)
        self.assertIn("isset($assetVersions['assets/link-player.js'])", template)
        self.assertIn("/link-player.js?v=<?= $e($assetVersions['assets/link-player.js']) ?>", template)
        self.assertNotIn('youtube.com/iframe_api', template)


@unittest.skipUnless(os.environ.get('WEACT_LINK_PLAYER_BROWSER_ALLOW') == '1', 'Synthetic loopback browser opt-in required')
class LinkPlayerBrowser(unittest.TestCase):
    def test_click_close_keyboard_and_responsive_public_cards(self):
        from playwright.sync_api import sync_playwright
        assets = {'/': ('text/html; charset=utf-8', fixture()),
                  '/style.css': ('text/css', (THEME / 'style.css').read_bytes()),
                  '/assets/link-player.js': ('application/javascript', (THEME / 'assets/link-player.js').read_bytes()),
                  MEDIA: ('image/png', png())}

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                asset = assets.get(urlsplit(self.path).path)
                self.send_response(200 if asset else 404)
                if asset:
                    self.send_header('Content-Type', asset[0]); self.send_header('Content-Length', str(len(asset[1])))
                self.end_headers()
                if asset:
                    self.wfile.write(asset[1])

            def log_message(self, *_):
                pass

        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
        base = 'http://127.0.0.1:' + str(server.server_port)
        started = time.monotonic(); rows = []
        proof = {'result': 'FAIL', 'syntheticPublicOnly': True, 'dbWrites': 0, 's3Writes': 0,
                 'externalConnections': 0, 'playableVideoVerified': False, 'views': rows}
        phase = 'launch'
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch()
                try:
                    for width in (375, 1440):
                        phase = str(width) + ':initial'
                        context = browser.new_context(viewport={'width': width, 'height': 900}, device_scale_factor=1)
                        try:
                            page = context.new_page(); external = []; unexpected = []; errors = []

                            def route(request):
                                if request.request.url.startswith(base + '/'):
                                    request.continue_()
                                elif request.request.url == PLAYER:
                                    external.append(True)
                                    request.fulfill(status=200, content_type='text/html', body='<!doctype html><title>synthetic intercepted iframe</title>')
                                else:
                                    unexpected.append(True); request.abort()

                            page.route('**/*', route)
                            page.on('pageerror', lambda _: errors.append(True))
                            page.goto(base, wait_until='networkidle')
                            self.assertEqual(page.get_by_role('button', name='동영상 보기', exact=True).count(), 3)
                            self.assertEqual(page.locator('iframe').count(), 0)
                            self.assertEqual(len(external), 0)
                            self.assertEqual(len(unexpected), 0)
                            self.assertEqual(page.locator('script[src*=youtube],link[rel=preconnect]').count(), 0)
                            self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), width)
                            photo = page.locator('aside figure img'); photo.evaluate('e=>e.decode()')
                            self.assertGreater(photo.evaluate('e=>e.naturalWidth'), 0)
                            box = photo.bounding_box()
                            self.assertAlmostEqual(box['width'], 96 if width == 375 else 160, delta=1)
                            self.assertAlmostEqual(box['height'], 72 if width == 375 else 100, delta=1)

                            for index in range(3):
                                phase = str(width) + ':card' + str(index)
                                card = page.locator('aside').nth(index)
                                button = card.get_by_role('button', name='동영상 보기', exact=True)
                                self.assertEqual(card.locator('.weact-video-controls button').nth(1).evaluate('e=>getComputedStyle(e).display'), 'none')
                                button.focus(); page.keyboard.press('Enter')
                                frame = card.locator('iframe'); frame.wait_for()
                                page.wait_for_function('(expected)=>document.querySelectorAll("iframe").length===expected', arg=1)
                                frame_box = frame.bounding_box()
                                self.assertGreaterEqual(frame_box['height'], 200)
                                self.assertGreaterEqual(frame_box['width'], 200)
                                self.assertLessEqual(frame_box['x'] + frame_box['width'], width)
                                self.assertEqual(frame.get_attribute('src'), PLAYER)
                                self.assertEqual(frame.get_attribute('allow'), 'encrypted-media; picture-in-picture; fullscreen')
                                self.assertEqual(frame.get_attribute('sandbox'), 'allow-scripts allow-same-origin allow-presentation')
                                self.assertEqual(frame.get_attribute('referrerpolicy'), 'strict-origin-when-cross-origin')
                                self.assertEqual(frame.get_attribute('title'), '유튜브 동영상: ' + TITLE)
                                button.click(); self.assertEqual(card.locator('iframe').count(), 1)
                                close = card.get_by_role('button', name='동영상 닫기', exact=True)
                                close.focus(); page.keyboard.press('Space')
                                self.assertEqual(card.locator('iframe').count(), 0)
                                self.assertTrue(button.evaluate('e=>e===document.activeElement'))
                                self.assertEqual(card.locator('.weact-video-controls button').nth(1).evaluate('e=>getComputedStyle(e).display'), 'none')
                                self.assertEqual(card.locator('a').get_attribute('href'), 'https://www.youtube.com/watch?v=' + VIDEO_ID)
                            self.assertEqual(len(external), 3)
                            self.assertEqual(len(unexpected), 0)
                            self.assertEqual(errors, [])
                            self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), width)
                            rows.append({'width': width, 'cards': 3, 'initialExternalRequests': 0,
                                         'clickedIframeRequests': 3, 'closedIframeCount': 0,
                                         'noOverflow': True, 'focusRestored': True})
                        finally:
                            context.close()
                finally:
                    browser.close()
            proof['result'] = 'PASS'
        except Exception:
            proof['failurePhase'] = phase
            raise AssertionError('Synthetic public player proof failed: ' + phase) from None
        finally:
            server.shutdown(); server.server_close(); thread.join(timeout=5)
            proof['elapsedSeconds'] = round(time.monotonic() - started, 3)
            proof['scriptSha256'] = hashlib.sha256(assets['/assets/link-player.js'][1]).hexdigest()
            folder = ROOT / 'artifacts'; folder.mkdir(exist_ok=True)
            (folder / 'cp76-public-player-browser.json').write_text(json.dumps(proof, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    unittest.main()
