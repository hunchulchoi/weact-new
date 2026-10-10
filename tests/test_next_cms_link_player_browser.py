"""Explicit synthetic YouTube player proof in the loopback, memory-only prototype.

The one approved embed URL is intercepted with synthetic HTML. This verifies
iframe lifecycle and layout, not real YouTube playback or authenticated BFF flows.
"""
import json
import os
from pathlib import Path
import sys
import time
import unittest
from urllib.parse import urlsplit
from tests.test_next_cms_link_card_browser import prototype_origin

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get('WEACT_NEXT_CMS_TEST_URL')
ENABLED = bool(BASE and os.environ.get('WEACT_NEXT_CMS_LINK_CARD_BROWSER_ALLOW') == '1')
VIDEO = 'https://www.youtube.com/watch?v=abcdefghijk'
EMBED = 'https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=0&playsinline=1&rel=0'
WIRE = ('<aside data-weact-link-card="1"><a href="' + VIDEO + '"><strong>구조영상</strong>'
        '<span>www.youtube.com</span></a></aside><p></p>')


@unittest.skipUnless(ENABLED, 'Explicit root-ready loopback player browser opt-in required')
class LinkPlayerBrowser(unittest.TestCase):
    def test_explicit_player_close_and_static_save_reopen(self):
        from playwright.sync_api import sync_playwright
        origin = prototype_origin(BASE)
        proof = {'result': 'FAIL', 'prototypeOnly': True, 'bffAuth': False,
                 'syntheticHtmlClipboard': True, 'syntheticIframeResponse': True,
                 'actualYouTubePlaybackVerified': False, 'dbWrites': 0, 's3Writes': 0, 'views': []}
        started = time.monotonic()
        phase = 'LAUNCH'
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    phase = f'{width}:OPEN'
                    context = browser.new_context(viewport={'width': width, 'height': 1000}, device_scale_factor=1)
                    try:
                        page = context.new_page()
                        page.set_default_timeout(10000)
                        errors, forbidden, metadata, embeds = [], [], [], []

                        def route_request(route):
                            parsed = urlsplit(route.request.url)
                            if route.request.url == EMBED:
                                embeds.append(True)
                                route.fulfill(status=200, content_type='text/html', body='<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body><p>합성 프레임 화면</p></body></html>')
                                return
                            if parsed.path in ('/api/cms/link-metadata', '/api/cms/link-thumbnail'):
                                metadata.append(True)
                            if parsed.scheme not in ('about', 'blob', 'data') and (parsed.scheme, parsed.hostname, parsed.port) != origin:
                                forbidden.append(True)
                                route.abort()
                            else:
                                route.continue_()

                        page.route('**/*', route_request)
                        page.on('pageerror', lambda _: errors.append(True))
                        page.on('console', lambda message: errors.append(True) if message.type == 'error' else None)
                        page.on('dialog', lambda dialog: dialog.accept())
                        self.assertEqual(page.goto(BASE.rstrip('/') + '/prototype').status, 200)
                        self.assertIn('실제 자료는 연결되지 않았습니다', page.locator('.prototype-note').inner_text())
                        page.get_by_label('제목 검색', exact=True).fill('구조 현장')
                        page.get_by_role('button', name='수정', exact=True).click()
                        editor = page.locator('.ProseMirror')
                        editor.wait_for()
                        saved_title = f'동영상 노드뷰 검증 예시 {width}'
                        page.get_by_label('제목', exact=True).fill(saved_title)
                        editor.focus()
                        editor.press('Meta+a' if sys.platform == 'darwin' else 'Control+a')
                        editor.press('Backspace')
                        editor.evaluate('''(dom, html) => {
                          const data = new DataTransfer(); data.setData('text/html', html);
                          dom.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data,bubbles:true,cancelable:true}));
                        }''', WIRE)
                        card = editor.locator('aside[data-weact-link-card="1"]')
                        self.assertEqual(card.count(), 1)
                        self.assertEqual(card.locator('strong').inner_text(), '구조영상')
                        self.assertEqual(card.locator(':scope > a').get_attribute('href'), VIDEO)
                        self.assertEqual(page.locator('iframe').count(), 0)
                        self.assertEqual((embeds, forbidden, metadata), ([], [], []))

                        phase = f'{width}:PLAY'
                        play = card.get_by_role('button', name='동영상 보기', exact=True)
                        play.wait_for(state='visible')
                        play.click()
                        frame = card.locator('iframe')
                        frame.wait_for()
                        page.frame_locator('aside[data-weact-link-card="1"] iframe').get_by_text('합성 프레임 화면', exact=True).wait_for()
                        self.assertEqual(len(embeds), 1, 'Embed request must start only after explicit click')
                        self.assertEqual(frame.get_attribute('src'), EMBED)
                        self.assertNotIn('autoplay', (frame.get_attribute('allow') or '').lower())
                        self.assertEqual(frame.get_attribute('referrerpolicy'), 'strict-origin-when-cross-origin')
                        self.assertEqual(page.locator('iframe').count(), 1)
                        frame_box, card_box = frame.bounding_box(), card.bounding_box()
                        self.assertIsNotNone(frame_box)
                        self.assertIsNotNone(card_box)
                        self.assertGreaterEqual(frame_box['width'], 200)
                        self.assertGreaterEqual(frame_box['height'], 200)
                        available_width = card.evaluate('node => {const css=getComputedStyle(node);return node.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)}')
                        self.assertGreaterEqual(frame_box['width'], available_width - 1, 'Player must span the full card row inside its padding')
                        self.assertGreaterEqual(frame_box['x'], -1)
                        self.assertLessEqual(frame_box['x'] + frame_box['width'], width + 1)
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth > innerWidth'))

                        phase = f'{width}:CLOSE'
                        card.get_by_role('button', name='동영상 닫기', exact=True).click()
                        self.assertEqual(page.locator('iframe').count(), 0)
                        self.assertTrue(play.evaluate('node => node === document.activeElement'), 'Close must restore focus to play control')
                        self.assertEqual(len(embeds), 1)

                        phase = f'{width}:SAVE_OPEN_PLAYER'
                        play.click()
                        page.frame_locator('aside[data-weact-link-card="1"] iframe').get_by_text('합성 프레임 화면', exact=True).wait_for()
                        self.assertEqual(len(embeds), 2)
                        # Native node serialization must omit the live runtime player controls.
                        card.locator('strong').click()
                        copied = editor.evaluate('''dom => {
                          const data = new DataTransfer();
                          dom.dispatchEvent(new ClipboardEvent('copy', {clipboardData:data,bubbles:true,cancelable:true}));
                          return data.getData('text/html');
                        }''')
                        self.assertIn('data-weact-link-card="1"', copied)
                        self.assertIn('구조영상', copied)
                        self.assertIn(VIDEO, copied)
                        self.assertNotIn('<iframe', copied)
                        self.assertNotIn('<button', copied)
                        self.assertNotIn('youtube-nocookie', copied)
                        page.get_by_role('button', name='임시 저장', exact=True).click()
                        page.get_by_role('status').filter(has_text='임시 저장했습니다.').wait_for()
                        page.get_by_role('button', name='목록으로', exact=True).click()
                        page.get_by_label('제목 검색', exact=True).fill(saved_title)
                        page.get_by_role('button', name='수정', exact=True).click()
                        editor.wait_for()
                        phase = f'{width}:REOPEN'
                        self.assertEqual(card.count(), 1)
                        self.assertEqual(card.locator('strong').inner_text(), '구조영상')
                        self.assertEqual(card.locator(':scope > a').get_attribute('href'), VIDEO)
                        self.assertEqual(card.locator(':scope > a > span').inner_text(), 'www.youtube.com')
                        self.assertEqual(page.locator('iframe').count(), 0)
                        self.assertEqual(card.get_by_role('button', name='동영상 보기', exact=True).count(), 1)
                        self.assertFalse(card.get_by_role('button', name='동영상 닫기', exact=True).is_visible())
                        self.assertEqual(len(embeds), 2, 'Save/reopen must not reload the transient iframe')
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth > innerWidth'))
                        self.assertEqual((errors, forbidden, metadata), ([], [], []))
                        proof['views'].append({'width': width, 'initialIframes': 0, 'explicitEmbedLoads': 2,
                                               'syntheticIframeLoads': 2, 'autoplay': False, 'autoplayPermission': False,
                                               'fullRowPlayer': True, 'minimumPlayerSize': 200, 'focusRestored': True,
                                               'staticSerialization': True, 'staticReopen': True, 'prototypeSaves': 1,
                                               'metadataRequests': 0, 'forbiddenRemoteRequests': 0,
                                               'browserErrors': 0, 'horizontalOverflow': False})
                    finally:
                        context.close()
                proof['result'] = 'PASS'
            except Exception:
                proof['failurePhase'] = phase
                raise
            finally:
                browser.close()
                proof['elapsedSeconds'] = round(time.monotonic() - started, 3)
                artifact = ROOT / 'artifacts' / 'next-cms-cp76-player-browser-proof.json'
                artifact.write_text(json.dumps(proof, ensure_ascii=False, indent=2) + '\n')
                artifact.chmod(0o600)


if __name__ == '__main__':
    unittest.main(verbosity=2)
