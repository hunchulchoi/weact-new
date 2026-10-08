import copy
import importlib.util
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class CollectionContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('validator', ROOT / 'scripts/validate_collection.py')
        cls.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.module)
        cls.example = json.loads((ROOT / 'contracts/example-animal.json').read_text())

    def check(self, records):
        return self.module.validate_records(records)

    def test_nullable_unobserved_fields_and_valid_example(self):
        self.assertEqual(self.check([self.example]), [])

    def test_provenance_and_fetch_time_required(self):
        record = copy.deepcopy(self.example)
        del record['fetched_at']
        self.assertTrue(self.check([record]))
        record = copy.deepcopy(self.example)
        record['fetched_at'] = 'yesterday'
        self.assertTrue(self.check([record]))

    def test_no_automatic_photo_reuse_permission(self):
        record = copy.deepcopy(self.example)
        record['media'][0]['rights_status'] = 'authorized'
        self.assertTrue(self.check([record]))

    def test_untrusted_links_and_offsite_sources_rejected(self):
        record = copy.deepcopy(self.example)
        record['links'][0]['url'] = 'javascript:alert(1)'
        self.assertTrue(self.check([record]))
        record = copy.deepcopy(self.example)
        record['source_url'] = 'https://evil.example/page'
        self.assertTrue(self.check([record]))

    def test_duplicate_source_keys_and_query_order_detected(self):
        self.assertTrue(self.check([self.example, self.example]))
        second = copy.deepcopy(self.example)
        second['source_key'] = 'different-key'
        second['source_url'] = self.example['source_url'] + '?utm_source=test'
        self.assertTrue(self.check([self.example, second]))

    def test_missing_animal_fields_and_invented_dates_rejected(self):
        record = copy.deepcopy(self.example)
        del record['fields']['weight_label']
        self.assertTrue(self.check([record]))
        record = copy.deepcopy(self.example)
        record['fields']['rescue_date_label'] = 2026
        self.assertTrue(self.check([record]))

    def test_blocked_observation_has_reason_and_no_extracted_data(self):
        record = copy.deepcopy(self.example)
        record['status'] = 'blocked'
        record['fields'] = {}
        record['media'] = []
        record['links'] = []
        record['evidence'] = []
        record['issues'] = ['HTTP 403; no retry or bypass']
        self.assertEqual(self.check([record]), [])
        record['issues'] = []
        self.assertTrue(self.check([record]))

    def test_empty_submission_is_not_a_success(self):
        self.assertTrue(self.check([]))

    def test_gallery_order_and_short_evidence(self):
        record = copy.deepcopy(self.example)
        record['media'].append(copy.deepcopy(record['media'][0]))
        self.assertTrue(self.check([record]))
        record = copy.deepcopy(self.example)
        record['evidence'][0]['quote'] = 'x' * 200
        self.assertTrue(self.check([record]))

    def test_collector_keeps_facts_without_narrative_copy(self):
        spec = importlib.util.spec_from_file_location('public_collector', ROOT / 'collection/collector.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        html = '<table><tr><td class="board_bgcolor">이름</td><td class="board_desc">합성 관찰</td></tr></table>'
        html += '<section>' + ''.join('<b>' + heading + '</b><br>' + '합성 원문 서술 ' * 100
                                      for heading in ('건강 특이사항','성격','교육이 필요한 부분','구조배경')) + '</section>'
        record = module.parse_animal_record('https://weactkorea.org/base/adopt/adoptable.php?com_board_id=11&com_board_idx=123',
                                           200, html, '2026-10-09T00:00:00Z')
        self.assertEqual(record['fields']['raw_name'], '합성 관찰')
        for key in ('health_text','personality_text','care_notes','rescue_background_summary'):
            self.assertIsNone(record['fields'][key])
        self.assertNotIn('합성 원문 서술', json.dumps(record, ensure_ascii=False))
        self.assertTrue(any('작성자 검토' in issue for issue in record['issues']))


if __name__ == '__main__':
    unittest.main(verbosity=2)
