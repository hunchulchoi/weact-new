"""Single plain URL paste proof; in-memory prototype and synthetic clipboard/IME only."""
import json
import os
from pathlib import Path
import time
import sys
import unittest
from urllib.parse import urlsplit
from tests.test_next_cms_link_card_browser import prototype_origin

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get('WEACT_NEXT_CMS_TEST_URL')
ENABLED = bool(BASE and os.environ.get('WEACT_NEXT_CMS_LINK_CARD_PASTE_BROWSER_ALLOW') == '1')


class PasteBrowserProtocol(unittest.TestCase):
    def test_exact_loopback_required(self):
        self.assertEqual(prototype_origin('http://127.0.0.1:18082'), ('http', '127.0.0.1', 18082))
        for url in ('https://weact-new.devfor.link', 'http://127.0.0.1:18082/prototype', 'http://127.0.0.1:18082?fixture=1'):
            with self.assertRaises(AssertionError):
                prototype_origin(url)


@unittest.skipUnless(ENABLED, 'Explicit loopback prototype URL-paste browser opt-in required')
class LinkCardPasteBrowser(unittest.TestCase):
    def test_single_url_roundtrip_and_fallback(self):
        from playwright.sync_api import sync_playwright
        origin = prototype_origin(BASE)
        started = time.monotonic()
        proof = {'result': 'FAIL', 'prototypeOnly': True, 'nativeClipboardVerified': False,
                 'nativeOsImeVerified': False, 'dbWrites': 0, 's3Writes': 0, 'views': []}
        self.phase = 'launch'
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        page = context.new_page()
                        errors, remote = [], []

                        def route_request(route):
                            parsed = urlsplit(route.request.url)
                            if parsed.scheme not in ('data', 'blob', 'about') and (parsed.scheme, parsed.hostname, parsed.port) != origin:
                                remote.append(True)
                                route.abort()
                            else:
                                route.continue_()

                        page.route('**/*', route_request)
                        page.on('pageerror', lambda _: errors.append(True))
                        page.on('console', lambda m: errors.append(True) if m.type == 'error' else None)
                        page.on('dialog', lambda d: d.accept())
                        self.phase = f'{width}:open'
                        self.assertEqual(page.goto(BASE + '/prototype').status, 200)
                        self.assertIn('실제 자료는 연결되지 않았습니다', page.locator('.prototype-note').inner_text())
                        page.get_by_label('제목 검색', exact=True).fill('구조 현장')
                        page.get_by_role('button', name='수정', exact=True).click()
                        editor = page.locator('.ProseMirror')
                        editor.wait_for()
                        saved_title = f'URL 붙여넣기 검증 예시 {width}'
                        page.get_by_label('제목', exact=True).fill(saved_title)

                        def clear_body():
                            editor.focus()
                            editor.press('Meta+a' if sys.platform == 'darwin' else 'Control+a')
                            editor.press('Backspace')
                            self.assertEqual(editor.locator('aside[data-weact-link-card]').count(), 0)

                        def paste(text, html=None):
                            editor.evaluate('''(element, value) => {
                                element.focus();
                                const data = new DataTransfer();
                                data.setData('text/plain', value.text);
                                if (value.html !== null) data.setData('text/html', value.html);
                                element.dispatchEvent(new ClipboardEvent('paste', {bubbles:true, cancelable:true, clipboardData:data}));
                            }''', {'text': text, 'html': html})

                        self.phase = f'{width}:paste'
                        clear_body()
                        page.get_by_role('button', name='굵게', exact=True).click()
                        youtube = 'https://www.youtube.com/watch?v=AbCdEfGhI_1'
                        paste('https://youtu.be/AbCdEfGhI_1?t=5')
                        card = editor.locator('aside[data-weact-link-card="1"]')
                        self.assertEqual(card.count(), 1)
                        self.assertEqual(card.locator(':scope > a').get_attribute('href'), youtube)
                        self.assertEqual(card.locator('strong').inner_text(), youtube)
                        self.assertEqual(card.locator('span').inner_text(), 'www.youtube.com')
                        editor.press('End')
                        editor.press('Enter')
                        editor.press('End')
                        editor.type('이어 쓰기 검증')
                        self.assertIn('이어 쓰기 검증', editor.inner_text())
                        self.assertEqual(editor.locator('p strong').filter(has_text='이어 쓰기 검증').count(), 1)
                        self.assertEqual(card.count(), 1)
                        editor.press('End')
                        editor.press('Enter')
                        news = 'https://weactkorea.org/news?a=1&b=2'
                        paste(news)
                        self.assertEqual(card.count(), 2)
                        self.assertEqual(card.last.locator('strong').inner_text(), news)
                        self.assertEqual(card.last.locator(':scope > a').get_attribute('href'), news)
                        page.get_by_role('button', name='임시 저장', exact=True).click()
                        page.get_by_role('status').filter(has_text='임시 저장했습니다.').wait_for()
                        page.get_by_role('button', name='목록으로', exact=True).click()
                        page.get_by_label('제목 검색', exact=True).fill(saved_title)
                        page.get_by_role('button', name='수정', exact=True).click()
                        editor.wait_for()
                        self.assertEqual(card.count(), 2)
                        self.assertEqual(card.first.locator('strong').inner_text(), youtube)
                        self.assertEqual(card.last.locator('strong').inner_text(), news)
                        self.assertIn('이어 쓰기 검증', editor.inner_text())
                        self.assertEqual(editor.locator('p strong').filter(has_text='이어 쓰기 검증').count(), 1)

                        self.phase = f'{width}:fallback'
                        fallback_cases = [
                            ('앞뒤 문장 https://weactkorea.org/news', None),
                            ('https://weactkorea.org/news\n다음 줄', None),
                            ('https://127.0.0.1/', None),
                            ('https://weactkorea.org:443/news', None),
                            ('https://weactkorea.org/' + 'x' * 301, None),
                            ('https://weactkorea.org/news', '<p><strong>원본 서식 유지</strong></p>'),
                        ]
                        for index, (text, html) in enumerate(fallback_cases):
                            self.phase = f'{width}:fallback:{index}'
                            clear_body()
                            paste(text, html)
                            self.assertEqual(card.count(), 0)
                            if html is not None:
                                self.assertEqual(editor.locator('strong').inner_text(), '원본 서식 유지')
                            else:
                                self.assertEqual([line for line in editor.inner_text().splitlines() if line], text.splitlines())
                                self.assertEqual(editor.locator('a').count(), 0, 'Fallback plain text must not gain unsupported automatic links')

                        self.phase = f'{width}:nonempty'
                        editor.fill('원래 본문 ')
                        editor.press('End')
                        paste('https://weactkorea.org/news')
                        self.assertEqual(card.count(), 0)
                        self.assertIn('원래 본문', editor.inner_text())
                        self.assertIn('https://weactkorea.org/news', editor.inner_text())
                        self.assertEqual(editor.locator('a').count(), 0)

                        self.phase = f'{width}:composition'
                        clear_body()
                        title = page.get_by_label('제목', exact=True)
                        title.dispatch_event('compositionstart', {'data': '한'})
                        paste('https://weactkorea.org/news')
                        self.assertEqual(card.count(), 0)
                        self.assertIn('https://weactkorea.org/news', editor.inner_text())
                        title.dispatch_event('compositionend', {'data': '한'})
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth > innerWidth'))
                        self.assertEqual(remote, [])
                        self.assertEqual(errors, [])
                        proof['views'].append({'width': width, 'autoCards': 2, 'saves': 1, 'reopens': 1,
                                               'fallbackCases': len(fallback_cases), 'nonemptyPreserved': True, 'followingBoldPreserved': True,
                                               'compositionFallback': True, 'remoteRequests': 0,
                                               'browserErrors': 0, 'horizontalOverflow': False})
                    finally:
                        context.close()
                proof['result'] = 'PASS'
            except Exception:
                proof['failurePhase'] = self.phase
                raise
            finally:
                browser.close()
                proof['elapsedSeconds'] = round(time.monotonic() - started, 3)
                artifact = ROOT / 'artifacts/next-cms-link-card-paste-browser-proof.txt'
                artifact.write_text(json.dumps(proof, ensure_ascii=False, indent=2) + '\n')
                artifact.chmod(0o600)


if __name__ == '__main__':
    unittest.main()
