"""Actual WordPress block parser and KSES, isolated from services and saved data."""
import pathlib
import json
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class CmsSanitizerTests(unittest.TestCase):
    def test_offline_browser_execution_fence(self):
        from playwright.sync_api import sync_playwright
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', IMAGE, '/app/tests/php/cms-sanitizer.php', '--browser-cases'],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        cases = json.loads(result.stdout)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel='chrome', headless=True)
            context = browser.new_context()
            context.route('**/*', lambda route: route.abort())
            page = context.new_page()
            dialogs = []
            page.on('dialog', lambda dialog: (dialogs.append(dialog.type), dialog.dismiss()))
            try:
                page.evaluate('window.__cmsAttack = 0')
                page.set_content('<script>window.__cmsAttack++</script>', wait_until='domcontentloaded')
                self.assertEqual(page.evaluate('window.__cmsAttack'), 1, 'Attack detector positive control')
                for case in cases:
                    page.evaluate('window.__cmsAttack = 0')
                    page.set_content(case, wait_until='domcontentloaded')
                    page.wait_for_timeout(30)
                    self.assertEqual(page.evaluate('window.__cmsAttack'), 0)
                self.assertEqual(dialogs, [], 'Sanitized malformed payloads must not execute dialogs')
            finally:
                context.close()
                browser.close()

    def test_real_blocks_dom_kses_storage_and_preview(self):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', IMAGE, '/app/tests/php/cms-sanitizer.php',
        ], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('CMS sanitizer assertions passed:', result.stdout)


if __name__ == '__main__': unittest.main(verbosity=2)
