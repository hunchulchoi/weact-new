"""Opt-in CP63 table-save proof. Only exact actor-owned fixture rows are removed.

Private cookies, HTML and subprocess stderr stay in memory; failures emit no URLs,
request bodies, credentials, screenshots or HAR. Root must serialize execution.
"""
import hashlib
import html
from html.parser import HTMLParser
import json
import os
import pathlib
import re
import subprocess
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_NEXT_CMS_TABLE_SAVE_JSON='
BASE = os.environ.get('WEACT_NEXT_CMS_TABLE_SAVE_TEST_URL')
WP_BASE = os.environ.get('WEACT_NEXT_CMS_TABLE_SAVE_WP_URL', 'http://localhost:18080')
ENABLED = (BASE and os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1'
           and os.environ.get('WEACT_NEXT_CMS_TABLE_SAVE_TEST_ALLOW') == '1')


def fixture_output(output, run):
    try:
        rows = [line[len(MARKER):] for line in output.splitlines() if line.startswith(MARKER)]
        if len(rows) != 1 or str(uuid.UUID(run, version=4)) != run:
            raise ValueError()
        result = json.loads(rows[0])
        if not isinstance(result, dict) or result.get('run') != run:
            raise ValueError()
        return result
    except Exception:
        raise AssertionError('Owned table fixture protocol failed') from None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def cell(text='', *, tag='td', colspan=1, rowspan=1, markup=None):
    return {'tag': tag, 'colspan': colspan, 'rowspan': rowspan, 'html': '<p>' + html.escape(text, quote=True) + '</p>' if markup is None else markup}


def table_html(rows):
    return '<table data-weact-table="1"><tbody>' + ''.join('<tr>' + ''.join('<' + c['tag'] + ' colspan="' + str(c['colspan']) + '" rowspan="' + str(c['rowspan']) + '">' + c['html'] + '</' + c['tag'] + '>' for c in row) + '</tr>' for row in rows) + '</tbody></table>'


def table_body(rows):
    return '<p>표 앞 본문</p>' + table_html(rows) + '<p>표 뒤 본문</p>'


def table_shapes(raw):
    class Parser(HTMLParser):
        def __init__(self):
            super().__init__(convert_charrefs=True)
            self.tables, self.rows, self.row, self.current = [], None, None, None
        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if tag == 'table':
                if self.rows is not None:
                    raise ValueError('Invalid table rectangle')
                self.rows = []
            elif self.rows is not None and tag == 'tr':
                self.row = []
                self.rows.append(self.row)
            elif self.row is not None and tag in ('th', 'td'):
                self.current = {'tag': tag, 'colspan': int(attrs.get('colspan', '1')), 'rowspan': int(attrs.get('rowspan', '1')), 'html': '', 'text': ''}
                self.row.append(self.current)
            elif self.current is not None:
                if tag not in ('p', 'strong', 'em', 'u', 's', 'br') or attrs:
                    raise ValueError('Invalid table rectangle')
                self.current['html'] += '<br />' if tag == 'br' else '<' + tag + '>'
        def handle_data(self, data):
            if self.current is not None:
                self.current['text'] += data
                self.current['html'] += html.escape(data, quote=True).replace('&#x27;', '&#039;')
        def handle_endtag(self, tag):
            if tag in ('td', 'th'):
                self.current = None
            elif tag == 'tr':
                self.row = None
            elif tag == 'table':
                self.tables.append(self.rows)
                self.rows = None
            elif self.current is not None and tag in ('p', 'strong', 'em', 'u', 's'):
                self.current['html'] += '</' + tag + '>'
    parser = Parser()
    parser.feed(raw)
    parser.close()
    out = []
    for rows in parser.tables:
        if not 1 <= len(rows) <= 50:
            raise ValueError('Invalid table rectangle')
        occupied, physical = set(), 0
        for y, row in enumerate(rows):
            x = 0
            for c in row:
                while (y, x) in occupied:
                    x += 1
                if not 1 <= c['colspan'] <= 20 or not 1 <= c['rowspan'] <= 20 or x + c['colspan'] > 20 or y + c['rowspan'] > len(rows):
                    raise ValueError('Invalid table rectangle')
                for dy in range(c['rowspan']):
                    for dx in range(c['colspan']):
                        pos = (y + dy, x + dx)
                        if pos in occupied:
                            raise ValueError('Invalid table rectangle')
                        occupied.add(pos)
                x += c['colspan']
                physical += 1
        width = max((x + 1 for _, x in occupied), default=0)
        if not 1 <= width <= 20 or physical > 1000 or occupied != {(y, x) for y in range(len(rows)) for x in range(width)}:
            raise ValueError('Invalid table rectangle')
        native = table_html(rows).replace(' data-weact-table="1"', '', 1)
        out.append({'native': native, 'rows': rows, 'height': len(rows), 'width': width, 'cells': physical})
    return out


