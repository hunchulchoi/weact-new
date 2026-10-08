"""Independent honorary classification, stage public GETs only."""
import unittest
import test_public_browser as browser_helpers


class HonoraryBrowserTests(unittest.TestCase):
    # Share setup/helpers, not the existing suite's test cases.
    for _helper in ('setUpClass','tearDownClass','_local_only','setUp','_capture',
                    'tearDown','adopt','wait_ready','cards','url_params','last_api_params'):
        locals()[_helper] = browser_helpers.PublicBrowserTests.__dict__[_helper]
    def test_honorary_url_and_independent_boolean(self):
        self.adopt('tab=honorary')
        self.assertEqual(len(self.api_urls), 1)
        self.assertEqual(self.last_api_params().get('tab'), ['honorary'])
        self.assertEqual(self.page.locator('[data-tab=honorary]').get_attribute('aria-pressed'), 'true')
        payload = self.api_payloads[-1][1]
        self.assertGreater(payload['total'], 24, 'Synthetic honorary fixture required')
        self.assertTrue(all(item['is_hall_of_fame'] is True for item in payload['items']))
        self.assertTrue(all(item['adoption_status'] == 'available' for item in payload['items']))
        self.assertEqual(self.page.locator('.animal-badge').all_text_contents(), ['명예의 전당'] * self.cards())
        self.page.reload(wait_until='domcontentloaded')
        self.wait_ready()
        self.assertEqual(self.last_api_params().get('tab'), ['honorary'])

    def test_four_tabs_are_disjoint_complete_and_public(self):
        sets = []
        for tab in ('available', 'preparing', 'adopted', 'honorary'):
            ids = set()
            offset = 0
            while True:
                url = self.base.split('?')[0] + '?rest_route=/weact/v1/animals&tab=' + tab + '&offset=' + str(offset)
                response = self.ctx.request.get(url)
                self.assertEqual(response.status, 200)
                payload = response.json()
                for animal in payload['items']:
                    self.assertNotIn(animal['public_id'], ids)
                    ids.add(animal['public_id'])
                    self.assertIs(animal['is_hall_of_fame'], tab == 'honorary')
                    self.assertNotIn('protection_status', animal)
                offset += len(payload['items'])
                if not payload['has_more']:
                    break
                self.assertEqual(len(payload['items']), 24)
            self.assertEqual(len(ids), payload['total'])
            for prior in sets:
                self.assertFalse(prior & ids)
            sets.append(ids)
        self.assertEqual(sum(map(len, sets)), 155)

    def test_mobile_honorary_tab_is_reachable(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.adopt('tab=honorary')
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth > innerWidth'))
        button = self.page.locator('[data-tab=honorary]')
        button.focus()
        self.assertTrue(button.evaluate('e => e === document.activeElement'))
        self.page.screenshot(path='artifacts/public-honorary-mobile.png')

