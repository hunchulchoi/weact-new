"""Opt-in native visibility proof; private subprocess/HTTP data stays in memory."""
import datetime
from zoneinfo import ZoneInfo
import time
import hashlib
import html
import struct
import zlib
import json
import os
import pathlib
import subprocess
import concurrent.futures
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_NEXT_CMS_VISIBILITY_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_VISIBILITY_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_VISIBILITY_WP_URL', 'http://localhost:18080')
ENABLED = bool(BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1' and os.environ.get('WEACT_NEXT_CMS_VISIBILITY_TEST_ALLOW') == '1')


def synthetic_png():
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    pixels = b''.join(b'\0' + bytes((20, 100, 80)) * 4 for _ in range(4))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 4, 4, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b'')


def fixture_output(raw, run):
    try:
        lines = [line[len(MARKER):] for line in raw.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1 or str(uuid.UUID(run, version=4)) != run:
            raise ValueError()
        data = json.loads(lines[0])
        if not isinstance(data, dict) or data.get('run') != run:
            raise ValueError()
        return data
    except Exception:
        raise AssertionError('Owned visibility fixture protocol failed') from None


class VisibilityProtocol(unittest.TestCase):
    def test_exact_fixture_marker_and_run(self):
        run = str(uuid.uuid4())
        self.assertEqual(fixture_output(MARKER + json.dumps({'run': run, 'count': 0}), run)['count'], 0)

    def test_invalid_or_duplicate_fixture_output_refused(self):
        run = str(uuid.uuid4())
        for raw in ('', MARKER + '{}', MARKER + json.dumps({'run': str(uuid.uuid4())}),
                    (MARKER + json.dumps({'run': run}) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Owned visibility fixture protocol failed$'):
                fixture_output(raw, run)



class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@unittest.skipUnless(ENABLED, 'Dedicated visibility fixtures require root serialized opt-in')
class NextCmsVisibilityStage(unittest.TestCase):
    def fixture_command(self, mode, payload=None, action=None):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_VISIBILITY_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_VISIBILITY_MODE=' + mode, '-e', 'WEACT_NEXT_CMS_VISIBILITY_RUN=' + self.run,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-visibility.php";']
        if payload is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_VISIBILITY_INPUT=' + json.dumps(payload, ensure_ascii=False)]
        if action is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_VISIBILITY_ACTION=' + action]
        if mode == 'native-guards-disabled':
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=disabled']
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Owned visibility fixture transport failed: ' + mode) from None
        self.assertEqual(result.returncode, 0, 'Owned visibility fixture operation failed: ' + mode)
        return fixture_output(result.stdout, self.run)

    def request(self, path, payload=None, *, cookie=None, anonymous=False, origin=None, base=None, nonce=None):
        headers = {'Accept': 'application/json'}
        if not anonymous:
            headers['Cookie'] = cookie or self.cookie
        if nonce:
            headers['X-WP-Nonce'] = nonce
        if payload is not None:
            headers.update({'Content-Type': 'application/json', 'Origin': origin or BASE})
        req = urllib.request.Request((base or BASE) + path, headers=headers,
            data=None if payload is None else json.dumps(payload, ensure_ascii=False).encode())
        try:
            response = urllib.request.build_opener(NoRedirect()).open(req, timeout=75)
        except urllib.error.HTTPError as error:
            response = error
        except Exception:
            raise AssertionError('Owned visibility HTTP transport failed') from None
        with response:
            raw = response.read(13 * 1024 * 1024 + 1)
            self.assertLessEqual(len(raw), 13 * 1024 * 1024)
            try:
                body = json.loads(raw)
                if not isinstance(body, dict):
                    raise ValueError()
            except Exception:
                raise AssertionError('Owned visibility HTTP JSON required') from None
            return response.status, response.headers, body

    def private(self, headers):
        self.assertTrue({'private', 'no-store'} <= {x.strip().lower() for x in headers.get('Cache-Control', '').split(',')})
        self.assertIn('cookie', ','.join(headers.get_all('Vary', [])).lower())
        self.assertEqual(headers.get('X-Content-Type-Options'), 'nosniff')

    def create_input(self, title, **changes):
        return {'resource': 'stories.rescue', 'title': self.fixture['titlePrefix'] + title, 'category': 'rescue', 'mutationId': str(uuid.uuid4()), **changes}

    def inspect(self):
        return self.fixture_command('inspect')

    def raw_request(self, base, path, *, data=None, mime=None, anonymous=False, method=None):
        headers = {} if anonymous else {'Cookie': self.cookie}
        if data is not None:
            headers.update({'Content-Type': mime or 'application/json', 'Origin': BASE})
        req = urllib.request.Request(base + path, data=data, headers=headers, method=method)
        try:
            response = urllib.request.build_opener(NoRedirect()).open(req, timeout=75)
        except urllib.error.HTTPError as error:
            response = error
        except Exception:
            raise AssertionError('Owned visibility HTTP transport failed') from None
        with response:
            raw = response.read(13 * 1024 * 1024 + 1)
            self.assertLessEqual(len(raw), 13 * 1024 * 1024)
            return response.status, response.headers, raw

    def detail(self):
        status, _, doc = self.request('/api/cms/detail?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id}))
        self.assertEqual(status, 200)
        return doc

    def save_input(self, doc, intent, **changes):
        return {key: doc[key] for key in ('resource', 'id', 'title', 'category', 'version', 'html')} | {'intent': intent, 'mutationId': str(uuid.uuid4()), **changes}

    def save(self, doc, intent, **changes):
        payload = self.save_input(doc, intent, **changes)
        status, headers, saved = self.request('/api/cms/save', payload)
        self.assertEqual(status, 200, 'Authorized lifecycle save: ' + intent)
        self.private(headers)
        self.assertEqual(saved['id'], doc['id'])
        self.assertNotEqual(saved['version'], doc['version'])
        after = self.inspect()
        self.assertEqual(self.request('/api/cms/save', payload)[0], 200)
        self.assertEqual(self.inspect()['snapshotHash'], after['snapshotHash'], 'Lifecycle replay adds no rows/revisions')
        return saved, after

    def action_input(self, doc, intent, **changes):
        return {'id': doc['id'], 'resource': doc['resource'], 'version': doc['version'], 'intent': intent, 'mutationId': str(uuid.uuid4())} | changes

    @staticmethod
    def scheduled_at(seconds=90):
        return datetime.datetime.fromtimestamp(time.time() + seconds, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    def surfaces(self, *, public=False, search=False):
        status, _, body = self.raw_request(WP_BASE, '/?content=' + self.public_id, anonymous=True)
        self.assertEqual(status, 200 if public else 404)
        status, _, listing = self.raw_request(WP_BASE, '/?view=stories&tab=rescue', anonymous=True)
        self.assertEqual(status, 200)
        self.assertEqual(self.public_id.encode() in listing, public)
        result = self.fixture_command('public-check')
        self.assertEqual((result['public'], result['listed']), (public, public))
        for method in ('GET', 'HEAD'):
            status, _, raw = self.raw_request(WP_BASE, self.public_media, anonymous=True, method=method)
            self.assertEqual(status, 200 if public else 404)
            if public and method == 'GET':
                self.assertEqual(hashlib.sha256(raw).hexdigest(), self.identity['sha'])
            status, headers, raw = self.raw_request(BASE, '/api/cms/media?' + urllib.parse.urlencode(self.identity), method=method)
            self.assertEqual(status, 200)
            self.assertIn('no-store', headers.get('Cache-Control', '').lower())
            if method == 'GET':
                self.assertEqual(hashlib.sha256(raw).hexdigest(), self.identity['sha'])
        status, _, library = self.request('/api/cms/media-library?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id, 'page': 1, 'perPage': 20}))
        self.assertEqual(status, 200)
        self.assertEqual([row['id'] for row in library['items']], [self.identity['attachment']])
        if search:
            status, _, results = self.request('/wp-json/weact/v1/search?' + urllib.parse.urlencode({'q': self.fixture['titlePrefix'].strip(), 'page': 1, 'mode': 'results'}), anonymous=True, base=WP_BASE)
            self.assertEqual(status, 200)
            matches = [row for row in results['items'] if urllib.parse.parse_qs(urllib.parse.urlsplit(row['url']).query).get('content') == [self.public_id]]
            self.assertEqual(len(matches), int(public))

    def worker(self, doc, job):
        result = self.fixture_command('run-worker', {'id': int(doc['id'][3:]), 'job': job})
        if result.get('result') == 'error' and result.get('status') not in (401, 403, 409):
            print('WEACT_NEXT_CMS_VISIBILITY_WORKER_ALERT=' + json.dumps({key: result.get(key) for key in ('status', 'errorCode', 'counterDelta', 'savePostHits', 'createdRevisionCount', 'canonicalMatch')}, sort_keys=True), flush=True)
        return result

    def restricted_history_and_trash(self, doc):
        status, _, history = self.request('/api/cms/revisions?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id}))
        self.assertEqual(status, 200)
        self.assertFalse(history['canRestore'])
        self.assertEqual(self.request('/api/cms/revision?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id, 'revisionId': self.revision_id}))[0], 403)
        payload = {key: doc[key] for key in ('id', 'resource', 'version')} | {'mutationId': str(uuid.uuid4())}
        self.assertEqual(self.request('/api/cms/trash', payload)[0], 403)
        self.assertFalse(doc['trash']['trash'] or doc['trash']['untrash'])

    def deny(self, doc, intent):
        before = self.inspect()['snapshotHash']
        payload = self.action_input(doc, intent, **({'scheduledAt': self.scheduled_at()} if intent == 'schedule' else {}))
        required = ('deny-editPrivate',) if intent in ('private', 'draft') else (('deny-editScheduled', 'deny-runSchedule') if intent == 'schedule' else ('deny-editScheduled',))
        for mode in ('deny-publish', 'deny-edit', 'deny-view', 'remove-visibility', 'expire-visibility', 'wrong-visibility', 'deny-visibility-action') + required:
            try:
                self.fixture_command(mode, action=intent)
                self.assertEqual(self.request('/api/cms/visibility', payload)[0], 403, 'Visibility grant/policy denial: ' + mode)
            finally:
                self.fixture_command('restore')
            self.assertEqual(self.inspect()['snapshotHash'], before)

    def races(self, doc, intent):
        before = self.inspect()['snapshotHash']
        for mode, expected in [('late-policy-race', 403), ('late-disabled-race', 401), ('late-grant-race', 403)]:
            payload = self.action_input(doc, intent, **({'scheduledAt': self.scheduled_at()} if intent == 'schedule' else {}))
            result = self.fixture_command(mode, payload)
            self.assertEqual((result['status'], result['hits']), (expected, 1), 'Late visibility auth fence: ' + mode)
            self.assertGreater(result['createdNativeRows'], 0)
            self.assertTrue(result['crossConnection'] and result['canonicalMatch'] and result['rolledBackCachesEvicted'] and result['unchanged'])
            self.assertEqual(self.inspect()['snapshotHash'], before)

    def transition(self, doc, intent, *, parallel=False, scheduled_at=None):
        before = self.inspect()['documents'][0]
        payload = self.action_input(doc, intent, **({'scheduledAt': scheduled_at or self.scheduled_at()} if intent == 'schedule' else {}))
        if parallel:
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                replies = list(pool.map(lambda _: self.request('/api/cms/visibility', payload), range(2)))
            self.assertEqual([row[0] for row in replies], [200, 200])
            self.assertEqual(replies[0][2]['version'], replies[1][2]['version'])
            _, headers, current = replies[0]
        else:
            status, headers, current = self.request('/api/cms/visibility', payload)
            self.assertEqual(status, 200, 'Authorized visibility change: ' + intent)
        self.private(headers)
        target = {'private': 'private', 'draft': 'draft', 'schedule': 'future', 'cancelSchedule': 'draft'}[intent]
        self.assertEqual(current['status'], target)
        self.assertEqual(current['id'], doc['id'])
        self.assertNotEqual(current['version'], doc['version'])
        inspected = self.inspect()
        native = inspected['documents'][0]
        self.assertEqual((native['bodyHash'], native['title']), (before['bodyHash'], before['title']))
        if intent == 'schedule':
            self.assertEqual(native['schedule']['scheduledAt'], payload['scheduledAt'])
            self.assertEqual(current['scheduledAt'], payload['scheduledAt'])
            self.assertEqual((inspected['customJobs'], inspected['nativeFutureJobs']), (1, 0))
        else:
            self.assertEqual((native['date'], native['dateGmt']), (before['date'], before['dateGmt']))
            self.assertEqual(inspected['customJobs'], 0)
        self.assertEqual(native['counter'], before['counter'] + 1)
        self.assertEqual(self.request('/api/cms/visibility', payload)[0], 200)
        self.assertEqual(self.inspect()['snapshotHash'], inspected['snapshotHash'])
        return current, payload

    def test_private_schedule_worker_public_fences_and_owned_cleanup(self):
        self.assertIn(BASE, ('http://localhost:18082', 'http://127.0.0.1:18082'))
        self.run = str(uuid.uuid4())
        proof = {}
        try:
            self.fixture = self.fixture_command('setup')
            self.assertFalse(self.fixture['nativeEditCap'] or self.fixture['nativeUploadCap'])
            self.cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['cookieValue'], safe='')
            status, _, doc = self.request('/api/cms/create', self.create_input('공개 범위 검증 글'))
            self.assertEqual(status, 200)
            self.doc_id = doc['id']
            initial = self.inspect()
            self.public_id = initial['documents'][0]['publicId']
            status, _, history = self.request('/api/cms/revisions?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': self.doc_id}))
            self.assertEqual(status, 200)
            self.revision_id = history['items'][0]['id']
            query = {'resource': 'stories.rescue', 'id': doc['id'], 'version': doc['version'], 'mutationId': str(uuid.uuid4())}
            status, _, raw = self.raw_request(BASE, '/api/cms/media-upload?' + urllib.parse.urlencode(query), data=synthetic_png(), mime='image/png')
            self.assertEqual(status, 200)
            self.identity = json.loads(raw)['asset']['image']
            identity = self.identity
            src = '/api/cms/media?' + urllib.parse.urlencode(identity)
            body = '<p>공개 범위 전환 전후 보존할 본문</p><figure data-weact-photo="1" data-attachment="' + str(identity['attachment']) + '" data-uuid="' + identity['uuid'] + '" data-version="1" data-sha="' + identity['sha'] + '"><img src="' + html.escape(src, quote=True) + '" alt="공개 범위 검증 사진"/><figcaption>소유한 검증 사진</figcaption></figure>'
            doc, prepared = self.save(doc, 'draft', html=body)
            inventory_hash = prepared['inventoryHash']
            self.public_media = '/wp-json/weact/v1/cms-media/' + self.doc_id[3:] + '/' + str(identity['attachment']) + '/' + identity['uuid'] + '/v1/' + identity['sha'] + '/detail_960.webp'
            control_cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['controlCookieValue'], safe='')
            payload = self.action_input(doc, 'private')
            before = self.inspect()['snapshotHash']
            self.assertEqual(self.request('/api/cms/visibility', payload, anonymous=True)[0], 401)
            self.assertEqual(self.request('/api/cms/visibility', payload, cookie=control_cookie)[0], 403)
            for bad in ({}, payload | {'status': 'private'}, payload | {'intent': 'publish'}, payload | {'scheduledAt': self.scheduled_at()}, payload | {'mutationId': 'invalid'}):
                self.assertEqual(self.request('/api/cms/visibility', bad)[0], 400)
            self.assertEqual(self.request('/api/cms/visibility', self.action_input(doc, 'schedule', scheduledAt='2026-02-30T12:00:00Z'))[0], 400)
            for date in (self.scheduled_at(-5), self.scheduled_at(20), self.scheduled_at(366*86400), self.scheduled_at(7200)):
                self.assertEqual(self.request('/api/cms/visibility', self.action_input(doc, 'schedule', scheduledAt=date))[0], 422)
            self.assertEqual(self.inspect()['snapshotHash'], before)
            for intent in ('private', 'schedule'):
                self.deny(doc, intent)
                self.races(doc, intent)
            for mode in ('native-guards', 'native-guards-disabled'):
                guards = self.fixture_command(mode)
                self.assertTrue(guards['updateBlocked'] and guards['unchanged'])
            doc, _ = self.transition(doc, 'private', parallel=True)
            self.surfaces()
            self.restricted_history_and_trash(doc)
            private_before = self.inspect()['documents'][0]
            doc, _ = self.save(doc, 'save', title=doc['title'] + ' private')
            private_after = self.inspect()['documents'][0]
            self.assertEqual((private_after['status'], private_after['date'], private_after['dateGmt']), ('private', private_before['date'], private_before['dateGmt']))
            try:
                self.fixture_command('deny-editPrivate')
                self.assertEqual(self.request('/api/cms/save', self.save_input(doc, 'save'))[0], 403)
            finally:
                self.fixture_command('restore')
            doc, _ = self.transition(doc, 'draft')
            doc, schedule_payload = self.transition(doc, 'schedule', scheduled_at=self.scheduled_at(180))
            scheduled = self.inspect()['documents'][0]
            self.restricted_history_and_trash(doc)
            job = scheduled['schedule']['job']
            self.assertEqual(self.worker(doc, job)['result'], 'noop')
            for mode in ('native-guards', 'native-guards-disabled'):
                guards = self.fixture_command(mode)
                self.assertTrue(guards['updateBlocked'] and guards['unchanged'])
            doc, _ = self.save(doc, 'save', title=doc['title'] + ' future')
            future_saved = self.inspect()['documents'][0]
            self.assertEqual((future_saved['status'], future_saved['date'], future_saved['dateGmt'], future_saved['schedule']), ('future', scheduled['date'], scheduled['dateGmt'], scheduled['schedule']))
            self.surfaces()
            try:
                self.fixture_command('deny-editScheduled')
                self.assertEqual(self.request('/api/cms/save', self.save_input(doc, 'save'))[0], 403)
            finally:
                self.fixture_command('restore')
            self.deny(doc, 'cancelSchedule')
            doc, _ = self.transition(doc, 'cancelSchedule')
            self.assertEqual(self.worker(doc, job)['result'], 'noop')
            self.assertEqual(self.worker(doc, str(uuid.uuid4()))['result'], 'noop')
            self.assertEqual(self.request('/api/cms/visibility', schedule_payload)[0], 409)
            self.assertEqual(self.request('/api/cms/visibility', self.action_input(doc, 'cancelSchedule'))[0], 422)
            self.browser_visibility()
            doc = self.detail()
            doc, _ = self.transition(doc, 'schedule')
            due = self.inspect()['documents'][0]
            job = due['schedule']['job']
            self.assertEqual(self.worker(doc, job)['result'], 'noop')
            deadline = datetime.datetime.strptime(due['schedule']['scheduledAt'], '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=datetime.timezone.utc).timestamp()
            while time.time() <= deadline:
                time.sleep(min(20, max(0.05, deadline + 0.25 - time.time())))
            before = self.inspect()['snapshotHash']
            for mode, expected in (('deny-publish', 403), ('remove-visibility', 403), ('expire-visibility', 403), ('deny-runSchedule', 403), ('disable', 401)):
                try:
                    self.fixture_command(mode)
                    denied = self.worker(doc, job)
                    self.assertEqual((denied['result'], denied['status'], denied['unchanged']), ('error', expected, True))
                finally:
                    self.fixture_command('restore')
                self.assertEqual(self.inspect()['snapshotHash'], before)
            try:
                self.fixture_command('revoke-token')
                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                    workers = list(pool.map(lambda _: self.worker(doc, job), range(2)))
            finally:
                self.fixture_command('restore')
            self.assertEqual(sum(row['result'] == 'published' for row in workers), 1)
            self.assertTrue(all(row['delegateNoCookie'] for row in workers))
            self.assertTrue(all(row['result'] in ('published', 'noop') or row['status'] == 409 for row in workers))
            current = self.inspect()['documents'][0]
            self.assertEqual((current['status'], current['date'], current['dateGmt'], current['counter']), ('publish', due['date'], due['dateGmt'], due['counter'] + 1))
            self.assertEqual(self.worker(doc, job)['result'], 'noop')
            self.fixture_command('index-own')
            self.surfaces(public=True, search=True)
            doc = self.detail()
            doc, _ = self.transition(doc, 'private')
            self.surfaces(search=True)
            doc, _ = self.transition(doc, 'draft')
            self.surfaces(search=True)
            final = self.inspect()
            self.assertEqual((final['postCount'], final['attachments'], final['objects'], final['customJobs'], final['nativeFutureJobs']), (1, 1, 5, 0, 0))
            self.assertEqual((final['documents'][0]['counter'], final['revisionCount']), (20, 39))
            self.assertEqual(final['inventoryHash'], inventory_hash)
            proof = {'canonicalSaves': 19, 'browserViewports': 2, 'lateCrossConnectionRollbacks': 6, 'uploads': 1, 'newS3Objects': 5, 'nativeRevisions': 39,
                     'privateAndScheduledOrdinarySave': True, 'earlyCanceledStaleJobsNoPublish': True, 'dueConcurrentWorkerOnePublish': True,
                     'workerLiveGrantPolicyDisabledChecks': True, 'workerDelegateSurvivesSessionLogout': True, 'publicPrivateLibrarySearchFences': True, 'noNativeFutureCron': True}
        finally:
            result = self.fixture_command('cleanup')
            self.assertEqual(result['residual'], dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0))
            print('WEACT_NEXT_CMS_VISIBILITY_CLEANUP=' + json.dumps(result['residual'], sort_keys=True))
        print('WEACT_NEXT_CMS_VISIBILITY_PROOF=' + json.dumps(proof | {'residual': result['residual']}, sort_keys=True))

    def browser_visibility(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    before = self.inspect()['documents'][0]
                    context = browser.new_context(viewport={'width': width, 'height': 900}, timezone_id='Asia/Seoul')
                    try:
                        context.add_cookies([{'name': self.fixture['cookieName'], 'value': urllib.parse.quote(self.fixture['cookieValue'], safe=''), 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page()
                        self.assertEqual(page.goto(BASE + '/admin').status, 200)
                        self.browser_open(page)
                        editor = page.locator('.ProseMirror')
                        editor.locator('p').first.fill('저장하지 않은 공개 상태 전 입력 ' + str(width))
                        panel = page.get_by_role('region', name='공개 상태 관리', exact=True)
                        requests = []
                        page.on('request', lambda request: requests.append(True) if '/api/cms/visibility' in request.url and request.method == 'POST' else None)
                        page.once('dialog', lambda dialog: dialog.dismiss())
                        panel.get_by_role('button', name='비공개로 전환', exact=True).click()
                        self.assertEqual(requests, [])
                        self.assertIn('저장하지 않은 공개 상태 전 입력 ' + str(width), editor.inner_text())
                        if width == 375:
                            editor.dispatch_event('compositionstart', {'data': '검증'})
                            page.wait_for_function("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='비공개로 전환'&&b.disabled)")
                            editor.dispatch_event('compositionend', {'data': '검증'})
                            snapshot = self.inspect()['snapshotHash']
                            try:
                                self.fixture_command('deny-publish')
                                page.once('dialog', lambda dialog: dialog.accept())
                                with page.expect_response(lambda response: '/api/cms/visibility' in response.url and response.request.method == 'POST') as failed:
                                    panel.get_by_role('button', name='비공개로 전환', exact=True).click()
                                self.assertEqual(failed.value.status, 403)
                                panel.get_by_role('alert').wait_for()
                                self.assertIn('저장하지 않은 공개 상태 전 입력 ' + str(width), editor.inner_text())
                                self.assertEqual(self.inspect()['snapshotHash'], snapshot)
                            finally:
                                self.fixture_command('restore')
                        busy_checks = []
                        def delayed(route):
                            page.wait_for_function("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='처리 중…'&&b.disabled)")
                            busy_checks.append(page.locator('[data-revision-editor-lock][inert]').count() == 1)
                            response = route.fetch()
                            route.fulfill(response=response)
                        page.route('**/api/cms/visibility', delayed)
                        page.once('dialog', lambda dialog: dialog.accept())
                        with page.expect_response(lambda response: '/api/cms/visibility' in response.url and response.request.method == 'POST') as saved:
                            panel.get_by_role('button', name='비공개로 전환', exact=True).click()
                        self.assertEqual(saved.value.status, 200)
                        page.unroute('**/api/cms/visibility', delayed)
                        self.assertEqual(busy_checks, [True])
                        page.get_by_text('비공개로 전환했습니다.', exact=True).wait_for()
                        self.assertEqual(self.inspect()['documents'][0]['bodyHash'], before['bodyHash'])
                        self.assertNotIn('저장하지 않은 공개 상태 전 입력 ' + str(width), editor.inner_text())
                        self.assertEqual(page.get_by_role('button', name='게시', exact=True).count(), 0)
                        self.assertEqual(page.get_by_role('button', name='휴지통으로 이동', exact=True).count(), 0)
                        self.surfaces()
                        page.reload()
                        self.browser_open(page)
                        self.assertEqual(editor.locator('figure[data-weact-photo="1"]').count(), 1)
                        page.wait_for_function("Array.from(document.querySelectorAll('.ProseMirror img')).length===1&&Array.from(document.querySelectorAll('.ProseMirror img')).every(i=>i.complete&&i.naturalWidth>0)")
                        page.once('dialog', lambda dialog: dialog.accept())
                        with page.expect_response(lambda response: '/api/cms/visibility' in response.url and response.request.method == 'POST') as drafted:
                            panel.get_by_role('button', name='초안으로 전환', exact=True).click()
                        self.assertEqual(drafted.value.status, 200)
                        page.get_by_text('초안으로 전환했습니다.', exact=True).wait_for()
                        scheduled = (datetime.datetime.now(ZoneInfo('Asia/Seoul')) + datetime.timedelta(minutes=4)).replace(second=0, microsecond=0)
                        panel.get_by_label('예약 일시', exact=True).fill(scheduled.strftime('%Y-%m-%dT%H:%M'))
                        page.once('dialog', lambda dialog: dialog.dismiss())
                        count = len(requests)
                        panel.get_by_role('button', name='예약 게시', exact=True).click()
                        self.assertEqual(len(requests), count)
                        page.once('dialog', lambda dialog: dialog.accept())
                        with page.expect_response(lambda response: '/api/cms/visibility' in response.url and response.request.method == 'POST') as future:
                            panel.get_by_role('button', name='예약 게시', exact=True).click()
                        self.assertEqual(future.value.status, 200)
                        page.get_by_text('예약 게시를 설정했습니다.', exact=True).wait_for()
                        expected_utc = scheduled.astimezone(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
                        self.assertEqual(panel.locator('time').get_attribute('datetime'), expected_utc)
                        self.assertIn('Asia/Seoul', panel.inner_text())
                        self.assertEqual(page.get_by_role('button', name='게시', exact=True).count(), 0)
                        self.assertEqual(page.get_by_role('button', name='휴지통으로 이동', exact=True).count(), 0)
                        self.surfaces()
                        page.reload()
                        self.browser_open(page)
                        self.assertEqual(panel.locator('time').get_attribute('datetime'), expected_utc)
                        page.once('dialog', lambda dialog: dialog.dismiss())
                        count = len(requests)
                        panel.get_by_role('button', name='예약 취소', exact=True).click()
                        self.assertEqual(len(requests), count)
                        page.once('dialog', lambda dialog: dialog.accept())
                        with page.expect_response(lambda response: '/api/cms/visibility' in response.url and response.request.method == 'POST') as canceled:
                            panel.get_by_role('button', name='예약 취소', exact=True).click()
                        self.assertEqual(canceled.value.status, 200)
                        page.get_by_text('예약을 취소하고 초안으로 전환했습니다.', exact=True).wait_for()
                        current = self.inspect()['documents'][0]
                        self.assertEqual((current['bodyHash'], current['status']), (before['bodyHash'], 'draft'))
                        self.assertEqual(current['dateGmt'], expected_utc.replace('T', ' ').removesuffix('Z'))
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
                        page.reload()
                        self.browser_open(page)
                        self.assertEqual(editor.locator('figure[data-weact-photo="1"]').count(), 1)
                    finally:
                        context.close()
            finally:
                browser.close()

    def browser_open(self, page):
        doc = self.detail()
        if doc['status'] != 'draft':
            page.get_by_role('combobox', name='상태', exact=True).select_option(doc['status'])
        with page.expect_response(lambda response: '/api/cms/items?' in response.url and urllib.parse.parse_qs(urllib.parse.urlsplit(response.url).query).get('q') == [doc['title']]):
            page.get_by_role('textbox', name='제목 검색', exact=True).fill(doc['title'])
        row = page.get_by_role('row').filter(has=page.get_by_text(doc['title'], exact=True))
        self.assertEqual(row.count(), 1)
        row.get_by_role('button', name='수정', exact=True).click()
        page.locator('.ProseMirror').wait_for()


if __name__ == '__main__':
    unittest.main()
