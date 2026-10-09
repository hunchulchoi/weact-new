"""Opt-in CP58/59 proof: view-only drafts; reused derivatives, no upload/S3 writes.

Cookie values and private HTML stay in memory. No raw subprocess output, HAR,
private screenshots, or exception URLs are included in test artifacts.
"""
import hashlib
import json
import os
import pathlib
import re
import subprocess
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_NEXT_CMS_MEDIA_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_MEDIA_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_MEDIA_WP_URL', 'http://localhost:18080')
ENABLED = (BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1'
           and os.environ.get('WEACT_NEXT_CMS_MEDIA_TEST_ALLOW') == '1')


def fixture_output(output, run):
    try:
        rows = [line[len(MARKER):] for line in output.splitlines() if line.startswith(MARKER)]
        if len(rows) != 1 or str(uuid.UUID(run, version=4)) != run:
            raise ValueError()
        value = json.loads(rows[0])
        if not isinstance(value, dict) or value.get('run') != run:
            raise ValueError()
        return value
    except Exception:
        raise AssertionError('Owned media fixture protocol failed') from None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@unittest.skipUnless(ENABLED, 'Dedicated media fixture requires root serialized opt-in')
class NextCmsMediaStage(unittest.TestCase):
    def fixture_command(self, mode):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_MEDIA_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=disabled',
                '-e', 'WEACT_NEXT_CMS_MEDIA_MODE=' + mode, '-e', 'WEACT_NEXT_CMS_MEDIA_RUN=' + self.run_id,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-media.php";']
        try:
            completed = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=90)
        except Exception:
            raise AssertionError('Owned media fixture process failed: ' + mode) from None
        self.assertEqual(completed.returncode, 0, 'Owned media fixture operation failed: ' + mode)
        return fixture_output(completed.stdout, self.run_id)

    def request(self, base, path, authenticated=True, method='GET', nonce=None):
        headers = {'Accept': '*/*'}
        if authenticated:
            headers['Cookie'] = self.cookie
        if nonce:
            headers['X-WP-Nonce'] = nonce
        request = urllib.request.Request(base + path, headers=headers, method=method)
        try:
            response = urllib.request.build_opener(NoRedirect()).open(request, timeout=40)
        except urllib.error.HTTPError as error:
            response = error
        except Exception:
            raise AssertionError('Owned media HTTP transport failed') from None
        with response:
            body = response.read(13 * 1024 * 1024 + 1)
            self.assertLessEqual(len(body), 13 * 1024 * 1024, 'Bounded HTTP body required')
            return response.status, response.headers, body

    def identity_path(self, **changes):
        query = {**self.fixture['query'], 'id': 'wp:' + str(self.fixture['post']), **changes}
        return '/api/cms/media?' + urllib.parse.urlencode(query)

    def library_path(self, native=False, **changes):
        query = {'resource': 'stories.rescue', 'id': str(self.fixture['post']) if native else 'wp:' + str(self.fixture['post']),
                 'page': 1, 'perPage': 20, **changes}
        prefix = '/wp-json/weact/v1/next-cms/media-library?' if native else '/api/cms/media-library?'
        return prefix + urllib.parse.urlencode(query)

    def validate_fixture(self):
        value = self.fixture
        self.assertTrue(all(type(value.get(key)) is int and value[key] > 0 for key in ('user', 'post', 'source')), 'Fixture numeric identities invalid')
        self.assertTrue(set(value.get('attachments', {})) == {'bound', 'unbound'}, 'Fixture attachment roles invalid')
        self.assertTrue(all(type(v) is int and v > 0 for v in value['attachments'].values()), 'Fixture attachment identities invalid')
        self.assertEqual(len(set(value['attachments'].values())), 2)
        self.assertNotIn(value['source'], value['attachments'].values(), 'Source attachment must remain separate')
        self.assertTrue(isinstance(value.get('cookieName'), str) and bool(re.fullmatch(r'wordpress_logged_in_[a-f0-9]{32}', value['cookieName'])), 'Fixture cookie name invalid')
        self.assertTrue(isinstance(value.get('cookieValue'), str) and 20 <= len(value['cookieValue']) <= 4096, 'Fixture cookie value invalid')
        self.assertTrue(set(value['query']) == {'resource', 'id', 'attachment', 'uuid', 'version', 'sha', 'variant'}, 'Fixture media identity invalid')
        self.assertEqual(value['query']['resource'], 'stories.rescue')
        self.assertEqual(value['query']['attachment'], str(value['attachments']['bound']))
        self.assertEqual(value['query']['id'], str(value['post']))
        self.assertFalse(value['nativeEditCap'], 'Actor must have view-only personal scope, no CMS edit cap')

    def assert_binary(self, base, path, nonce=None):
        status, headers, body = self.request(base, path, nonce=nonce)
        self.assertEqual(status, 200, 'Bound authorized image GET failed')
        self.assertEqual(headers.get_content_type(), 'image/webp')
        self.assert_cache(headers, base)
        self.assertEqual(headers.get('X-Content-Type-Options'), 'nosniff')
        self.assertEqual(hashlib.sha256(body).hexdigest(), self.fixture['query']['sha'], 'Actual derivative digest mismatch')
        self.assertEqual(int(headers.get('Content-Length', '-1')), len(body))
        self.assertTrue(body[:4] == b'RIFF' and body[8:12] == b'WEBP', 'Actual WebP bytes required')
        status, head, empty = self.request(base, path, method='HEAD', nonce=nonce)
        self.assertEqual(status, 200, 'Bound authorized image HEAD failed')
        self.assertEqual(empty, b'')
        self.assertEqual(head.get_content_type(), 'image/webp')
        self.assert_cache(head, base)
        self.assertEqual(head.get('Content-Length'), headers.get('Content-Length'))

    def assert_cache(self, headers, base):
        if base == BASE:
            self.assertEqual(headers.get('Cache-Control'), 'private, no-store')
        else:
            directives = {part.strip().lower() for part in headers.get('Cache-Control', '').split(',')}
            self.assertTrue({'private', 'no-store'} <= directives, 'Native REST must remain private/no-store')

    def test_view_only_native_derivatives_private_proxy_and_fresh_fences(self):
        self.assertIn(BASE, ('http://localhost:18082', 'http://127.0.0.1:18082'))
        self.assertIn(WP_BASE, ('http://localhost:18080', 'http://127.0.0.1:18080'))
        self.run_id = str(uuid.uuid4())
        self.fixture = None
        try:
            self.fixture = self.fixture_command('create')
            self.validate_fixture()
            self.cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['cookieValue'], safe='')
            path = self.identity_path()
            self.assert_binary(BASE, path)
            for method in ('GET', 'HEAD'):
                self.assertEqual(self.request(BASE, path, authenticated=False, method=method)[0], 401, 'Anonymous proxy must refuse')
            self.assertEqual(self.request(BASE, self.identity_path(resource='stories.press'))[0], 403, 'Unpermitted resource must refuse')
            self.assertEqual(self.request(BASE, self.identity_path(attachment=self.fixture['attachments']['unbound']))[0], 404, 'Unreferenced clone must refuse')
            self.assertEqual(self.request(BASE, self.identity_path(attachment=self.fixture['source']))[0], 404, 'Existing source attachment is not this draft reference')
            self.assertEqual(self.request(BASE, path + '&_wpnonce=abcdefghij')[0], 400, 'Client credential query must refuse')
            self.assertEqual(self.request(BASE, path + '&attachment=' + self.fixture['query']['attachment'])[0], 400, 'Duplicate media query must refuse')
            # Obtain a native REST nonce online and keep it only in this process.
            status, _, raw = self.request(WP_BASE, '/wp-admin/admin-post.php?action=weact_cms_session')
            self.assertEqual(status, 200, 'Native actor session bootstrap failed')
            try:
                nonce = json.loads(raw)['restNonce']
            except Exception:
                raise AssertionError('Native session response invalid') from None
            self.assertTrue(isinstance(nonce, str) and bool(re.fullmatch(r'[A-Za-z0-9]{10}', nonce)), 'Native REST nonce invalid')
            native = '/wp-json/weact/v1/next-cms/media?' + urllib.parse.urlencode(self.fixture['query'])
            self.assert_binary(WP_BASE, native, nonce=nonce)
            q = self.fixture['query']
            for owner in (0, self.fixture['post']):
                old = f"/wp-json/weact/v1/cms-media/{owner}/{q['attachment']}/{q['uuid']}/v{q['version']}/{q['sha']}/{q['variant']}.webp"
                self.assertEqual(self.request(WP_BASE, old, authenticated=False)[0], 404, 'Legacy native private derivative must stay private')
            for mode, expected in [('policy-race', 403), ('token-race', 401), ('fence-race', 404), ('reference-race', 404)]:
                evidence = self.fixture_command(mode)
                self.assertEqual(evidence['reads'], 1, 'Actual storage GET must complete before recheck: ' + mode)
                self.assertEqual(evidence['status'], expected, 'Fresh fence mismatch: ' + mode)
                self.assertFalse(evidence['bytesReturned'], 'Revoked bytes must never escape: ' + mode)
                inspection = self.fixture_command('inspect')
                self.assertTrue(inspection['bodyUnchanged'] and inspection['sourceUnchanged'], 'Race fixture restore/source preservation failed')
            self.library_enabled = os.environ.get('WEACT_NEXT_CMS_MEDIA_LIBRARY_TEST') == '1'
            if self.library_enabled:
                self.library_check(nonce)
            self.browser_check()
            inspection = self.fixture_command('inspect')
            self.assertTrue(inspection['bodyUnchanged'] and inspection['sourceUnchanged'], 'Read-only browser must preserve canonical HTML/source')
            self.proof = {'sourceAttachment': self.fixture['source'], 'variant': self.fixture['query']['variant'],
                          'sha256': self.fixture['query']['sha'], 'viewports': 2, 'postReadRaces': 4,
                          'libraryMetadataRaces': 4 if self.library_enabled else 0,
                          'uploads': 0, 's3Writes': 0}
        finally:
            cleaned = self.fixture_command('cleanup')
            self.assertEqual(cleaned.get('residual'), dict(users=0, posts=0, media=0, projections=0, options=0), 'Exact owned cleanup residual required')
            self.assertTrue(cleaned.get('sourceUnchanged', self.fixture is None), 'Source attachment changed during fixture')
            self.fixture = None
        print('WEACT_NEXT_CMS_MEDIA_PROOF=' + json.dumps({**self.proof, 'residual': cleaned['residual']}, sort_keys=True))

    def library_check(self, nonce):
        for base, native, token in ((BASE, False, None), (WP_BASE, True, nonce)):
            path = self.library_path(native=native)
            status, headers, raw = self.request(base, path, nonce=token)
            self.assertEqual(status, 200, 'Authorized saved-reference library GET failed')
            self.assert_cache(headers, base)
            self.assertEqual(headers.get_content_type(), 'application/json')
            self.assert_library_page(raw)
            status, head, empty = self.request(base, path, method='HEAD', nonce=token)
            self.assertEqual(status, 200, 'Authorized saved-reference library HEAD failed')
            self.assert_cache(head, base)
            self.assertEqual(empty, b'')
            status, _, raw = self.request(base, self.library_path(native=native, page=2, perPage=1), nonce=token)
            self.assertEqual(status, 200, 'Bounded saved-reference library pagination failed')
            try:
                page = json.loads(raw)
            except Exception:
                raise AssertionError('Saved-reference library JSON invalid') from None
            self.assertTrue(page['items'] == [] and page['total'] == 1 and page['page'] == 2 and page['perPage'] == 1 and page['hasMore'] is False, 'Out-of-range page must have no leaked media')
        for method in ('GET', 'HEAD'):
            self.assertEqual(self.request(BASE, self.library_path(), authenticated=False, method=method)[0], 401, 'Anonymous library must refuse')
        self.assertEqual(self.request(BASE, self.library_path(resource='stories.press'))[0], 403, 'Unpermitted library resource must refuse')
        self.assertEqual(self.request(BASE, self.library_path() + '&_wpnonce=abcdefghij')[0], 400, 'Library client credential query must refuse')
        self.assertEqual(self.request(BASE, self.library_path() + '&page=1')[0], 400, 'Duplicate library query must refuse')
        for mode, expected in [('policy-race', 403), ('token-race', 401), ('fence-race', 404), ('reference-race', 404)]:
            evidence = self.fixture_command('library-' + mode)
            self.assertEqual(evidence['metadataReads'], 1, 'Native bound metadata hook must execute: ' + mode)
            self.assertEqual(evidence['status'], expected, 'Fresh library fence mismatch: ' + mode)
            self.assertFalse(evidence['rowsReturned'], 'Revoked library rows must never escape: ' + mode)
            inspection = self.fixture_command('inspect')
            self.assertTrue(inspection['bodyUnchanged'] and inspection['sourceUnchanged'], 'Library race restore/source preservation failed')

    def assert_library_page(self, raw):
        try:
            page = json.loads(raw)
        except Exception:
            raise AssertionError('Saved-reference library JSON invalid') from None
        self.assertTrue(set(page) == {'resource', 'id', 'items', 'page', 'perPage', 'total', 'hasMore'}, 'Library envelope must be minimal')
        self.assertTrue(page['resource'] == 'stories.rescue' and page['id'] == 'wp:' + str(self.fixture['post']), 'Library owner must be authoritative')
        self.assertTrue(page['page'] == 1 and page['perPage'] == 20 and page['total'] == 1 and page['hasMore'] is False, 'Library must list only one saved attachment')
        self.assertEqual(len(page['items']), 1)
        item = page['items'][0]
        self.assertEqual(item['id'], self.fixture['attachments']['bound'], 'Unbound parent/source attachment must not enter library')
        self.assertEqual(item['alt'], self.fixture['library']['alt'])
        self.assertEqual(item['caption'], self.fixture['library']['caption'])
        self.assertTrue(item['width'] == self.fixture['library']['width'] and item['height'] == self.fixture['library']['height'], 'Library dimensions must match detail derivative')
        for key, variant, sha in [('thumbnail', 'card_320', self.fixture['library']['thumbnailSha']), ('image', 'detail_960', self.fixture['query']['sha'])]:
            identity = item[key]
            self.assertTrue(set(identity) == {'resource', 'id', 'attachment', 'uuid', 'version', 'sha', 'variant'}, 'Only seven identity fields may enter library')
            self.assertTrue(identity['resource'] == 'stories.rescue' and identity['id'] == 'wp:' + str(self.fixture['post'])
                            and identity['attachment'] == item['id'] and identity['uuid'] == self.fixture['query']['uuid']
                            and identity['version'] == int(self.fixture['query']['version']) and identity['sha'] == sha
                            and identity['variant'] == variant, 'Native manifest identity must match saved owner')
        encoded = json.dumps(page)
        self.assertTrue(all(part not in encoded for part in ('_wpnonce', 'restNonce', 'cookie', 'cms/derivatives', 'X-Amz', 'minio', 'https://', 'http://')), 'Library must not expose credentials, storage key or native URL')

    def browser_check(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        context.add_cookies([{'name': self.fixture['cookieName'], 'value': urllib.parse.quote(self.fixture['cookieValue'], safe=''), 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page()
                        errors = []
                        page.on('pageerror', lambda _: errors.append(True))
                        self.assertEqual(page.goto(BASE + '/admin').status, 200)
                        row = page.get_by_role('row').filter(has=page.get_by_text(self.fixture['title'], exact=True))
                        row.get_by_role('button', name='보기', exact=True).click()
                        article = page.locator('.be-legacy')
                        article.wait_for()
                        image = article.locator('img')
                        image.wait_for()
                        page.wait_for_function("() => [...document.querySelectorAll('.be-legacy img')].length === 1 && [...document.querySelectorAll('.be-legacy img')].every(img => img.complete && img.naturalWidth > 0)")
                        self.assertEqual(article.locator('figcaption').inner_text(), '원문에 저장된 검증 캡션')
                        attrs = image.evaluate('(img) => ({src:img.getAttribute("src"),srcset:img.getAttribute("srcset"),width:img.naturalWidth,height:img.naturalHeight})')
                        self.assertTrue(isinstance(attrs['src'], str) and attrs['src'].startswith('/api/cms/media?'), 'Readonly image must use authenticated same-origin proxy')
                        for value in (attrs['src'], attrs['srcset'] or ''):
                            self.assertTrue(all(part not in value for part in ('_wpnonce', 'restNonce', 'minio', 'stage.devfor.link', 'cms/derivatives', 'X-Amz', 'http://', 'https://')), 'Browser image must not expose nonce or storage/source URL')
                        self.assertTrue(attrs['width'] > 0 and attrs['height'] > 0, 'Browser must decode actual derivative')
                        self.assertEqual(page.locator('.ProseMirror').count(), 0, 'Existing image block remains read-only')
                        self.assertEqual(page.get_by_role('button', name='임시 저장', exact=True).count(), 0, 'View-only actor must have no writer')
                        if self.library_enabled:
                            self.browser_library(page)
                        geometry = page.evaluate("""() => ({viewport:innerWidth,scroll:document.documentElement.scrollWidth,
                          overflow:[...document.querySelectorAll('.prototype-editor *')].map(el=>{const r=el.getBoundingClientRect();
                            return {tag:el.tagName,class:el.className,left:Math.round(r.left),right:Math.round(r.right),width:Math.round(r.width)}})
                            .filter(r=>r.right>innerWidth+1).slice(0,10)})""")
                        self.assertTrue(geometry['scroll'] <= geometry['viewport'], 'Viewport geometry: ' + json.dumps(geometry, sort_keys=True))
                        self.assertEqual(len(errors), 0, 'Browser runtime failure')
                    finally:
                        context.close()
            finally:
                browser.close()

    def browser_library(self, page):
        button = page.get_by_role('button', name='사진 목록', exact=True)
        with page.expect_response(lambda response: '/api/cms/media-library?' in response.url) as first:
            button.click()
        self.assertEqual(first.value.status, 200, 'Readonly photo library must load')
        region = page.get_by_role('region', name='저장된 사진', exact=True)
        region.wait_for()
        image = region.get_by_role('img', name=self.fixture['library']['alt'], exact=True)
        image.scroll_into_view_if_needed()
        page.wait_for_function("() => [...document.querySelectorAll('.dm img')].length === 1 && [...document.querySelectorAll('.dm img')].every(img => img.complete && img.naturalWidth > 0)")
        self.assertEqual(region.get_by_role('listitem').count(), 1, 'Only saved photo may appear')
        self.assertEqual(region.locator('figcaption').inner_text(), self.fixture['library']['caption'])
        src = image.get_attribute('src')
        self.assertTrue(isinstance(src, str) and src.startswith('/api/cms/media?'), 'Library thumbnail must use authenticated proxy')
        self.assertEqual(dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(src).query)).get('variant'), 'card_320')
        self.assertTrue(all(part not in src for part in ('_wpnonce', 'restNonce', 'cms/derivatives', 'X-Amz', 'minio', 'http://', 'https://')), 'Library thumbnail must not leak credentials/storage URL')
        self.assertEqual(region.get_by_role('button', name=re.compile('삽입|업로드|추가')).count(), 0, 'Readonly library must have no insert/upload operation')
        button.click()
        self.assertEqual(page.get_by_role('region', name='저장된 사진', exact=True).count(), 0, 'Closed library must remove old rows')
        with page.expect_response(lambda response: '/api/cms/media-library?' in response.url) as reopened:
            button.click()
        self.assertEqual(reopened.value.status, 200, 'Reopened library must fetch again')
        page.get_by_role('region', name='저장된 사진', exact=True).get_by_role('img', name=self.fixture['library']['alt'], exact=True).wait_for()


if __name__ == '__main__':
    unittest.main()
