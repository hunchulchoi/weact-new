"""Next CMS synthetic UI integration; does not certify native OS Korean IME."""
import json
import os
from pathlib import Path
import unittest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get('WEACT_NEXT_CMS_TEST_URL')


@unittest.skipUnless(BASE, 'Set WEACT_NEXT_CMS_TEST_URL for explicit Next browser integration')
class NextCmsBrowserTests(unittest.TestCase):
    def test_hydration_editing_preservation_and_sticky_toolbar(self):
        reports = []
        artifact = ROOT / 'artifacts' / 'next-cms'
        artifact.mkdir(parents=True, exist_ok=True)
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    with self.subTest(width=width):
                        context = browser.new_context(viewport={'width': width, 'height': 900})
                        page = context.new_page()
                        errors = []
                        page.on('pageerror', lambda error: errors.append(str(error)))
                        page.on('dialog', lambda dialog: dialog.accept())
                        self.assertEqual(page.goto(BASE + '/prototype').status, 200)
                        page.get_by_role('table', name='콘텐츠 목록').wait_for()
                        page.get_by_label('제목 검색').fill('캡션')
                        page.get_by_role('button', name='수정', exact=True).click()
                        self.assertEqual(page.locator('.be-legacy caption').inner_text(), '활동표')
                        self.assertEqual(page.locator('.be-legacy td').get_attribute('colspan'), '2')
                        self.assertEqual(page.get_by_role('toolbar').count(), 0)
                        page.get_by_role('button', name='목록으로', exact=True).click()
                        page.get_by_label('제목 검색').fill('구조 현장')
                        page.get_by_role('button', name='수정', exact=True).click()
                        editor = page.locator('.ProseMirror')
                        editor.wait_for()
                        page.get_by_label('제목', exact=True).fill('한글 편집 검증 예시')
                        editor.fill('한글 입력과 줄바꿈을 확인하는 예시입니다.\n' * 100)
                        page.get_by_role('button', name='표', exact=True).click()
                        self.assertEqual(editor.locator('table').count(), 1)
                        page.get_by_role('button', name='임시 저장', exact=True).click()
                        page.get_by_role('status').filter(has_text='임시 저장했습니다.').wait_for()
                        self.assertNotIn('저장하지 않은 변경', page.locator('.be-status').inner_text())
                        page.evaluate('window.scrollTo(0, document.querySelector(".blog-editor").offsetTop + 400)')
                        box = page.locator('.be-sticky').bounding_box()
                        self.assertIsNotNone(box)
                        self.assertGreaterEqual(box['y'], -1)
                        self.assertLessEqual(box['y'], 1)
                        self.assertLessEqual(box['height'], 180, 'fixed toolbar must leave room for the mobile body')
                        horizontal = page.evaluate('document.documentElement.scrollWidth > window.innerWidth')
                        self.assertFalse(horizontal, 'page must not overflow the viewport')
                        page.screenshot(path=str(artifact / f'editor-{width}.png'))
                        page.get_by_role('button', name='목록으로', exact=True).click()
                        page.get_by_label('제목 검색').fill('한글 편집')
                        page.get_by_role('button', name='수정', exact=True).click()
                        self.assertEqual(page.get_by_label('제목', exact=True).input_value(), '한글 편집 검증 예시')
                        self.assertEqual(page.locator('.ProseMirror table').count(), 1)
                        self.assertEqual(errors, [], 'no hydration/runtime errors')
                        reports.append({'base_url': BASE, 'width': width, 'sticky': box, 'overflow': horizontal, 'errors': errors, 'native_ime_verified': False})
                        context.close()
            finally:
                browser.close()
        (artifact / 'browser-report.json').write_text(json.dumps(reports, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    unittest.main()