@unittest.skipUnless(ENABLED, 'Dedicated table fixtures require root serialized opt-in')
class NextCmsTableSaveStage(unittest.TestCase):
    def fixture_command(self, mode, *, expected=None, save_input=None):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_TABLE_SAVE_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_TABLE_SAVE_MODE=' + mode,
                '-e', 'WEACT_NEXT_CMS_TABLE_SAVE_RUN=' + self.run_id,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-table-save.php";']
        if expected is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_TABLE_SAVE_EXPECT=' + json.dumps(expected, ensure_ascii=False)]
        if save_input is not None:
            args[args.index('wpcli'):args.index('wpcli')] = ['-e', 'WEACT_NEXT_CMS_TABLE_SAVE_INPUT=' + json.dumps(save_input, ensure_ascii=False)]
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=120)
        except Exception:
            raise AssertionError('Owned table fixture process failed: ' + mode) from None
        self.assertEqual(result.returncode, 0, 'Owned table fixture operation failed: ' + mode)
        return fixture_output(result.stdout, self.run_id)

    def request(self, base, path, *, data=None, mime='image/png', origin=None,
                authenticated=True, nonce=None, method=None):
        headers = {'Accept': '*/*'}
        if authenticated:
            headers['Cookie'] = self.cookie
        if nonce:
            headers['X-WP-Nonce'] = nonce
        if data is not None:
            headers.update({'Content-Type': mime, 'Origin': origin or BASE})
        request = urllib.request.Request(base + path, data=data, headers=headers,
                                         method=method or ('POST' if data is not None else 'GET'))
        try:
            response = urllib.request.build_opener(NoRedirect()).open(request, timeout=75)
        except urllib.error.HTTPError as error:
            response = error
        except Exception:
            raise AssertionError('Owned table HTTP transport failed') from None
        with response:
            body = response.read(13 * 1024 * 1024 + 1)
            self.assertLessEqual(len(body), 13 * 1024 * 1024, 'Bounded response required')
            return response.status, response.headers, body

    def parsed(self, raw):
        try:
            value = json.loads(raw)
            if not isinstance(value, dict):
                raise ValueError()
            return value
        except Exception:
            raise AssertionError('Owned table JSON response invalid') from None

    def assert_private(self, headers):
        self.assertTrue({'private', 'no-store'} <= {part.strip().lower() for part in headers.get('Cache-Control', '').split(',')}, 'Private no-store response required')
        self.assertIn('cookie', ','.join(headers.get_all('Vary', [])).lower())
        self.assertEqual(headers.get('X-Content-Type-Options'), 'nosniff')

    def detail(self):
        status, _, raw = self.request(BASE, '/api/cms/detail?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': 'wp:' + str(self.fixture['post'])}))
        self.assertEqual(status, 200, 'Owned table draft detail required')
        return self.parsed(raw)

    def save_input(self, doc, body, **changes):
        return {key: doc[key] for key in ('resource', 'id', 'version', 'title', 'category')} | {
            'html': body, 'intent': 'draft', 'mutationId': str(uuid.uuid4()), **changes}

    def save_request(self, payload):
        return self.request(BASE, '/api/cms/save', data=json.dumps(payload, ensure_ascii=False).encode(), mime='application/json')


    def checked_inspection(self, counter, body):
        return self.fixture_command('inspect', expected={'counter': counter, 'tables': [table['native'] for table in table_shapes(body)]})

    def checked_save(self, doc, body, counter):
        payload = self.save_input(doc, body)
        status, headers, raw = self.save_request(payload)
        self.assertEqual(status, 200, 'Authorized own table save failed')
        self.assert_private(headers)
        saved = self.parsed(raw)
        self.assertNotEqual(saved['version'], doc['version'])
        self.assertEqual(table_shapes(saved['html']), table_shapes(body), 'Logical shape/cell formatting/text must survive source conversion')
        self.assertTrue(saved['compatibility']['editable'] and saved['operations']['edit'])
        inspected = self.checked_inspection(counter, body)
        self.assertTrue(inspected['projectionMatches'] and inspected['legacyUnchanged'])
        self.assertEqual(inspected['attachments'], 0)
        self.assertEqual(inspected['s3Writes'], 0)
        status, _, replay = self.save_request(payload)
        self.assertEqual(status, 200, 'Exact table save replay failed')
        self.assertEqual(self.parsed(replay)['version'], saved['version'])
        self.assertEqual(self.checked_inspection(counter, body), inspected, 'Replay must not add receipts/revisions')
        reopened = self.detail()
        self.assertEqual(reopened['version'], saved['version'])
        self.assertEqual(table_shapes(reopened['html']), table_shapes(body))
        return reopened, inspected

    def test_table_native_snapshots_mutations_rollback_and_cleanup(self):
        self.assertIn(BASE, ('http://localhost:18082', 'http://127.0.0.1:18082'))
        self.assertIn(WP_BASE, ('http://localhost:18080', 'http://127.0.0.1:18080'))
        self.run_id = str(uuid.uuid4())
        self.fixture, self.proof = None, {}
        try:
            self.fixture = self.fixture_command('create')
            self.assertFalse(self.fixture['nativeEditCap'])
            self.assertFalse(self.fixture['nativeUploadCap'])
            self.cookie = self.fixture['cookieName'] + '=' + urllib.parse.quote(self.fixture['cookieValue'], safe='')
            doc = self.detail()
            self.assertTrue(doc['operations']['edit'] and doc['compatibility']['editable'])
            status, _, raw = self.request(BASE, '/api/cms/detail?' + urllib.parse.urlencode({'resource': 'stories.rescue', 'id': 'wp:' + str(self.fixture['legacy'])}))
            self.assertEqual(status, 200)
            legacy = self.parsed(raw)
            self.assertFalse(legacy['compatibility']['editable'])
            self.assertEqual(self.save_request(self.save_input(legacy, '<p>저장하지 않을 변경</p>'))[0], 422)
            original = self.checked_inspection(0, doc['html'])
            rich = '<p><strong>  구조  &amp;amp; &lt;text&gt; 🐶\t줄\n다음  </strong><br /><em>둘</em><u>밑줄</u><s>취소</s></p>'
            simple_rows = [[cell('머리글 A', tag='th'), cell('머리글 B', tag='th')], [cell(markup=rich), cell('따옴표 "\' &amp; 🐶')]]
            body = table_body(simple_rows)
            invalid = [body.replace('data-weact-table="1"', 'data-weact-table="2"'),
                       body.replace('<table ', '<table style="width:100%" ', 1),
                       body.replace('<p><strong>', '<p><a href="https://example.org/">', 1).replace('</strong>', '</a>', 1),
                       body.replace('<strong>', '<div>', 1).replace('</strong>', '</div>', 1),
                       body.replace('<tbody>', '<thead>', 1).replace('</tbody>', '</thead>', 1),
                       body.replace('colspan="1"', 'colspan="0"', 1),
                       body.replace('rowspan="1"', 'rowspan="21"', 1),
                       body.replace(' rowspan="1"', '', 1),
                       table_body([[cell('둘', colspan=2)], [cell('빈칸')]]),
                       table_body([[cell('세로', rowspan=2), cell('하나'), cell('세로둘', rowspan=2)], [cell('겹침', colspan=2)]]),
                       table_body([[cell('범위', rowspan=2)]]),
                       table_body([[cell('폭', colspan=21)]]),
                       table_body([[cell('행')] for _ in range(51)]),
                       '<table data-weact-table="1"><tbody><tr><td colspan="1" rowspan="1"><p>' + table_html([[cell('중첩')]]) + '</p></td></tr></tbody></table>']
            invalid.extend(table_body([[cell(markup='<p>' + entity + '</p>')]]) for entity in (
                'bare & text', '&hopf;', '&copy', '&#128;', '&#0;', '&#xD800;', '&#xFFFF;', '&#x110000;'))
            for invalid_body in invalid:
                self.assertEqual(self.save_request(self.save_input(doc, invalid_body))[0], 422, 'Unsupported table must refuse')
                self.assertEqual(self.checked_inspection(0, doc['html']), original, 'Refused table must preserve body/version/history/receipt/projection')
            for mode, expected in [('late-policy-race', 403), ('late-token-race', 401)]:
                evidence = self.fixture_command(mode, save_input=self.save_input(doc, body))
                safe = {key: evidence[key] for key in ('hits', 'revoked', 'canonicalMatch', 'status', 'unchanged', 'rolledBackRevisionsEvicted', 'createdRevisions')}
                self.assertEqual(evidence['status'], expected, 'Late table race classification ' + json.dumps(safe, sort_keys=True))
                self.assertEqual(evidence['hits'], 1)
                self.assertTrue(evidence['crossConnection'] and evidence['revoked'] and evidence['canonicalMatch'] and evidence['unchanged'] and evidence['rolledBackRevisionsEvicted'])
                self.assertGreater(evidence['createdRevisions'], 0)
                self.assertEqual(self.checked_inspection(0, doc['html']), original)
            first_version = doc['version']
            doc, first = self.checked_save(doc, body, 1)
            self.assertNotEqual(first['bodyHash'], hashlib.sha256(body.encode()).hexdigest())
            merged_rows = [[cell('  머리글  A\t탭\n다음  ', tag='th'), cell('머리글 B', tag='th'), cell('머리글 C', tag='th')],
                           [cell('세로 합치기 🐶', rowspan=2), cell('가로 합치기 &amp; <text>', colspan=2)],
                           [cell('아래 둘'), cell('아래 셋')]]
            merged_body = table_body(merged_rows)
            doc, second = self.checked_save(doc, merged_body, 2)
            self.assertEqual(self.save_request(self.save_input(doc, invalid[0], version=first_version))[0], 409)
            self.assertEqual(self.checked_inspection(2, merged_body), second)
            status, _, raw = self.request(BASE, '/api/cms/items?resource=stories.rescue&page=1&perPage=50')
            self.assertEqual(status, 200)
            real = next((item for item in self.parsed(raw)['items'] if item['sourceId'] not in (self.fixture['post'], self.fixture['legacy'])), None)
            self.assertIsNotNone(real)
            self.assertFalse(real['operations']['edit'])
            self.assertEqual(self.save_request(self.save_input(real, body))[0], 403)
            self.browser_check(counter=2)
            final = self.fixture_command('inspect')
            self.assertEqual(final['counter'], 6)
            self.assertEqual(final['tables'], [])
            self.assertTrue(final['legacyUnchanged'] and final['projectionMatches'])
            self.assertEqual(final['attachments'], 0)
            self.proof = {'canonicalSaves': 6, 'viewports': 2, 'lateCrossConnectionRaces': 2, 'tableStructureTextPreserved': True,
                          'legacyProtectedUnchanged': True, 'nativeProjectionMatches': True,
                          'originalBodyPreserved': final['originalBodyHash'] == original['bodyHash'], 'uploads': 0, 's3Writes': 0}
        finally:
            cleaned = self.fixture_command('cleanup')
            self.assertEqual(cleaned.get('residual'), dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0))
            print('WEACT_NEXT_CMS_TABLE_SAVE_CLEANUP=' + json.dumps(cleaned['residual'], sort_keys=True))
            self.fixture = None
        print('WEACT_NEXT_CMS_TABLE_SAVE_PROOF=' + json.dumps({**self.proof, 'residual': cleaned['residual']}, sort_keys=True))

    def browser_check(self, counter):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                for width in (375, 1440):
                    doc = self.detail()
                    context = browser.new_context(viewport={'width': width, 'height': 900})
                    try:
                        context.add_cookies([{'name': self.fixture['cookieName'], 'value': urllib.parse.quote(self.fixture['cookieValue'], safe=''), 'url': BASE, 'httpOnly': True, 'sameSite': 'Lax'}])
                        page = context.new_page()
                        errors = []
                        page.on('pageerror', lambda _: errors.append(True))
                        self.assertEqual(page.goto(BASE + '/admin').status, 200)
                        self.browser_open(page)
                        table = page.locator('.ProseMirror table[data-weact-table="1"]')
                        if table.count():
                            self.assertEqual(self.browser_shape(page), table_shapes(doc['html']), 'Saved literal whitespace must survive editor opening')
                            table.locator('td,th').first.click()
                            self.table_action(page, '표 삭제')
                            self.assertEqual(table.count(), 0)
                        page.locator('.ProseMirror p').last.click()
                        page.keyboard.press('Control+End')
                        page.get_by_role('toolbar', name='서식 도구', exact=True).get_by_role('button', name='표', exact=True).click()
                        table.wait_for()
                        self.assertEqual(table.locator('tr').count(), 3)
                        self.assertEqual(table.locator('td,th').count(), 9)
                        self.assertEqual(table.locator('tr').first.locator('th').count(), 3)
                        literal = '  표  ' + str(width) + ' &amp; "quotes" “동행” <text> 🐶\u00a0\t탭\n다음  '
                        table.locator('tr').first.locator('p').first.fill(literal)
                        self.table_action(page, '행 아래에 추가')
                        self.assertEqual(table.locator('tr').count(), 4)
                        table.locator('tr').first.locator('td,th').first.click()
                        self.table_action(page, '열 오른쪽에 추가')
                        self.assertEqual(table.locator('tr').first.locator('td,th').count(), 4)
                        self.table_action(page, '머리글 행')
                        self.assertEqual(table.locator('tr').first.locator('th').count(), 0)
                        self.table_action(page, '머리글 열')
                        self.assertEqual(table.locator('tr > th:first-child').count(), 4)
                        table.locator('tr').nth(1).locator('td,th').nth(1).click()
                        self.table_action(page, '머리글 셀')
                        self.assertEqual(table.locator('tr').nth(1).locator('th').count(), 2)
                        # Native mouse CellSelection is required; no test-only editor/global command is used.
                        self.select_cells(page, table.locator('tr').nth(2).locator('td,th').nth(1), table.locator('tr').nth(2).locator('td,th').nth(2))
                        self.table_action(page, '셀 병합')
                        self.assertEqual(table.locator('tr').nth(2).locator('[colspan="2"]').count(), 1)
                        self.table_action(page, '셀 분할')
                        self.assertEqual(table.locator('tr').nth(2).locator('td,th').count(), 4)
                        table.locator('tr').first.locator('td,th').nth(1).click()
                        self.table_action(page, '열 삭제')
                        self.assertEqual(table.locator('tr').first.locator('td,th').count(), 3)
                        table.locator('tr').nth(1).locator('td,th').first.click()
                        self.table_action(page, '행 삭제')
                        self.assertEqual(table.locator('tr').count(), 3)
                        table.locator('tr').first.locator('td,th').first.click()
                        self.table_action(page, '머리글 행')
                        self.assertEqual(table.locator('tr').first.locator('th').count(), 3)
                        self.select_cells(page, table.locator('tr').nth(2).locator('td,th').nth(1), table.locator('tr').nth(2).locator('td,th').nth(2))
                        self.table_action(page, '셀 병합')
                        shape = self.browser_shape(page)
                        self.assertEqual((shape[0]['height'], shape[0]['width'], shape[0]['cells']), (3, 3, 8))
                        first_cell = shape[0]['rows'][0][0]
                        # Browser editing can represent the typed LF as a hard break or paragraph.
                        # Stored LF text nodes are checked separately above; all typed structures
                        # must then survive save/reopen exactly through the full shape comparison.
                        self.assertEqual(first_cell['text'].replace('\n', ''), literal.replace('\n', ''))
                        self.assertTrue('\n' in first_cell['html'] or '<br />' in first_cell['html'] or '</p><p>' in first_cell['html'], 'Typed line break must remain represented')
                        self.browser_save(page)
                        counter += 1
                        doc = self.detail()
                        self.assertEqual(table_shapes(doc['html']), shape)
                        saved = self.checked_inspection(counter, doc['html'])
                        page.reload()
                        self.browser_open(page)
                        self.assertEqual(self.browser_shape(page), shape)
                        self.assertEqual(page.locator('.ProseMirror table[data-weact-table="1"] p').first.evaluate('node=>getComputedStyle(node).whiteSpace'), 'pre-wrap', 'Cell display must preserve literal whitespace')
                        self.assertEqual(self.checked_inspection(counter, doc['html']), saved)
                        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'), 'Tables must stay inside the viewport')
                        table = page.locator('.ProseMirror table[data-weact-table="1"]')
                        table.locator('td,th').first.click()
                        self.table_action(page, '표 삭제')
                        self.assertEqual(table.count(), 0)
                        self.browser_save(page)
                        counter += 1
                        doc = self.detail()
                        self.assertEqual(table_shapes(doc['html']), [])
                        self.checked_inspection(counter, doc['html'])
                        page.reload()
                        self.browser_open(page)
                        self.assertEqual(page.locator('.ProseMirror table').count(), 0)
                        self.assertEqual(errors, [])
                    finally:
                        context.close()
            finally:
                browser.close()

    def browser_open(self, page):
        with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/items' and dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(response.url).query)).get('q') == self.fixture['title']) as filtered:
            page.get_by_role('textbox', name='제목 검색', exact=True).fill(self.fixture['title'])
        self.assertEqual(filtered.value.status, 200)
        row = page.get_by_role('row').filter(has=page.get_by_text(self.fixture['title'], exact=True))
        row.wait_for()
        self.assertEqual(row.count(), 1)
        row.get_by_role('button', name='수정', exact=True).click()
        page.locator('.ProseMirror').wait_for()

    def browser_save(self, page):
        with page.expect_response(lambda response: urllib.parse.urlsplit(response.url).path == '/api/cms/save') as save:
            page.get_by_role('button', name='임시 저장', exact=True).click()
        self.assertEqual(save.value.status, 200, 'Browser table save failed')
        page.get_by_text('임시 저장했습니다.', exact=True).wait_for()

    def table_action(self, page, name):
        group = page.get_by_role('group', name='표 편집', exact=True)
        group.wait_for()
        button = group.get_by_role('button', name=name, exact=True)
        self.assertTrue(button.is_enabled(), 'Native table action unavailable: ' + name)
        button.click()

    def select_cells(self, page, first, last):
        first.scroll_into_view_if_needed()
        last.scroll_into_view_if_needed()
        left, right = first.bounding_box(), last.bounding_box()
        self.assertTrue(left is not None and right is not None, 'Native cells must be visible')
        page.mouse.move(left['x'] + left['width'] / 2, left['y'] + left['height'] / 2)
        page.mouse.down()
        page.mouse.move(right['x'] + right['width'] / 2, right['y'] + right['height'] / 2, steps=10)
        page.mouse.up()
        self.assertGreaterEqual(page.locator('.ProseMirror .selectedCell').count(), 2, 'Native mouse drag must create CellSelection')

    def browser_shape(self, page):
        # The editable DOM may include plugin decorations; semantic shape is captured through a clone, never stored.
        raw = page.locator('.ProseMirror table[data-weact-table="1"]').evaluate_all("tables=>tables.map(table=>{const copy=table.cloneNode(true);copy.querySelectorAll('.ProseMirror-trailingBreak').forEach(el=>el.remove());copy.querySelectorAll('*').forEach(el=>{const tag=el.tagName.toLowerCase();for(const attr of [...el.attributes])if(!(['td','th'].includes(tag)&&['colspan','rowspan'].includes(attr.name)))el.removeAttribute(attr.name);});copy.removeAttribute('style');return copy.outerHTML;}).join('')")
        return table_shapes(raw)



