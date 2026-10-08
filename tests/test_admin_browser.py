"""Real Chrome UI flow against stage; only unique synthetic rows are modified."""
import json
import os
import pathlib
import subprocess
import urllib.parse
import unittest
import uuid
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parents[1]


class AdminBrowserTests(unittest.TestCase):
    def test_draft_preview_photos_publish_and_conflict(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1':
            self.skipTest('Stage browser writes require WEACT_STAGE_TEST_ALLOW=1')
        settings = dict(line.split('=', 1) for line in (ROOT / '.env.runtime').read_text().splitlines()
                        if '=' in line and not line.startswith('#'))
        base = 'http://localhost:' + settings['WEBPORT']
        run = str(uuid.uuid4())
        artifacts = ROOT / 'artifacts'
        artifacts.mkdir(exist_ok=True)
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(channel='chrome', headless=True)
                context = browser.new_context(viewport={'width': 1440, 'height': 1000},
                                              record_video_dir=str(artifacts / 'admin-video'))
                page = context.new_page()
                video = page.video
                page.on('dialog', lambda dialog: dialog.accept() if dialog.type == 'beforeunload' else dialog.dismiss())
                page.set_default_timeout(15000)
                page.goto(base + '/wp-login.php')
                page.locator('#user_login').wait_for()
                page.locator('#user_login').evaluate('(el, value) => el.value=value', settings['WP_ADMIN_USER'])
                page.locator('#user_pass').evaluate('(el, value) => el.value=value', settings['WP_ADMIN_PASSWORD'])
                page.locator('#wp-submit').click()
                page.wait_for_url('**/wp-admin/**')
                page.goto(base + '/wp-admin/admin.php?page=weact-animals')
                page.locator('#weact-admin:not([aria-busy])').wait_for()
                page.get_by_role('button', name='새 개체 등록', exact=True).click()
                page.locator('#weact-name').fill('합성 UI-' + run)
                page.locator('#weact-weight_kg').fill('12.5')
                page.locator('#weact-personality_text').fill('합성 테스트 기록 <script>alert(1)</script>')
                page.get_by_role('button', name='임시 저장', exact=True).click()
                expect(page.locator('#wa-message')).to_have_text('저장했습니다.')
                identity = parse_qs(urlparse(page.url).query)['animal'][0]
                public_url = base + '/wp-json/weact/v1/animals/' + identity
                self.assertEqual(context.request.get(public_url).status, 404)
                page.reload()
                expect(page.locator('#weact-name')).to_have_value('합성 UI-' + run)
                page.get_by_role('button', name='미리보기', exact=True).click()
                expect(page.locator('#wa-preview-dialog')).to_be_visible()
                expect(page.locator('#wa-preview-title')).to_have_text('합성 UI-' + run)
                self.assertEqual(page.locator('#wa-preview-body script').count(), 0)
                page.get_by_role('button', name='닫기', exact=True).click()
                failed_once = [False]
                def first_upload_fails(route):
                    if not failed_once[0]:
                        failed_once[0] = True
                        route.abort('failed')
                    else:
                        route.continue_()
                page.route('**/manage/uploads/**', first_upload_fails)
                page.locator('#wa-files').set_input_files([
                    {'name': 'ui-' + run + '-' + str(index) + '.png', 'mimeType': 'image/png',
                     'buffer': (ROOT / ('fixtures/images/synthetic-%03d.png' % index)).read_bytes()}
                    for index in range(1, 11)
                ])
                retries = page.get_by_role('button', name='다시 시도', exact=True)
                expect(retries.first).to_be_visible(timeout=120000)
                page.locator('#weact-admin:not([aria-busy])').wait_for(timeout=120000)
                # Stage transport can fail another file too; exercise each retry with a bound.
                for _ in range(15):
                    if retries.count() == 0:
                        break
                    retries.first.click()
                    page.locator('#weact-admin:not([aria-busy])').wait_for(timeout=120000)
                expect(retries).to_have_count(0)
                expect(page.locator('.wa-photo')).to_have_count(10, timeout=120000)
                page.locator('#weact-admin:not([aria-busy])').wait_for(timeout=120000)
                photos = page.locator('.wa-photo')
                page.reload()
                expect(photos).to_have_count(10)
                photos.nth(0).get_by_label('사진 설명', exact=True).fill('첫 번째 합성 사진')
                photos.nth(1).get_by_label('사진 설명', exact=True).fill('두 번째 합성 사진')
                for index in range(2, 10):
                    photos.nth(index).get_by_label('사진 설명', exact=True).fill('합성 사진 ' + str(index + 1))
                page.locator('#weact-video_url_0').fill('https://youtu.be/Abc_123-XyZ')
                page.locator('#weact-video_label_0').fill('합성 영상 연결')
                page.locator('#weact-is_hall_of_fame').select_option('1')
                page.locator('#weact-publication_status').select_option('published')
                page.locator('#weact-reason').fill('합성 공개 검증')
                page.get_by_role('button', name='저장', exact=True).click()
                expect(page.locator('#wa-message')).to_contain_text('사용 권리 확인')
                self.assertEqual(context.request.get(public_url).status, 404,
                                 'Unsaved pending photos must block publication before any public change')
                expect(page.locator('#weact-name')).to_have_value('합성 UI-' + run)
                page.reload()
                expect(photos).to_have_count(10)
                expect(photos.nth(0).get_by_label('사진 설명', exact=True)).to_have_value('첫 번째 합성 사진')
                for index in range(10):
                    photo = photos.nth(index)
                    photo.locator('select').select_option('self_created')
                    photo.get_by_placeholder('촬영자·허가 근거').fill('직접 생성한 합성 fixture')
                    photo.get_by_role('button', name='권리 확인 저장', exact=True).click()
                    expect(page.locator('#wa-message')).to_have_text('사진 사용 권리를 저장했습니다.')
                    page.locator('#weact-admin:not([aria-busy])').wait_for()
                photos.nth(1).get_by_role('button', name='위로', exact=True).click()
                page.get_by_role('button', name='사진 순서·설명 저장', exact=True).click()
                expect(page.locator('#wa-message')).to_have_text('사진 순서와 설명을 저장했습니다.')
                page.reload()
                expect(photos.nth(0).get_by_label('사진 설명', exact=True)).to_have_value('두 번째 합성 사진')
                expect(photos.nth(1).get_by_label('사진 설명', exact=True)).to_have_value('첫 번째 합성 사진')
                expected_order = ['두 번째 합성 사진','첫 번째 합성 사진'] + ['합성 사진 ' + str(index) for index in range(3, 11)]
                self.assertEqual(photos.get_by_label('사진 설명', exact=True).evaluate_all('(inputs) => inputs.map(input => input.value)'), expected_order)
                page.locator('#weact-video_url_0').fill('https://youtu.be/Abc_123-XyZ')
                page.locator('#weact-video_label_0').fill('합성 영상 연결')
                page.locator('#weact-is_hall_of_fame').select_option('1')
                page.locator('#weact-publication_status').select_option('published')
                page.locator('#weact-reason').fill('합성 공개 검증')
                page.get_by_role('button', name='저장', exact=True).click()
                expect(page.locator('#wa-message')).to_have_text('저장했습니다.')
                public = context.request.get(public_url)
                self.assertEqual(public.status, 200)
                self.assertIs(public.json()['is_hall_of_fame'], True)
                page.reload()
                expect(page.locator('#weact-is_hall_of_fame')).to_have_value('1')
                expect(page.locator('#weact-video_url_0')).to_have_value('https://www.youtube.com/watch?v=Abc_123-XyZ')
                expect(page.locator('#weact-video_label_0')).to_have_value('합성 영상 연결')
                self.assertEqual(len(public.json()['gallery']), 10)
                self.assertEqual(len({photo['url'] for photo in public.json()['gallery']}), 10)
                self.assertEqual(public.json()['gallery'][0]['alt'], '두 번째 합성 사진')
                old_image_url = public.json()['gallery'][0]['url']
                image = context.request.get(old_image_url)
                self.assertEqual(image.status, 200)
                self.assertTrue(image.body().startswith(b'RIFF'))
                private_image = photos.nth(0).locator('img').get_attribute('src')
                anonymous = browser.new_context()
                self.assertIn(anonymous.request.get(private_image).status, (401, 403))
                detail = anonymous.new_page()
                detail.route('**/*', lambda route: route.continue_() if urllib.parse.urlparse(route.request.url).hostname in ('localhost','127.0.0.1') else route.abort())
                detail.goto(base + '/?animal=' + identity, wait_until='domcontentloaded')
                self.assertEqual(detail.locator('.gallery img').count(), 9)
                for img in detail.locator('.gallery img').all():
                    self.assertEqual(img.get_attribute('loading'), 'lazy')
                    self.assertTrue(img.get_attribute('alt'))
                    self.assertTrue(img.get_attribute('width'))
                    self.assertTrue(img.get_attribute('srcset'))
                self.assertEqual(detail.locator('[data-video]').count(), 1)
                self.assertEqual(detail.locator('iframe').count(), 0)
                expect(detail.locator('.status-pill')).to_have_text('명예의 전당')
                self.assertEqual(detail.locator('meta[property="og:image"]').get_attribute('content'), public.json()['gallery'][0]['detail_url'])
                detail.wait_for_function("() => { const img=document.querySelector('.detail-image img'); return img && img.complete && img.naturalWidth > 0; }", timeout=30000)
                detail.screenshot(path=str(artifacts / 'public-detail-gallery.png'))
                detail.close()
                page.evaluate('scrollTo(0,0)')
                page.screenshot(path=str(artifacts / 'admin-desktop.png'))
                page.set_viewport_size({'width': 390, 'height': 844})
                page.screenshot(path=str(artifacts / 'admin-mobile.png'))
                self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
                page.locator('#weact-publication_status').select_option('hidden')
                page.locator('#weact-reason').fill('합성 숨김 검증')
                page.get_by_role('button', name='저장', exact=True).click()
                expect(page.locator('#wa-message')).to_have_text('저장했습니다.')
                self.assertEqual(context.request.get(public_url).status, 404)
                self.assertEqual(context.request.get(old_image_url).status, 404)
                # A second logged-in editor saves first; the first keeps its typed value on conflict.
                second = context.new_page()
                second.goto(page.url)
                second.locator('#weact-admin:not([aria-busy])').wait_for()
                second.locator('#weact-care_notes').fill('다른 편집 창 변경')
                second.get_by_role('button', name='저장', exact=True).click()
                expect(second.locator('#wa-message')).to_have_text('저장했습니다.')
                page.locator('#weact-care_notes').fill('충돌 시 보존할 입력')
                page.get_by_role('button', name='저장', exact=True).click()
                expect(page.locator('#wa-message')).to_contain_text('다른 사람이 먼저 수정')
                expect(page.locator('#weact-care_notes')).to_have_value('충돌 시 보존할 입력')
                context.close()
                anonymous.close()
                if video:
                    video.save_as(str(artifacts / 'admin-flow.webm'))
                browser.close()
        finally:
            result = subprocess.run(['docker','compose','--env-file','.env','--env-file','.env.runtime',
                'run','--rm','--no-deps','-e','WEACT_STAGE_TEST_ALLOW=1','-e','WEACT_TEST_RUN_ID='+run,
                'wpcli','eval-file','/workspace/tests/php/admin-cleanup.php'],cwd=ROOT,text=True,capture_output=True)
            self.assertEqual(result.returncode, 0, 'Synthetic browser cleanup failed; inspect scoped test records')


if __name__ == '__main__':
    unittest.main(verbosity=2)
