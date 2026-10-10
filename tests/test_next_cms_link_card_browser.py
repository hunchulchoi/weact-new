"""Static link-card UI proof using only the browser's in-memory prototype store."""
import json
import os
from pathlib import Path
import time
import unittest
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get('WEACT_NEXT_CMS_TEST_URL')
ENABLED = bool(BASE and os.environ.get('WEACT_NEXT_CMS_LINK_CARD_BROWSER_ALLOW') == '1')


def prototype_origin(value):
    try:
        parsed = urlsplit(value)
        if (parsed.scheme != 'http' or parsed.hostname not in ('127.0.0.1', 'localhost')
                or parsed.username or parsed.password or parsed.path not in ('', '/')
                or parsed.query or parsed.fragment or '\\' in value
                or any(ord(char) <= 32 or ord(char) == 127 for char in value)
                or parsed.port != 18082):
            raise ValueError()
        return parsed.scheme, parsed.hostname, parsed.port
    except Exception:
        raise AssertionError('Loopback prototype origin required') from None


class LinkCardBrowserProtocol(unittest.TestCase):
    def test_loopback_prototype_origin(self):
        self.assertEqual(prototype_origin('http://127.0.0.1:18082'), ('http', '127.0.0.1', 18082))

    def test_remote_or_ambiguous_origin_refused(self):
        for value in ('https://weact-new.devfor.link', 'http://user:secret@127.0.0.1:18082',
                      'http://127.0.0.1:18082?x=1', 'http://127.0.0.1:18082/#x',
                      'http://127.0.0.1:18082/admin', 'http://127.0.0.1:18082\\@attacker.org'):
            with self.assertRaisesRegex(AssertionError, '^Loopback prototype origin required$'):
                prototype_origin(value)


