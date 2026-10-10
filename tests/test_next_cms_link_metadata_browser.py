"""Metadata remains optional in the in-memory prototype; no native account or write path."""
import json
import os
from pathlib import Path
import sys
import unittest
from urllib.parse import urlsplit
from tests.test_next_cms_link_card_browser import prototype_origin

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get('WEACT_NEXT_CMS_TEST_URL')
ENABLED = bool(BASE and os.environ.get('WEACT_NEXT_CMS_LINK_METADATA_BROWSER_ALLOW') == '1')


class MetadataBrowserProtocol(unittest.TestCase):
    def test_exact_loopback_required(self):
        self.assertEqual(prototype_origin('http://127.0.0.1:18082'), ('http', '127.0.0.1', 18082))
        for url in ('https://weact-new.devfor.link', 'http://127.0.0.1:18082/prototype', 'http://127.0.0.1:18082?fixture=1'):
            with self.assertRaises(AssertionError):
                prototype_origin(url)


@unittest.skipUnless(ENABLED, 'Explicit loopback metadata browser opt-in required')
class OptionalMetadataBrowser(unittest.TestCase):
    def test_hidden_lookup_and_no_metadata_network_without_callback(self):
        from playwright.sync_api import sync_playwright
        origin = prototype_origin(BASE)
        proof = {'result': 'FAIL', 'prototypeOnly': True, 'nativeClipboardVerified': False,
                 'nativeOsImeVerified': False, 'dbWrites': 0, 's3Writes': 0, 'views': []}
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        page = context.new_page()
                        errors, remote, metadata = [], [], []

                        def route_request(route):
                            parsed = urlsplit(route.request.url)
                            if parsed.path == '/api/cms/link-metadata':
                                metadata.append(True)
                            if parsed.scheme not in ('data', 'blob', 'about') and (parsed.scheme, parsed.hostname, parsed.port) != origin:
                                remote.append(True)
                                route.abort()
                            else:
                                route.continue_()

                        page.route('**/*', route_request)
                        page.on('pageerror', lambda _: errors.append(True))
                        page.on('console', lambda m: errors.append(True) if m.type == 'error' else None)
                        page.on('dialog', lambda d: d.accept())
                        self.assertEqual(page.goto(BASE + '/prototype').status, 200)
                        self.assertIn('실제 자료는 연결되지 않았습니다', page.locator('.prototype-note').inner_text())
                        page.get_by_label('제목 검색', exact=True).fill('구조 현장')
                        page.get_by_role('button', name='수정', exact=True).click()
                        editor = page.locator('.ProseMirror')
                        editor.wait_for()
                        page.get_by_label('제목', exact=True).fill(f'메타데이터 선택 검증 예시 {width}')
                        editor.focus()
                        editor.press('Meta+a' if sys.platform == 'darwin' else 'Control+a')
                        editor.press('Backspace')
                        editor.evaluate("""dom => {
                          const data = new DataTransfer();
                          data.setData('text/plain', 'https://weact.org/news');
                          dom.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data,bubbles:true,cancelable:true}));
                        }""")
                        self.assertEqual(editor.locator('aside[data-weact-link-card]').count(), 1)
                        self.assertEqual(editor.locator('aside strong').inner_text(), 'https://weact.org/news')
                        self.assertEqual(page.get_by_role('button', name='링크 정보 가져오기', exact=True).count(), 0)
                        self.assertEqual(page.get_by_role('button', name='링크 정보 다시 가져오기', exact=True).count(), 0)
                        page.get_by_role('button', name='링크 카드', exact=True).click()
                        self.assertEqual(page.get_by_role('dialog', name='링크 카드 삽입').count(), 1)
                        self.assertEqual(page.get_by_role('button', name='링크 정보 가져오기', exact=True).count(), 0)
                        page.get_by_role('button', name='카드 삽입 취소', exact=True).click()
                        editor.locator('aside').click()
                        page.get_by_label('선택한 카드 제목', exact=True).fill('직접 편집한 카드 제목')
                        self.assertEqual(editor.locator('aside strong').inner_text(), '직접 편집한 카드 제목')
                        self.assertEqual(editor.locator('aside a').get_attribute('href'), 'https://weact.org/news')
                        page.get_by_role('button', name='임시 저장', exact=True).click()
                        page.get_by_role('status').filter(has_text='임시 저장했습니다.').wait_for()
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth > window.innerWidth'))
                        self.assertEqual(metadata, [])
                        self.assertEqual(remote, [])
                        self.assertEqual(errors, [])
                        proof['views'].append({'width': width, 'metadataRequests': len(metadata),
                                               'remoteRequests': len(remote), 'errors': len(errors),
                                               'titleOnlyEditPreservedUrl': True})
                    finally:
                        context.close()
                proof['result'] = 'PASS'
            finally:
                browser.close()
                (ROOT / 'artifacts' / 'next-cms-cp73-optional-metadata-browser.json').write_text(json.dumps(proof, indent=2))


if __name__ == '__main__':
    unittest.main()
