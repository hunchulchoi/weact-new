"""Pure CP99 planning contract. No Portainer requests or deployment operations."""
import copy
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'scripts/deploy/next-cms-stage-plan.py'
SPEC = importlib.util.spec_from_file_location('next_cms_stage_plan', SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
HASH = 'a' * 40
TARGET = 'refs/tags/next-cms-cp99-stage-readonly'
SECRET = 'SYNTHETIC_DB_SECRET'
WEBHOOK = '12345678-1234-4234-8234-123456789012'


def stack():
    return {'Id': 38, 'EndpointId': 3, 'Name': 'weact-new',
            'GitConfig': {'URL': 'https://forgejo.dgst.me/choihunchul/weact-new',
                          'ReferenceName': 'refs/heads/main', 'ConfigFilePath': 'compose.deploy.yaml',
                          'ConfigHash': HASH, 'TLSSkipVerify': False},
            'AdditionalFiles': [], 'Env': [{'name': 'DB_PASSWORD', 'value': SECRET},
                                         {'name': 'WORDPRESS_CONFIG_EXTRA', 'value': 'first\nsecond\r\n'},
                                         {'name': 'EMPTY_VALUE', 'value': ''}]}


class NextCmsStagePlanTests(unittest.TestCase):
    def test_exact_post_payload_pinned_ref_and_environment_conservation(self):
        original = stack()
        before = copy.deepcopy(original)
        plan = MODULE.build_plan(original, HASH, TARGET)
        self.assertEqual(plan['method'], 'POST')
        self.assertEqual(plan['path'], '/api/stacks/38/git?endpointId=3')
        self.assertEqual(plan['expectedConfigHash'], HASH)
        self.assertEqual(set(plan['body']), {'ConfigFilePath', 'AdditionalFiles', 'RepositoryReferenceName',
                                            'RepositoryURL', 'Env', 'Prune', 'TLSSkipVerify'})
        self.assertEqual(plan['body']['RepositoryReferenceName'], TARGET)
        self.assertEqual(plan['body']['ConfigFilePath'], 'compose.deploy.yaml')
        self.assertEqual(plan['body']['AdditionalFiles'], ['compose.next-cms.deploy.yaml'])
        self.assertEqual(plan['body']['RepositoryURL'], before['GitConfig']['URL'])
        self.assertIs(plan['body']['Prune'], False)
        self.assertIs(plan['body']['TLSSkipVerify'], False)
        self.assertEqual(plan['body']['Env'][:3], before['Env'])
        self.assertEqual(plan['body']['Env'][3:], [
            {'name': 'WEACT_CMS_API_BASE_URL', 'value': 'http://weact-new-nginx-1'},
            {'name': 'WEACT_CMS_PUBLIC_ORIGIN', 'value': 'https://weact-new.devfor.link'}])
        self.assertEqual(original, before)
        original['Env'][0]['value'] = 'CHANGED'
        self.assertEqual(plan['body']['Env'][0]['value'], SECRET)

    def test_existing_origin_values_replaced_in_place_and_overlay_not_duplicated(self):
        current = stack()
        current['AdditionalFiles'] = ['compose.next-cms.deploy.yaml']
        current['Env'] += [{'name': 'WEACT_CMS_API_BASE_URL', 'value': 'https://old.example'},
                           {'name': 'WEACT_CMS_PUBLIC_ORIGIN', 'value': 'https://old.example'}]
        plan = MODULE.build_plan(current, HASH, TARGET)
        self.assertEqual(len(plan['body']['Env']), len(current['Env']))
        self.assertEqual(plan['body']['AdditionalFiles'], ['compose.next-cms.deploy.yaml'])
        self.assertEqual(plan['body']['Env'][-2:],[
            {'name': 'WEACT_CMS_API_BASE_URL', 'value': 'http://weact-new-nginx-1'},
            {'name': 'WEACT_CMS_PUBLIC_ORIGIN', 'value': 'https://weact-new.devfor.link'}])

    def test_existing_auto_update_remains_pinned_and_its_webhook_is_never_summarized(self):
        current = stack()
        current['AutoUpdate'] = {'Interval': '', 'Webhook': WEBHOOK, 'JobID': '15',
                                 'ForceUpdate': True, 'ForcePullImage': False}
        plan = MODULE.build_plan(current, HASH, TARGET)
        self.assertEqual(plan['body']['AutoUpdate'], current['AutoUpdate'])
        self.assertIsNot(plan['body']['AutoUpdate'], current['AutoUpdate'])
        summary = MODULE.safe_summary(plan)
        text = json.dumps(summary)
        self.assertNotIn(SECRET, text)
        self.assertNotIn(WEBHOOK, text)
        self.assertNotIn('JobID', text)
        self.assertNotIn('DB_PASSWORD', text)
        self.assertTrue(summary['autoUpdatePreserved'])
        self.assertEqual(summary['targetRef'], TARGET)

    def test_null_auto_update_is_not_invented(self):
        current = stack()
        current['AutoUpdate'] = None
        self.assertNotIn('AutoUpdate', MODULE.build_plan(current, HASH, TARGET)['body'])

    def test_rejects_wrong_stack_repository_config_hash_and_hidden_metadata(self):
        cases = [{'Id': 39}, {'Id': True}, {'EndpointId': 2}, {'Name': 'customer'},
                 {'Env': None}, {'AdditionalFiles': ['another.yaml']},
                 {'AdditionalFiles': ['compose.next-cms.deploy.yaml'] * 2}, {'Unknown': SECRET}]
        for change in cases:
            with self.subTest(change=list(change)):
                current = stack(); current.update(change)
                with self.assertRaisesRegex(ValueError, '^Invalid stage deployment plan$'):
                    MODULE.build_plan(current, HASH, TARGET)
        for change in [{'URL': 'https://evil.example/'}, {'ReferenceName': 'main'},
                       {'ConfigFilePath': '../compose.deploy.yaml'}, {'ConfigHash': 'b' * 40},
                       {'TLSSkipVerify': True}, {'RepositoryPassword': SECRET}]:
            with self.subTest(git=list(change)):
                current = stack(); current['GitConfig'].update(change)
                with self.assertRaises(ValueError): MODULE.build_plan(current, HASH, TARGET)
        for invalid in ['A' * 40, '', 'a' * 39, None, 38]:
            with self.subTest(hash=type(invalid).__name__):
                with self.assertRaises(ValueError): MODULE.build_plan(stack(), invalid, TARGET)

    def test_only_immutable_named_stage_tags_are_accepted(self):
        for ref in ['refs/heads/main', 'refs/heads/feat/next-cms', 'main',
                    'refs/tags/next-cms-cp0-stage-readonly', 'refs/tags/next-cms-cp01-stage-readonly',
                    'refs/tags/next-cms-cp99-stage-readonly\n', 'refs/tags/next-cms-cp99-stage-write',
                    '', None, 1, {'target': TARGET}]:
            with self.subTest(ref=type(ref).__name__):
                with self.assertRaises(ValueError): MODULE.build_plan(stack(), HASH, ref)
        self.assertEqual(MODULE.build_plan(stack(), HASH, 'refs/tags/next-cms-cp100-stage-readonly')['body']['RepositoryReferenceName'], 'refs/tags/next-cms-cp100-stage-readonly')

    def test_rejects_open_write_gates_and_preserves_closed_gates(self):
        for name, values in {'WEACT_CMS_WRITE_ENABLED': ['1', 'true', '', '01'],
                             'WEACT_NEXT_CMS_WRITE_ENABLED': ['1', 'true', '', '01'],
                             'WEACT_CMS_WRITE_SCOPE': ['fixture', '', 'customer'],
                             'WEACT_NEXT_CMS_WRITE_SCOPE': ['fixture', '', 'customer']}.items():
            for value in values:
                with self.subTest(name=name):
                    current = stack(); current['Env'].append({'name': name, 'value': value})
                    with self.assertRaises(ValueError): MODULE.build_plan(current, HASH, TARGET)
        current = stack(); current['Env'] += [{'name': 'WEACT_CMS_WRITE_ENABLED', 'value': '0'},
                {'name': 'WEACT_CMS_WRITE_SCOPE', 'value': 'disabled'}, {'name': 'WEACT_NEXT_CMS_WRITE_SCOPE', 'value': 'disabled'}]
        self.assertEqual(MODULE.build_plan(current, HASH, TARGET)['body']['Env'][:6], current['Env'])

    def test_exact_bounded_environment_preserves_multiline_utf8_but_rejects_null_and_duplicates(self):
        invalid = [[{'name': 'X', 'value': '1'}, {'name': 'X', 'value': '2'}],
                   [{'name': 'X', 'value': None}], [{'name': 'X', 'value': '\x00'}],
                   [{'name': 'X', 'value': '\ud800'}], [{'name': 'X', 'value': 'a' * 65537}],
                   [{'name': 'X Y', 'value': 'value'}], [{'name': '1BAD', 'value': 'value'}],
                   [{'name': 'X', 'value': 'value', 'hidden': SECRET}],
                   [{'name': 'X' + str(i), 'value': 'v'} for i in range(257)],
                   [{'name': 'X' + str(i), 'value': 'v' * 65536} for i in range(17)]]
        for env in invalid:
            with self.subTest(shape=len(env)):
                current = stack(); current['Env'] = env
                with self.assertRaises(ValueError): MODULE.build_plan(current, HASH, TARGET)
        current = stack(); current['Env'].append({'name': 'UTF8', 'value': '위액트\n이름 🐕'})
        self.assertIn(current['Env'][-1], MODULE.build_plan(current, HASH, TARGET)['body']['Env'])

    def test_auto_update_rejects_unknown_keys_and_malformed_field_types(self):
        base = {'Interval': '', 'Webhook': WEBHOOK, 'JobID': '15', 'ForceUpdate': True, 'ForcePullImage': False}
        for change in [{'Interval': None}, {'Webhook': 'https://secret.example/'}, {'JobID': 15},
                       {'ForceUpdate': 1}, {'ForcePullImage': 'false'}, {'Secret': SECRET}]:
            with self.subTest(field=list(change)):
                current = stack(); current['AutoUpdate'] = {**base, **change}
                with self.assertRaises(ValueError): MODULE.build_plan(current, HASH, TARGET)

    def test_cli_outputs_safe_summary_only_and_writes_no_payload_file(self):
        current = stack(); current['AutoUpdate'] = {'Interval': '', 'Webhook': WEBHOOK, 'JobID': '', 'ForceUpdate': True, 'ForcePullImage': False}
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run([sys.executable, str(SCRIPT)], input=json.dumps({'stack':current,'currentConfigHash':HASH,'targetRef':TARGET}), text=True, capture_output=True, cwd=directory, timeout=10)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(list(pathlib.Path(directory).iterdir()), [])
        self.assertNotIn(SECRET, result.stdout + result.stderr)
        self.assertNotIn(WEBHOOK, result.stdout + result.stderr)
        self.assertNotIn('Env', result.stdout)
        self.assertEqual(json.loads(result.stdout)['method'], 'POST')

    def test_cli_invalid_or_duplicate_json_is_generic_and_never_echoes_input(self):
        valid = json.dumps({'stack':stack(),'currentConfigHash':HASH,'targetRef':TARGET})
        for text in [SECRET, valid.replace('"Id": 38', '"Id": 38, "Id": 39'),
                     valid[:-1] + ',"targetRef":"refs/heads/main"}',
                     valid.replace('"name": "DB_PASSWORD"', '"name": "DB_PASSWORD", "\\u006eame":"X"'),
                     'x' * (2 * 1024 * 1024 + 1)]:
            result = subprocess.run([sys.executable, str(SCRIPT)], input=text, text=True, capture_output=True, timeout=10)
            self.assertEqual(result.returncode, 2)
            self.assertNotIn(SECRET, result.stdout + result.stderr)
            self.assertNotIn('Traceback', result.stdout + result.stderr)
            self.assertEqual(json.loads(result.stdout), {'status':'rejected','message':'Invalid stage deployment plan'})


if __name__ == '__main__':
    unittest.main()