@unittest.skipUnless(ENABLED, 'Root-ready loopback prototype link-card browser opt-in required')
class NextCmsLinkCardBrowser(unittest.TestCase):
    def test_static_cards_roundtrip_and_security(self):
        from playwright.sync_api import sync_playwright
        origin = prototype_origin(BASE)
        started = time.monotonic()
        reports = []
        proof = {'result': 'FAIL', 'prototypeOnly': True, 'nativeOsImeVerified': False,
                 'dbWrites': 0, 's3Writes': 0, 'views': reports}
        self.phase = 'launch'
        youtube = 'https://www.youtube.com/watch?v=AbCdEfGhI_1'
        news = 'https://weactkorea.org/news?q={x}&literal=%27quote%27'
        first_title = ('구조 동물의 새 가족을 만나는 이야기 🐶 ' + '현장의 긴 소식을 함께 확인합니다 ' * 9).strip()
        second_title = ('공식 소식 &amp; "동행" 🐶 ' + '함께하는 구조 이야기 ' * 12).strip()
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    self.phase = str(width) + ':open'
                    context = browser.new_context(viewport={'width': width, 'height': 900}, device_scale_factor=1)
                    try:
                        page = context.new_page()
                        errors = []
                        remote = []
                        request_count = []

                        def network(route):
                            parsed = urlsplit(route.request.url)
                            if parsed.scheme in ('data', 'blob', 'about'):
                                route.continue_()
                                return
                            request_count.append(True)
                            if (parsed.scheme, parsed.hostname, parsed.port) != origin:
                                remote.append(True)
                                route.abort()
                            else:
                                route.continue_()

                        page.route('**/*', network)
                        page.on('pageerror', lambda _: errors.append(True))
                        page.on('console', lambda message: errors.append(True) if message.type == 'error' else None)
                        page.on('dialog', lambda dialog: dialog.accept())
                        self.assertEqual(page.goto(BASE.rstrip('/') + '/prototype').status, 200)
                        self.assertIn('실제 자료는 연결되지 않았습니다', page.locator('.prototype-note').inner_text())
                        page.get_by_role('table', name='콘텐츠 목록').wait_for()
                        page.get_by_label('제목 검색', exact=True).fill('구조 현장')
                        self.assertEqual(page.get_by_role('button', name='수정', exact=True).count(), 1)
                        page.get_by_role('button', name='수정', exact=True).click()
                        editor = page.locator('.ProseMirror')
                        editor.wait_for()
                        editor.fill('구조 현장의 소식을 소개하는 화면 검토용 본문입니다.')
                        saved_title = '링크 카드 화면 검증 예시 ' + str(width)
                        page.get_by_label('제목', exact=True).fill(saved_title)
                        toolbar = page.get_by_role('toolbar', name='서식 도구', exact=True)

                        def composition_locks():
                            editor.dispatch_event('compositionstart', {'data': '한'})
                            self.assertTrue(toolbar.get_by_role('button', name='링크 카드', exact=True).is_disabled())
                            self.assertTrue(page.get_by_role('button', name='임시 저장', exact=True).is_disabled())
                            editor.dispatch_event('compositionend', {'data': '한'})
                            page.wait_for_function('!Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="링크 카드").disabled')

                        self.phase = str(width) + ':composition'
                        composition_locks()
                        self.phase = str(width) + ':cancel'
                        toolbar.get_by_role('button', name='링크 카드', exact=True).click()
                        dialog = page.get_by_role('dialog', name='링크 카드 삽입', exact=True)
                        dialog.wait_for()
                        url_input = dialog.get_by_label('링크 카드 URL', exact=True)
                        self.assertTrue(url_input.evaluate('element=>element===document.activeElement'))
                        dialog.get_by_role('button', name='카드 삽입 취소', exact=True).click()
                        self.assertEqual(editor.locator('aside[data-weact-link-card="1"]').count(), 0)

                        def insert(href, title):
                            toolbar.get_by_role('button', name='링크 카드', exact=True).click()
                            form = page.get_by_role('dialog', name='링크 카드 삽입', exact=True)
                            form.get_by_label('링크 카드 URL', exact=True).fill(href)
                            title_input = form.get_by_label('링크 카드 제목', exact=True)
                            title_input.fill(title)
                            self.assertEqual(title_input.input_value(), title)
                            title_input.dispatch_event('compositionstart', {'data': '한'})
                            self.assertTrue(form.get_by_role('button', name='카드 넣기', exact=True).is_disabled())
                            self.assertTrue(form.get_by_role('button', name='카드 삽입 취소', exact=True).is_disabled())
                            title_input.dispatch_event('compositionend', {'data': '한'})
                            form.get_by_role('button', name='카드 넣기', exact=True).click(click_count=2)
                            form.wait_for(state='detached')

                        self.phase = str(width) + ':insert'
                        insert('https://youtu.be/AbCdEfGhI_1?t=5', first_title)
                        self.assertEqual(editor.locator('aside[data-weact-link-card="1"]').count(), 1)
                        insert(news, second_title)
                        self.assertEqual(editor.locator('aside[data-weact-link-card="1"]').count(), 2)

                        def cards(expected_count):
                            rows = editor.locator('aside[data-weact-link-card="1"]')
                            self.assertEqual(rows.count(), expected_count)
                            values = rows.evaluate_all('(nodes)=>nodes.map(n=>({href:n.querySelector("a").getAttribute("href"),title:n.querySelector("strong").textContent,host:n.querySelector("span").textContent,attrs:Array.from(n.attributes).map(a=>a.name),children:n.querySelectorAll("img,iframe,video,script").length}))')
                            for value in values:
                                # ProseMirror decorates live atom nodes; these are not saved attributes.
                                attrs = value.pop('attrs')
                                self.assertIn('data-weact-link-card', attrs)
                                self.assertEqual(set(attrs) - {'data-weact-link-card', 'contenteditable', 'draggable', 'class'}, set())
                                self.assertEqual(value['children'], 0)
                            return values

                        initial = cards(2)
                        self.assertEqual({item['href']: item['title'] for item in initial}, {youtube: first_title, news: second_title})
                        self.assertEqual({item['href']: item['host'] for item in initial}, {youtube: 'www.youtube.com', news: 'weactkorea.org'})
                        editor.locator('aside[data-weact-link-card="1"]').first.click()
                        controls = page.get_by_label('링크 카드 편집', exact=True)
                        controls.wait_for()
                        self.assertTrue(page.url.endswith('/prototype'), 'Card click must select without navigation')
                        # Dispatch on the title input to retain the native card NodeSelection.
                        # Starting composition in the canvas itself replaces that atom selection.
                        self.phase = str(width) + ':selected-composition'
                        page.get_by_label('제목', exact=True).dispatch_event('compositionstart', {'data': '한'})
                        self.assertTrue(controls.get_by_role('button', name='일반 링크로 바꾸기', exact=True).is_disabled())
                        self.assertTrue(controls.get_by_role('button', name='카드 삭제', exact=True).is_disabled())
                        page.get_by_label('제목', exact=True).dispatch_event('compositionend', {'data': '한'})

                        def save_and_reopen():
                            page.get_by_role('button', name='임시 저장', exact=True).click()
                            page.get_by_role('status').filter(has_text='임시 저장했습니다.').wait_for()
                            page.get_by_role('button', name='목록으로', exact=True).click()
                            page.get_by_label('제목 검색', exact=True).fill(saved_title)
                            self.assertEqual(page.get_by_role('button', name='수정', exact=True).count(), 1)
                            page.get_by_role('button', name='수정', exact=True).click()
                            editor.wait_for()

                        self.phase = str(width) + ':save-two'
                        save_and_reopen()
                        self.assertEqual(cards(2), initial)
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                        for row in editor.locator('aside[data-weact-link-card="1"]').all():
                            box = row.bounding_box()
                            self.assertIsNotNone(box)
                            self.assertGreaterEqual(box['x'], -1)
                            self.assertLessEqual(box['x'] + box['width'], width + 1)

                        self.phase = str(width) + ':convert'
                        target = editor.locator('aside[data-weact-link-card="1"]').filter(has=page.locator('a[href="' + youtube + '"]'))
                        self.assertEqual(target.count(), 1)
                        target.click()
                        page.get_by_role('button', name='일반 링크로 바꾸기', exact=True).click()
                        save_and_reopen()
                        self.assertEqual(cards(1)[0]['href'], news)
                        plain = editor.locator('p a[href="' + youtube + '"]')
                        self.assertEqual(plain.count(), 1)
                        self.assertEqual(plain.inner_text(), first_title)
                        self.assertEqual(plain.evaluate('element=>Array.from(element.attributes).map(a=>a.name)'), ['href'])

                        self.phase = str(width) + ':delete'
                        editor.locator('aside[data-weact-link-card="1"]').click()
                        page.get_by_role('button', name='카드 삭제', exact=True).click()
                        save_and_reopen()
                        self.assertEqual(cards(0), [])
                        self.assertEqual(editor.locator('p a[href="' + youtube + '"]').count(), 1)
                        self.assertEqual(editor.locator('a[href="' + news + '"]').count(), 0)
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                        self.assertEqual(remote, [], 'No external card image/iframe/metadata requests')
                        self.assertEqual(errors, [], 'No hydration/runtime/console errors')
                        reports.append({'width': width, 'cardsInserted': 2, 'doubleClickDuplicates': 0,
                                        'prototypeSaves': 3, 'reopens': 3, 'convertedLinks': 1, 'deletedCards': 1,
                                        'compositionLocks': True, 'remoteRequests': 0, 'localRequests': len(request_count),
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
                artifact = ROOT / 'artifacts/next-cms-link-card-browser-proof.txt'
                artifact.parent.mkdir(parents=True, exist_ok=True)
                artifact.write_text(json.dumps(proof, ensure_ascii=False, indent=2) + '\n')
                artifact.chmod(0o600)


if __name__ == '__main__':
    unittest.main()
