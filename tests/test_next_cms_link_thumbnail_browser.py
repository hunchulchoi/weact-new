"""Synthetic HTML clipboard managed-thumbnail roundtrip in the loopback memory prototype."""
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


@unittest.skipUnless(ENABLED, 'Explicit loopback metadata browser opt-in required')
class StoredThumbnailBrowser(unittest.TestCase):
    def test_v3_thumbnail_reopen_title_edit_and_compact_layout(self):
        from playwright.sync_api import sync_playwright
        origin = prototype_origin(BASE)
        description = '구조 동물과 함께하는 소식 & 동행 🐶 ' + '긴 설명을 보존합니다 ' * 20
        description = description.strip()
        fetched = '2026-10-10T06:00:00.123Z'
        from tests.test_next_cms_photo_save_stage import synthetic_png
        query = 'resource=stories.rescue&id=wp%3A10&attachment=21&uuid=12345678-1234-1234-1234-123456789012&version=1&sha=' + 'c' * 64 + '&variant=detail_960'
        photo = ('<figure data-weact-photo="1" data-attachment="21" data-uuid="12345678-1234-1234-1234-123456789012" data-version="1" data-sha="' + 'c' * 64 + '"><img src="/api/cms/media?' + query.replace('&', '&amp;') + '" alt="구조 소식"><figcaption></figcaption></figure>')
        wire = ('<aside data-weact-link-card="3" data-fetched-at="' + fetched + '">' + photo
                + '<a href="https://weact.org/news"><strong>직접 쓴 제목</strong><span>weact.org</span>'
                '<p>' + description.replace('&', '&amp;') + '</p></a></aside><p></p>')
        proof = {'result': 'FAIL', 'prototypeOnly': True, 'syntheticHtmlClipboard': True,
                 'authenticatedLookupVerified': False, 'syntheticManagedImageResponse': True, 'dbWrites': 0, 's3Writes': 0, 'views': []}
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
                            if parsed.path == '/api/cms/media':
                                route.fulfill(status=200, content_type='image/png', body=synthetic_png())
                                return
                            if parsed.path in ('/api/cms/link-metadata', '/api/cms/link-thumbnail'):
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
                        title = f'저장 메타 카드 검증 예시 {width}'
                        page.get_by_label('제목', exact=True).fill(title)
                        editor.focus()
                        editor.press('Meta+a' if sys.platform == 'darwin' else 'Control+a')
                        editor.press('Backspace')
                        editor.evaluate("""(dom, html) => {
                          const data = new DataTransfer(); data.setData('text/html', html);
                          dom.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data,bubbles:true,cancelable:true}));
                        }""", wire)
                        card = editor.locator('aside[data-weact-link-card="3"]')
                        self.assertEqual(card.count(), 1)
                        self.assertEqual(card.get_attribute('data-fetched-at'), fetched)
                        self.assertEqual(card.locator('p').inner_text(), description)
                        card.click()
                        page.get_by_label('선택한 카드 제목', exact=True).fill('수정한 제목')
                        self.assertIn(description, page.get_by_label('저장된 링크 정보', exact=True).inner_text())
                        page.get_by_role('button', name='임시 저장', exact=True).click()
                        page.get_by_role('status').filter(has_text='임시 저장했습니다.').wait_for()
                        page.get_by_role('button', name='목록으로', exact=True).click()
                        page.get_by_label('제목 검색', exact=True).fill(title)
                        page.get_by_role('button', name='수정', exact=True).click()
                        editor.wait_for()
                        self.assertEqual(card.count(), 1)
                        self.assertEqual(card.locator('strong').inner_text(), '수정한 제목')
                        self.assertEqual(card.locator('p').inner_text(), description)
                        self.assertEqual(card.get_attribute('data-fetched-at'), fetched)
                        self.assertEqual(card.locator('a').get_attribute('href'), 'https://weact.org/news')
                        self.assertEqual(card.locator('img').count(), 1)
                        self.assertEqual(card.locator('iframe,video,script').count(), 0)
                        image = card.locator('img')
                        image.evaluate('image => image.decode()')
                        box = image.bounding_box()
                        self.assertIsNotNone(box)
                        self.assertLessEqual(box['width'], 160)
                        self.assertLessEqual(box['height'], 100)
                        self.assertTrue(image.get_attribute('src').startswith('/api/cms/media?'))
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth > window.innerWidth'))
                        self.assertEqual((errors, remote, metadata), ([], [], []))
                        proof['views'].append({'width': width, 'metadataPreserved': True, 'titleEditPreservedUrl': True,
                                               'remoteRequests': 0, 'metadataRequests': 0, 'errors': 0, 'horizontalOverflow': False})
                    finally:
                        context.close()
                proof['result'] = 'PASS'
            finally:
                browser.close()
                (ROOT / 'artifacts' / 'next-cms-cp75-stored-thumbnail-browser.json').write_text(json.dumps(proof, indent=2))