class TableSaveProtocol(unittest.TestCase):
    def test_table_wire_literal_text_and_geometry(self):
        raw = table_html([[cell('따옴표 "\' &amp; <text> 🐶\u00a0', tag='th'), cell('둘')], [cell('셋'), cell('넷')]])
        shape = table_shapes(raw)
        self.assertEqual(len(shape), 1)
        self.assertEqual((shape[0]['height'], shape[0]['width'], shape[0]['cells']), (2, 2, 4))
        self.assertEqual(shape[0]['rows'][0][0]['text'], '따옴표 "\' &amp; <text> 🐶\u00a0')
        self.assertEqual(shape[0]['rows'][0][0]['tag'], 'th')
        self.assertIn('data-weact-table="1"', raw)
        self.assertNotIn('data-weact-table', shape[0]['native'])
        self.assertIn('&#039;', shape[0]['native'])

    def test_table_full_rectangle_including_empty_physical_row(self):
        raw = table_html([[cell('세로', rowspan=2), cell('옆', rowspan=2)], []])
        shape = table_shapes(raw)[0]
        self.assertEqual((shape['height'], shape['width'], shape['cells']), (2, 2, 2))
        for raw in (table_html([[cell('둘', colspan=2)], [cell('하나')]]),
                    table_html([[cell('세로', rowspan=2), cell('옆')], [cell('겹침', colspan=2)]])):
            with self.assertRaisesRegex(ValueError, '^Invalid table rectangle$'):
                table_shapes(raw)

    def test_table_literal_whitespace_preserved(self):
        literal = '  앞  중간\t탭\n다음  '
        shape = table_shapes(table_html([[cell(literal)]]))[0]
        self.assertEqual(shape['rows'][0][0]['text'], literal)
        self.assertIn('<p>' + literal + '</p>', shape['native'])


if __name__ == '__main__':
    unittest.main()
