"""Read-only acceptance of the actual collected profiles on the stage-backed site."""
import json
import pathlib
import unittest
from playwright.sync_api import sync_playwright
from tests import test_public_browser
ROOT=pathlib.Path(__file__).resolve().parents[1]

class CollectionLiveTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port=test_public_browser.nginx_port()
        cls.home=f'http://localhost:{cls.port}/'
        cls.plan=json.loads((ROOT/'collection/prepared-animals.json').read_text())['records']
        cls.expected={r['animal']['public_id']:r for r in cls.plan}

    def test_all_four_tabs_match_actual_source_identities(self):
        with sync_playwright() as pw:
            ctx=pw.request.new_context(base_url=self.home)
            actual={}
            for tab,total in [('available',43),('preparing',29),('adopted',77),('honorary',6)]:
                offset=0
                while True:
                    response=ctx.get(f'?rest_route=/weact/v1/animals&tab={tab}&offset={offset}')
                    self.assertEqual(response.status,200)
                    payload=response.json();self.assertEqual(payload['total'],total)
                    for animal in payload['items']:
                        self.assertIn(animal['public_id'],self.expected)
                        expected=self.expected[animal['public_id']]['animal']
                        self.assertEqual(animal['name'],expected['name'])
                        for field in ('species_code','sex','neuter_status','breed_label','size_label','birth_date','birth_precision','weight_kg','adoption_status','application_status','is_hall_of_fame'):
                            self.assertEqual(animal[field],expected[field],field+' mismatch for '+expected['name'])
                        self.assertNotIn(animal['public_id'],actual)
                        actual[animal['public_id']]=animal
                    if not payload['has_more']:break
                    offset+=len(payload['items'])
            self.assertEqual(set(actual),set(self.expected))
            ctx.dispose()

    def test_source_linked_news_do_not_invent_publication_dates(self):
        with sync_playwright() as pw:
            ctx=pw.request.new_context(base_url=self.home)
            response=ctx.get('?rest_route=/weact/v1/contents')
            self.assertEqual(response.status,200)
            items=response.json()['items']
            titles={r['title'] for r in json.loads((ROOT/'collection/prepared-news.json').read_text())['records']}
            self.assertEqual({r['title'] for r in items},titles)
            for r in items:
                self.assertIsNone(r['published_at'])
                self.assertTrue(r['source_reference']['url'].startswith('https://weactkorea.org/'))
            ctx.dispose()

    def test_real_profile_photos_search_and_mobile_detail(self):
        puchi=next(r for r in self.plan if r['animal']['name']=='푸치')
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True)
            try:
                context=browser.new_context(viewport={'width':375,'height':900})
                context.route('**/*',test_public_browser.PublicBrowserTests._local_only)
                page=context.new_page()
                page.goto(self.home+'?view=adopt&q=푸치',wait_until='networkidle')
                self.assertEqual(page.locator('.animal-card h3').all_text_contents(),['푸치'])
                image=page.locator('.animal-card img')
                self.assertTrue(image.evaluate('e=>e.complete && e.naturalWidth>0'))
                page.goto(self.home+'?animal='+puchi['animal']['public_id'],wait_until='networkidle')
                self.assertEqual(page.locator('.detail-info h1').inner_text(),'푸치')
                expected=len(puchi['gallery_urls'])
                self.assertEqual(page.locator('.detail-image img,.gallery img').count(),expected)
                self.assertTrue(page.locator('.source-reference a').get_attribute('href').startswith('https://weactkorea.org/'))
                self.assertIn('정보 반영일',page.locator('.detail-date').inner_text())
                for photo in page.locator('.detail-image img,.gallery img').all():
                    photo.scroll_into_view_if_needed()
                    photo.evaluate('(e) => e.decode()')
                    self.assertGreater(photo.evaluate('e => e.naturalWidth'),0)
                for photo in page.locator('.gallery img').all():
                    box=photo.bounding_box()
                    self.assertLessEqual(abs(box['width']-box['height']),1,'Gallery cards must remain square on mobile')
                self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'),375)
                page.evaluate('window.scrollTo(0,0)')
                page.screenshot(path=str(ROOT/'artifacts/collection-detail-375.png'),full_page=True)
                context.close()
            finally:browser.close()

if __name__=='__main__':unittest.main(verbosity=2)
