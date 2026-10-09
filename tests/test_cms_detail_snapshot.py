"""Pure, offline preparation of honestly labeled source-linked CMS batches."""
import copy
import hashlib
import html
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'scripts/migration/prepare_cms_details.py'


def record(index=417, board=16, title='합성 수집 제목'):
    path = {16: '/base/board/act_read.php', 18: '/base/board/thehome_read.php',
            7: '/base/board/news_read.php', 8: '/default/board/donateHistory_read.php',
            19: '/base/board/press_read.php'}[board]
    summary = f'공식 위액트 {title} 활동 기록입니다. 자세한 내용은 공식 링크를 참조해 주세요.'
    return {
        'collection_level': 'verified_detail', 'title': title,
        'kind': {16: 'story', 18: 'story', 7: 'notice', 8: 'report', 19: 'story'}[board],
        'source_url': f'https://weactkorea.org{path}?com_board_basic=read_form&com_board_idx={index}&com_board_id={board}',
        'summary': summary, 'body_html': '<p>' + html.escape(summary) + '</p>',
        'observed_at': '2026-10-08T14:20:52.166596+00:00',
        'published_at': '2026-08-21T00:00:00+09:00',
        'media_urls': [{'url': f'https://weactkorea.org/base/component/board/board_{board}/u_image/{index}/photo.jpg',
                        'alt': title + ' 관련 사진'}],
    }


class CmsDetailSnapshotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('cms_detail_snapshot', SCRIPT)
        cls.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.module)

    def prepare(self, records, full=None, seed=None):
        return self.module.prepare({'records': records}, {'records': records if full is None else full},
                                   {'records': [] if seed is None else seed})

    def test_template_becomes_transparent_photo_source_summary(self):
        item = record(title='사진 <제목> & "인용"')
        before = copy.deepcopy(item)
        result = self.prepare([item])
        output = result['records'][0]
        text = f'위액트 공식 게시글 「{item["title"]}」의 사진 자료입니다. 자세한 내용은 원문에서 확인해 주세요.'
        self.assertEqual(output['summary'], text)
        self.assertEqual(output['body_html'], '<p>' + html.escape(text) + '</p>')
        self.assertEqual(output['content_quality'], 'source_linked_summary')
        self.assertEqual(output['collection_level'], 'verified_detail')
        for field in ('source_url', 'published_at', 'observed_at', 'title', 'kind'):
            self.assertEqual(output[field], item[field])
        self.assertEqual(item, before)

    def test_zero_photos_has_no_photo_claim_and_null_date_is_preserved(self):
        item = record(); item['media_urls'] = []; item['published_at'] = None
        output = self.prepare([item])['records'][0]
        self.assertEqual(output['summary'], f'위액트 공식 게시글 「{item["title"]}」입니다. 자세한 내용은 원문에서 확인해 주세요.')
        self.assertIsNone(output['published_at'])

    def test_all_board_kinds_and_paths_are_supported(self):
        items = [record(board=board) for board in (16, 18, 7, 8)]
        self.assertEqual(len(self.prepare(items)['records']), 4)

    def test_press_source_and_owned_media_are_supported_without_board_override(self):
        item = record(board=19)
        output = self.prepare([item])['records'][0]
        self.assertEqual(output['kind'], 'story')
        self.assertEqual(self.module.source_identity(output['source_url']), ('19', '417'))
        self.assertEqual(output['media_urls'], item['media_urls'])
        self.assertNotIn('board_tab', output)
        self.assertNotIn('_weact_board_tab', output)
        for bad_url in [item['source_url'].replace('press_read.php','act_read.php'),
                        item['source_url'].replace('com_board_id=19','com_board_id=16')]:
            bad = copy.deepcopy(item); bad['source_url'] = bad_url
            with self.subTest(url=bad_url), self.assertRaises(ValueError): self.prepare([bad])
        bad = copy.deepcopy(item); bad['kind'] = 'notice'
        with self.assertRaises(ValueError): self.prepare([bad])

    def test_photo_only_collector_guidance_is_not_labeled_original_excerpt(self):
        item = record(board=19)
        guide = '원문 본문이 현장 사진 및 보도 이미지 중심으로 구성된 자료입니다.'
        item.update(summary=guide, body_html='<p>' + guide + '</p>')
        result = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                     enrichment={'records': [copy.deepcopy(item)]})['records'][0]
        self.assertEqual(result['content_quality'], 'source_linked_summary')
        self.assertNotIn(guide, result['body_html'])

    def test_literal_scraper_metadata_is_omitted_from_press_excerpt(self):
        item = record(board=19); enriched = copy.deepcopy(item)
        enriched.update(summary='수집 문장 __<meta __name="nate-note" content="원문 제목">',
                        body_html='<p>수집된 제목입니다.</p><p>__&lt;meta name=&quot;nate-note&quot;&gt;</p>')
        output = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                     enrichment={'records': [enriched]})['records'][0]
        self.assertEqual(output['content_quality'], 'source_linked_summary')
        self.assertNotIn('nate-note', output['summary'] + output['body_html'])

    def test_exact_media_allowlist_dedup_and_record_ownership(self):
        item = record(); base = item['media_urls'][0]['url']; original = item['media_urls'][0]
        allowed = [base, base.replace('.jpg', '.jpeg'), base.replace('.jpg', '.png'), base.replace('.jpg', '.webp')]
        unsafe = [
            base.replace('https:', 'http:'), base.replace('weactkorea.org', 'weactkorea.org.evil.invalid'),
            base.replace('weactkorea.org', 'user:secret@weactkorea.org'),
            base.replace('weactkorea.org', 'weactkorea.org:443'), base + '?x=1', base + '#fragment',
            base.replace('photo.jpg', '%70hoto.jpg'), base.replace('photo.jpg', '../photo.jpg'),
            base.replace('photo.jpg', 'photo\\evil.jpg'), base.replace('photo.jpg', 'bad\nphoto.jpg'),
            base.replace('photo.jpg', 'download.gif'), base.replace('photo.jpg', 'photo-video-thumb.jpg'),
            base.replace('/417/', '/418/'), base.replace('board_16/', 'board_18/'),
            'https://weactkorea.org/base/img/component/board/board_16/download.gif',
        ]
        item['media_urls'] = [{'url': url, 'alt': '관찰 사진'} for url in allowed + unsafe] + [original]
        result = self.prepare([item]); output = result['records'][0]
        self.assertEqual([m['url'] for m in output['media_urls']], allowed)
        self.assertEqual(result['audit']['media_filtered'], len(unsafe))
        self.assertEqual(result['audit']['media_duplicates'], 1)

    def test_canonical_source_identity_deduplicates_query_order(self):
        first = record(); duplicate = copy.deepcopy(first)
        duplicate['source_url'] = 'https://weactkorea.org/base/board/act_read.php?com_board_id=16&com_board_idx=417&com_board_basic=read_form'
        result = self.prepare([first, duplicate], full=[first])
        self.assertEqual(result['records'], self.prepare([first])['records'])
        self.assertEqual(result['audit']['duplicate_records'], 1)

    def test_conflicting_duplicate_identity_is_refused(self):
        first = record(); duplicate = copy.deepcopy(first); duplicate['published_at'] = None
        with self.assertRaises(ValueError): self.prepare([first, duplicate], full=[first])

    def test_verified_seed_is_preserved_and_not_reimported(self):
        first, second = record(417), record(416)
        seed = copy.deepcopy(first); seed['body_html'] = '<p>이미 검증된 본문</p>'
        result = self.prepare([first, second], seed=[seed])
        self.assertEqual([r['source_url'] for r in result['records']], [second['source_url']])
        self.assertEqual(result['audit']['seed_preserved'], 1)

    def test_non_template_narrative_needs_separate_validation_path(self):
        item = record(); item['summary'] = '원문 확인이 필요한 새로운 사실'; item['body_html'] = '<p>새로운 사실</p>'
        with self.assertRaises(ValueError): self.prepare([item])

    def test_non_template_input_can_use_separately_validated_matching_enrichment(self):
        item = record(); item.update(summary='별도로 수집된 원문입니다.', body_html='<p>별도로 수집된 원문입니다.</p>')
        output = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                     enrichment={'records': [copy.deepcopy(item)]})['records'][0]
        self.assertEqual(output['content_quality'], 'source_excerpt')
        self.assertEqual(output['summary'], item['summary'])

    def test_exact_existing_rescue_template_is_neutralized(self):
        item = record(); item['summary'] = f'공식 위액트 {item["title"]} 구조 및 활동 기록입니다. 자세한 내용은 공식 링크를 참조해 주세요.'
        item['body_html'] = '<p>' + html.escape(item['summary']) + '</p>'
        self.assertNotIn('구조 및 활동 기록', self.prepare([item])['records'][0]['summary'])

    def test_source_urls_reject_credentials_ambiguous_ids_and_wrong_board_route(self):
        base = record()['source_url']
        urls = [base.replace('https:', 'http:'), base.replace('weactkorea.org', 'x@weactkorea.org'),
                base.replace('weactkorea.org', 'weactkorea.org:443'), base + '#x', base + '&com_board_idx=418',
                base.replace('com_board_id=16', 'com_board_id=9'), base.replace('act_read.php', 'news_read.php'),
                base.replace('com_board_idx=417', 'com_board_idx=..'), base + '&extra=1',
                base.replace('act_read.php', '%61ct_read.php')]
        for url in urls:
            with self.subTest(url=url):
                item = record(); item['source_url'] = url
                with self.assertRaises(ValueError): self.prepare([item])

    def test_missing_full_identity_and_title_or_kind_conflict_are_refused(self):
        item = record()
        with self.assertRaises(ValueError): self.prepare([item], full=[])
        for field, value in [('title', '다른 제목'), ('kind', 'notice')]:
            wrong = copy.deepcopy(item); wrong[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): self.prepare([wrong], full=[item])

    def test_dates_are_strict_real_rfc3339_and_not_after_observation(self):
        for value in ['2026-02-30T00:00:00+09:00', '2026-08-21', '2026-08-21T00:00:00',
                      '2026-08-21T24:00:00+09:00', '2026-08-21T00:00:00+14:01', '2027-01-01T00:00:00Z']:
            with self.subTest(value=value):
                item = record(); item['published_at'] = value
                with self.assertRaises(ValueError): self.prepare([item])
        item = record(); item['observed_at'] = None
        with self.assertRaises(ValueError): self.prepare([item])

    def test_shapes_sizes_and_collection_level_are_strict(self):
        for field, value in [('title', ''), ('title', '가' * 256), ('summary', '가' * 2001),
                             ('body_html', 'x' * 60001), ('kind', 'unknown'),
                             ('media_urls', 'not-array'), ('collection_level', 'list_only')]:
            with self.subTest(field=field):
                item = record(); item[field] = value
                with self.assertRaises(ValueError): self.prepare([item])
        for malformed in [None, [], {'records': None}, {'records': [None]}]:
            with self.subTest(payload=malformed), self.assertRaises(ValueError):
                self.module.prepare(malformed, {'records': []}, {'records': []})

    def test_preparation_is_offline_and_deterministic(self):
        items = [record()]
        with mock.patch('socket.socket', side_effect=AssertionError('Network forbidden')):
            self.assertEqual(self.prepare(items), self.prepare(items))

    def test_optional_enrichment_preserves_only_short_first_paragraph(self):
        item = record(); enriched = copy.deepcopy(item)
        enriched['summary'] = '원문에 있는 첫 번째 문장입니다. 두 번째 문장입니다.'
        enriched['body_html'] = '<p>원문에 있는 첫 번째 문장입니다.</p><p>나중 문단은 반영하지 않습니다.</p>'
        result = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                     enrichment={'records': [enriched]})
        output = result['records'][0]
        self.assertEqual(output['content_quality'], 'source_excerpt')
        self.assertEqual(output['summary'], enriched['summary'])
        self.assertIn('<p>원문에 있는 첫 번째 문장입니다.</p>', output['body_html'])
        self.assertNotIn('나중 문단', output['body_html'])
        self.assertIn('원문 일부 발췌', output['body_html'])
        self.assertIn('전체 내용은 원문에서 확인해 주세요.', output['body_html'])

    def test_enrichment_requires_exact_provenance_and_safe_paragraph_markup(self):
        item = record(); enriched = copy.deepcopy(item)
        enriched.update(summary='원문 문장입니다.', body_html='<p>원문 문장입니다.</p>')
        for field, value in [('source_url', item['source_url'] + '&extra=1'), ('title', '다른 제목'),
                             ('kind', 'notice'), ('observed_at', '2026-10-08T14:20:53+00:00'),
                             ('published_at', None), ('body_html', '<p onclick="evil()">본문</p>'),
                             ('body_html', '<p><script>evil()</script></p>'),
                             ('body_html', '<p>문장</p><iframe></iframe>')]:
            wrong = copy.deepcopy(enriched); wrong[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                    enrichment={'records': [wrong]})

    def test_enrichment_truncates_at_sentence_boundary_without_rewriting_facts(self):
        item = record(); enriched = copy.deepcopy(item)
        first = '확인된 첫 문장입니다. ' + '긴 원문 ' * 100
        enriched.update(summary=first, body_html='<p>' + first + '</p><p>다음 문단입니다.</p>')
        output = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                     enrichment={'records': [enriched]})['records'][0]
        self.assertEqual(output['summary'], '확인된 첫 문장입니다. …')
        self.assertIn('<p>확인된 첫 문장입니다. …</p>', output['body_html'])
        self.assertLessEqual(len(output['summary']), 220)

    def test_enrichment_excludes_contact_and_transfer_instructions(self):
        item = record(); enriched = copy.deepcopy(item)
        enriched.update(summary='후원자명에 이름을 입력해 주세요. 국민 893801-00-092819 입금 안내.',
                        body_html='<p>후원자명에 이름을 입력해 주세요. 국민 893801-00-092819 입금 안내.</p>')
        output = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                     enrichment={'records': [enriched]})['records'][0]
        self.assertEqual(output['content_quality'], 'source_linked_summary')
        self.assertNotIn('893801', output['summary'] + output['body_html'])
        self.assertNotIn('입금 안내', output['summary'] + output['body_html'])
        self.assertIn('생략', output['body_html'])
        for text in ['연락처 010-1234-5678', '문의 0212345678', '주소: 합성로 123']:
            enriched.update(summary=text, body_html='<p>' + text + '</p>')
            result = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                         enrichment={'records': [enriched]})['records'][0]
            self.assertNotIn(text, result['summary'] + result['body_html'])

    def test_enrichment_partial_sentence_is_marked_and_safe_counts_remain_exact(self):
        item = record(); enriched = copy.deepcopy(item)
        enriched.update(summary='개 8마리, 토끼 14마리를 구조했습니다.', body_html='<p>개 8마리, 토끼 14마리를</p>')
        output = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                     enrichment={'records': [enriched]})['records'][0]
        self.assertEqual(output['summary'], enriched['summary'])
        self.assertIn('<p>개 8마리, 토끼 14마리를 …</p>', output['body_html'])

    def test_missing_optional_enrichment_uses_neutral_template_fallback(self):
        item = record()
        output = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                     enrichment={'records': []})['records'][0]
        self.assertEqual(output['content_quality'], 'source_linked_summary')

    def test_partial_excerpt_never_exceeds_exact_character_limits(self):
        item = record(); enriched = copy.deepcopy(item)
        enriched.update(summary='가' * 220, body_html='<p>' + '나' * 300 + '</p>')
        output = self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                     enrichment={'records': [enriched]})['records'][0]
        self.assertLessEqual(len(output['summary']), 220)
        first = html.unescape(output['body_html'].split('</p>')[0][3:])
        self.assertLessEqual(len(first), 300)

    def test_unmatched_optional_enrichment_is_not_silently_ignored(self):
        item = record(); unmatched = record(416)
        with self.assertRaises(ValueError):
            self.module.prepare({'records': [item]}, {'records': [item]}, {'records': []},
                                enrichment={'records': [unmatched]})

    def test_cli_freezes_inputs_and_atomically_writes_bounded_batches(self):
        with tempfile.TemporaryDirectory() as directory:
            base = pathlib.Path(directory); items = [record(index=1000 + i) for i in range(41)]
            inputs = {'input': {'records': items}, 'full': {'records': items}, 'seed': {'records': []}}
            command = [sys.executable, str(SCRIPT)]
            digests = {}
            for kind, data in inputs.items():
                path = base / (kind + '.json'); path.write_text(json.dumps(data), encoding='utf-8')
                digests[kind] = hashlib.sha256(path.read_bytes()).hexdigest()
                command.extend(['--' + kind, str(path)])
            output = base / 'frozen'; command.extend(['--output', str(output)])
            run = subprocess.run(command, capture_output=True, text=True, timeout=10)
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
            batches = sorted(output.glob('batch-*.json'))
            self.assertEqual([p.name for p in batches], ['batch-001.json', 'batch-002.json'])
            self.assertEqual([len(json.loads(p.read_text())['records']) for p in batches], [40, 1])
            manifest = json.loads((output / 'manifest.json').read_text())
            self.assertEqual(manifest['input_sha256'], digests)
            self.assertEqual(manifest['audit']['records_prepared'], 41)
            for item, path in zip(manifest['batches'], batches):
                self.assertEqual(item['sha256'], hashlib.sha256(path.read_bytes()).hexdigest())
            before = {p.name: p.read_bytes() for p in output.iterdir()}
            repeated = subprocess.run(command, capture_output=True, text=True, timeout=10)
            self.assertNotEqual(repeated.returncode, 0, 'Existing immutable snapshot must not be overwritten')
            self.assertEqual(before, {p.name: p.read_bytes() for p in output.iterdir()})


if __name__ == '__main__':
    unittest.main(verbosity=2)
