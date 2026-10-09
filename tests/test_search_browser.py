"""Read-only header/search browser integration, with controlled client race responses."""
import os
import pathlib
import unittest
import urllib.parse

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]


def search_base():
    explicit = os.getenv('WEACT_SEARCH_TEST_BASE')
    if explicit:
        return explicit.rstrip('/')
    settings = dict(line.split('=', 1) for line in (ROOT / '.env.runtime').read_text().splitlines()
                    if '=' in line and not line.lstrip().startswith('#'))
    return 'http://localhost:' + settings['WEBPORT']


class SearchBrowserTests(unittest.TestCase):
    def setUp(self):
        if os.getenv('WEACT_SEARCH_BROWSER_ALLOW') != '1':
            self.skipTest('Live search integration requires WEACT_SEARCH_BROWSER_ALLOW=1')
        self.base = search_base()
        self.query = os.getenv('WEACT_SEARCH_TEST_QUERY', '구조')
        self.playwright = sync_playwright().start()
        self.browser = self.playwright.chromium.launch(channel='chrome', headless=True)
        self.context = self.browser.new_context(viewport={'width': 1440, 'height': 1000})
        host = urllib.parse.urlparse(self.base).hostname
        self.context.route('**/*', lambda route: route.continue_()
                           if urllib.parse.urlparse(route.request.url).hostname == host else route.abort())
        self.page = self.context.new_page()

    def tearDown(self):
        if hasattr(self, 'context'):
            self.context.close()
            self.browser.close()
            self.playwright.stop()

    def open_header(self):
        response = self.page.goto(self.base + '/', wait_until='domcontentloaded')
        self.assertEqual(response.status, 200)
        search = self.page.locator('[data-cms-search]')
        expect(search).to_be_visible()
        input_box = search.locator('input[type="search"]')
        expect(input_box).to_be_visible()
        expect(input_box).to_have_attribute('role', 'combobox')
        expect(input_box).to_have_attribute('aria-autocomplete', 'list')
        expect(input_box).to_have_attribute('aria-controls', 'search-suggestions')
        expect(input_box).to_have_attribute('autocomplete', 'off')
        return search, input_box

    def wait_suggestions(self, input_box, query):
        with self.page.expect_response(lambda response: self.is_suggest(response.url, query)) as pending:
            input_box.fill(query)
        response = pending.value
        self.assertEqual(response.status, 200)
        payload = response.json()
        self.assertEqual(payload['query'], query)
        self.assertIsInstance(payload['items'], list)
        self.assertGreater(len(payload['items']), 0, 'Use a query matching published native CMS content')
        self.assertLessEqual(len(payload['items']), 6)
        options = self.page.locator('#search-suggestions [role="option"]')
        expect(options.first).to_be_visible()
        self.assertEqual(options.count(), len(payload['items']))
        return payload, options

    @staticmethod
    def is_suggest(url, query=None):
        parsed = urllib.parse.urlparse(url)
        params = urllib.parse.parse_qs(parsed.query)
        return '/weact/v1/search' in parsed.path and params.get('mode') == ['suggest'] and (
            query is None or params.get('q') == [query])

    def test_live_suggestions_highlights_keyboard_and_responsive_header(self):
        for width in (375, 1440):
            with self.subTest(width=width):
                self.page.set_viewport_size({'width': width, 'height': 1000})
                search, input_box = self.open_header()
                payload, options = self.wait_suggestions(input_box, self.query)
                expect(input_box).to_have_attribute('aria-expanded', 'true')
                self.assertGreater(options.locator('mark').count(), 0, 'Matching terms must be highlighted')
                self.assertTrue(options.locator('mark').evaluate_all(
                    '(marks) => marks.every(mark => mark.attributes.length === 0)'))
                self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= innerWidth'),
                                'Search must not add horizontal page overflow')
                popover = search.locator('.search-popover').bounding_box()
                self.assertGreaterEqual(popover['x'], 0)
                self.assertLessEqual(popover['x'] + popover['width'], width + 1)
                form_box = search.locator('form').bounding_box()
                if width == 375:
                    header_box = self.page.locator('.site-header').bounding_box()
                    self.assertGreaterEqual(form_box['width'], header_box['width'] - 2)
                else:
                    self.assertLessEqual(form_box['width'], 240)
                first_url = options.first.get_attribute('href')
                self.assertEqual(first_url, payload['items'][0]['url'])
                input_box.press('ArrowDown')
                expect(options.first).to_have_attribute('aria-selected', 'true')
                expect(input_box).to_have_attribute('aria-activedescendant', options.first.get_attribute('id'))
                input_box.press('ArrowUp')
                expect(options.last).to_have_attribute('aria-selected', 'true')
                input_box.press('ArrowDown')
                with self.page.expect_navigation(wait_until='domcontentloaded'):
                    input_box.press('Enter')
                self.assertEqual(self.page.url, first_url)
                self.assertNotEqual(self.page.locator('main').inner_text().strip(), '')

    def test_loading_spinner_success_failure_cancel_and_reduced_motion(self):
        self.page.add_init_script(r"""
            const spinnerFetch = window.fetch.bind(window);
            window.__spinnerRequest = null;
            window.fetch = (input, options) => {
              const url = new URL(String(input), location.href);
              if (url.pathname.includes('/weact/v1/search') || url.searchParams.get('rest_route') === '/weact/v1/search') {
                return new Promise((resolve, reject) => {
                  window.__spinnerRequest = {resolve, reject, query:url.searchParams.get('q')};
                });
              }
              return spinnerFetch(input, options);
            };
        """)
        for width in (375, 1440):
            self.page.set_viewport_size({'width':width,'height':1000})
            search, input_box = self.open_header()
            expect(search).to_have_attribute('aria-busy','false')
            input_box.fill('스피너테스트')
            expect(search).to_have_attribute('aria-busy','true')
            self.page.wait_for_function('window.__spinnerRequest !== null')
            button = search.locator('button[type="submit"]')
            self.assertEqual(button.locator('svg').evaluate('(svg)=>getComputedStyle(svg).visibility'),'hidden')
            self.assertEqual(button.evaluate('(button)=>getComputedStyle(button,"::after").animationName'),'search-spin')
            self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            self.page.emulate_media(reduced_motion='reduce')
            self.assertEqual(button.evaluate('(button)=>getComputedStyle(button,"::after").animationName'),'none')
            self.page.emulate_media(reduced_motion='no-preference')
            self.page.evaluate("window.__spinnerRequest.resolve({ok:true,json:async()=>({query:window.__spinnerRequest.query,items:[]})})")
            expect(search).to_have_attribute('aria-busy','false')
            expect(search.locator('.search-status')).to_contain_text('검색 결과가 없습니다')
            self.assertEqual(button.locator('svg').evaluate('(svg)=>getComputedStyle(svg).visibility'),'visible')
            self.page.evaluate('window.__spinnerRequest = null')
            input_box.fill('오류테스트')
            self.page.wait_for_function('window.__spinnerRequest !== null')
            expect(search).to_have_attribute('aria-busy','true')
            self.page.evaluate("window.__spinnerRequest.reject(new Error('Controlled failure'))")
            expect(search).to_have_attribute('aria-busy','false')
            expect(search.locator('.search-status')).to_contain_text('다시 시도')
            self.page.evaluate('window.__spinnerRequest = null')
            input_box.fill('취소테스트')
            expect(search).to_have_attribute('aria-busy','true')
            input_box.press('Escape')
            expect(search).to_have_attribute('aria-busy','false')
            input_box.fill('지움테스트')
            expect(search).to_have_attribute('aria-busy','true')
            input_box.fill('')
            expect(search).to_have_attribute('aria-busy','false')

    def test_ime_composition_does_not_request_partial_input(self):
        _, input_box = self.open_header()
        requests = []
        self.page.on('request', lambda request: requests.append(request.url)
                     if self.is_suggest(request.url) else None)
        input_box.evaluate('(input) => input.dispatchEvent(new CompositionEvent("compositionstart", {bubbles:true}))')
        input_box.fill(self.query)
        self.page.wait_for_timeout(400)
        self.assertEqual(requests, [], 'Composition must not send partial Korean input')
        with self.page.expect_response(lambda response: self.is_suggest(response.url, self.query)):
            input_box.evaluate('(input) => input.dispatchEvent(new CompositionEvent("compositionend", {bubbles:true}))')
        expect(self.page.locator('#search-suggestions [role="option"]').first).to_be_visible()
        self.assertEqual(len(requests), 1)

    def test_escape_and_cleared_input_ignore_delayed_response(self):
        # Deliberately ignore AbortSignal to model a transport delivering an old response.
        self.page.add_init_script(r'''
            const nativeFetch = window.fetch.bind(window);
            window.__weactDelayedSearch = null;
            window.fetch = (input, options) => {
              const url = new URL(String(input), location.href);
              const query = url.searchParams.get('q');
              if (url.pathname.includes('/weact/v1/search') && query === '지연검색') {
                return new Promise(resolve => {
                  window.__weactDelayedSearch = {resolve, options, query};
                });
              }
              return nativeFetch(input, options);
            };
        ''')
        search, input_box = self.open_header()
        payload, _ = self.wait_suggestions(input_box, self.query)
        response_item = payload['items'][0]
        for action in ('escape', 'clear'):
            with self.subTest(action=action):
                input_box.fill('')
                input_box.fill('지연검색')
                self.page.wait_for_function('window.__weactDelayedSearch !== null')
                if action == 'escape':
                    input_box.press('Escape')
                else:
                    input_box.fill('')
                expect(search.locator('.search-popover')).to_be_hidden()
                expect(input_box).to_have_attribute('aria-expanded', 'false')
                self.assertTrue(self.page.evaluate('window.__weactDelayedSearch.options.signal.aborted'))
                self.page.evaluate('''(item) => {
                    const pending = window.__weactDelayedSearch;
                    window.__weactDelayedSearch = null;
                    pending.resolve({ok:true, json:async () => ({query:pending.query,items:[item],has_more:false})});
                }''', response_item)
                self.page.wait_for_timeout(100)
                expect(search.locator('.search-popover')).to_be_hidden()
                self.assertIsNone(input_box.get_attribute('aria-activedescendant'))

    def test_search_form_has_native_results_without_javascript(self):
        no_js = self.browser.new_context(java_script_enabled=False, viewport={'width': 375, 'height': 900})
        host = urllib.parse.urlparse(self.base).hostname
        no_js.route('**/*', lambda route: route.continue_()
                    if urllib.parse.urlparse(route.request.url).hostname == host else route.abort())
        try:
            page = no_js.new_page()
            response = page.goto(self.base + '/', wait_until='domcontentloaded')
            self.assertEqual(response.status, 200)
            search = page.locator('[data-cms-search]')
            search.locator('input[type="search"]').fill(self.query)
            with page.expect_navigation(wait_until='domcontentloaded'):
                search.locator('button[type="submit"]').click()
            params = urllib.parse.parse_qs(urllib.parse.urlparse(page.url).query)
            self.assertEqual(params.get('view'), ['search'])
            self.assertEqual(params.get('q'), [self.query])
            expect(page.locator('.cms-search-page')).to_be_visible()
            self.assertGreater(page.locator('.cms-search-card').count(), 0)
            self.assertGreater(page.locator('.cms-search-page mark').count(), 0)
        finally:
            no_js.close()


if __name__ == '__main__':
    unittest.main(verbosity=2)
