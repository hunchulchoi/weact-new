"""Offline CP400 operational plan; synthetic credentials only, no API calls."""
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
PATH = ROOT / 'scripts/deploy/next-cms-draft-pilot-plan.py'
RUN = 'a1234567-1234-4123-8123-123456789abc'
COMMIT = 'a' * 40
REF = 'refs/tags/next-cms-cp400-stage-readonly'
NOW = 1700000000
SECRET = 'synthetic-private-secret'


def load():
    spec = importlib.util.spec_from_file_location('cp400_pilot', PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def snapshot():
    env = [{'name': 'WEACT_CMS_API_BASE_URL', 'value': 'http://weact-new-nginx-1'},
           {'name': 'WEACT_CMS_PUBLIC_ORIGIN', 'value': 'https://weact-new.devfor.link'},
           {'name': 'WEACT_CMS_WRITE_ENABLED', 'value': '0'},
           {'name': 'WEACT_CMS_WRITE_SCOPE', 'value': 'disabled'},
           {'name': 'WEACT_NEXT_CMS_WRITE_SCOPE', 'value': 'disabled'},
           {'name': 'DB_PASSWORD', 'value': SECRET}]
    env += [{'name': 'EXISTING_' + str(i), 'value': 'unchanged'} for i in range(13)]
    return {'Id': 38, 'EndpointId': 3, 'Name': 'weact-new', 'Status': 1,
            'GitConfig': {'URL': 'https://forgejo.dgst.me/choihunchul/weact-new',
                          'ReferenceName': REF, 'ConfigFilePath': 'compose.deploy.yaml',
                          'ConfigHash': COMMIT, 'TLSSkipVerify': False},
            'AdditionalFiles': ['compose.next-cms.deploy.yaml'], 'Env': env,
            'AutoUpdate': {'Interval': '5m', 'Webhook': RUN, 'JobID': 'same-job',
                           'ForceUpdate': False, 'ForcePullImage': True}}


class DraftPilotPlanTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = load()

    def issue(self, stack=None, **kw):
        args = {'expected_commit': COMMIT, 'expected_ref': REF, 'expires_at': NOW + 1800, 'now': NOW}
        args.update(kw)
        return self.m.prepare_open(snapshot() if stack is None else stack, RUN, **args)

    def pilot(self, base=None):
        value = copy.deepcopy(snapshot() if base is None else base)
        value['AdditionalFiles'].append('compose.next-cms-draft-pilot.deploy.yaml')
        value['Env'].append({'name': 'WEACT_NEXT_CMS_DRAFT_PILOT_RUN', 'value': RUN})
        return value

    def rejects(self, callback):
        with self.assertRaisesRegex(ValueError, '^Invalid draft pilot plan$'):
            callback()

    def test_open_close_exact_private_payload_and_safe_summary(self):
        base = snapshot()
        context = self.issue(base)
        opened = context.open_payload(copy.deepcopy(base), now=NOW)
        self.assertEqual(opened['method'], 'POST')
        self.assertEqual(opened['path'], '/api/stacks/38/git?endpointId=3')
        body = opened['body']
        self.assertEqual(body['Env'], self.pilot()['Env'])
        self.assertEqual(body['AdditionalFiles'], self.pilot()['AdditionalFiles'])
        self.assertEqual(body['AutoUpdate'], base['AutoUpdate'])
        self.assertEqual(body['RepositoryReferenceName'], REF)
        self.assertFalse(body['Prune'])
        summary = context.safe_summary('open', now=NOW)
        self.assertEqual(summary['envCount'], 20)
        self.assertEqual(summary['ttlSeconds'], 1800)
        self.assertFalse(summary['applied'])
        self.assertFalse(summary['genericWritesEnabled'])
        self.assertNotIn(SECRET, json.dumps(summary))
        self.assertNotIn('Webhook', json.dumps(summary))
        self.assertNotIn(SECRET, repr(context))
        closed = context.close_payload(self.pilot(), now=NOW + 1900)
        self.assertEqual(closed['body']['Env'], base['Env'])
        self.assertEqual(closed['body']['AdditionalFiles'], base['AdditionalFiles'])
        self.assertEqual(closed['body']['AutoUpdate'], base['AutoUpdate'])
        self.assertEqual(context.safe_summary('close', now=NOW + 1900)['ttlSeconds'], 0)

    def test_copies_no_mutation_of_captured_baseline(self):
        base = snapshot(); context = self.issue(base)
        base['Env'][0]['value'] = 'changed'
        value = context.open_payload(snapshot(), now=NOW)
        value['body']['Env'][0]['value'] = 'caller-mutated'
        self.assertEqual(context.open_payload(snapshot(), now=NOW)['body']['Env'], self.pilot()['Env'])

    def test_stale_or_mutated_profiles_rejected(self):
        for key, replacement in [('Id', 39), ('EndpointId', 4), ('Name', 'other'), ('Status', 2), ('Status', True), ('Extra', True)]:
            with self.subTest(key=key, replacement=replacement):
                value = snapshot(); value[key] = replacement
                self.rejects(lambda: self.issue(value))
        for key, replacement in [('URL', 'https://else.invalid/x'), ('ReferenceName', 'refs/heads/main'),
                                 ('ConfigHash', 'b'*40), ('ConfigFilePath', 'other.yml'), ('TLSSkipVerify', True), ('Extra', True)]:
            with self.subTest(key=key):
                value = snapshot(); value['GitConfig'][key] = replacement
                self.rejects(lambda: self.issue(value))

    def test_exact_baseline_files_and_env19(self):
        for files in [[], ['compose.next-cms.deploy.yaml', 'other.yaml'], ['../compose.next-cms.deploy.yaml'], None]:
            value = snapshot(); value['AdditionalFiles'] = files
            self.rejects(lambda: self.issue(value))
        for change in [lambda e:e.pop(), lambda e:e.append({'name':'EXTRA','value':'x'}),
                       lambda e:e.__setitem__(18, dict(e[0]))]:
            value = snapshot(); change(value['Env'])
            self.rejects(lambda: self.issue(value))

    def test_scope_source_origin_and_broad_gate_refusal(self):
        guards = {'WEACT_CMS_API_BASE_URL':'http://attacker.invalid', 'WEACT_CMS_PUBLIC_ORIGIN':'http://localhost',
                  'WEACT_CMS_WRITE_ENABLED':'1', 'WEACT_CMS_WRITE_SCOPE':'fixture',
                  'WEACT_NEXT_CMS_WRITE_SCOPE':'fixture', 'WEACT_NEXT_CMS_WRITE_ENABLED':'1',
                  'WEACT_NEXT_CMS_WORKER_ENABLED':'1', 'WEACT_NEXT_CMS_DRAFT_PILOT_RUN':RUN,
                  'WEACT_CMS_DRAFT_PILOT_RUN':RUN, 'WEACT_CMS_PRIVATE_FIXTURE':'1',
                  'WEACT_CMS_DRAFT_PILOT_ALLOW':'1', 'WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW':'1'}
        for name, item in guards.items():
            with self.subTest(name=name):
                value = snapshot(); existing = next((p for p in value['Env'] if p['name'] == name), None)
                if existing: existing['value'] = item
                else: value['Env'][-1] = {'name':name,'value':item}
                self.rejects(lambda: self.issue(value))

    def test_operational_ttl_and_run_not_authorization(self):
        for run in ['', RUN.upper(), RUN.replace('-4123-', '-5123-'), True, {'qualified':True}]:
            self.rejects(lambda: self.m.prepare_open(snapshot(), run, expected_commit=COMMIT, expected_ref=REF, expires_at=NOW+1, now=NOW))
        for expiry in [NOW, NOW-1, NOW+1801, True, float(NOW+1)]:
            self.rejects(lambda: self.issue(expires_at=expiry))
        for now in [True, -1, float(NOW)]: self.rejects(lambda: self.issue(now=now))
        context = self.issue()
        self.rejects(lambda: context.open_payload(snapshot(), now=NOW+1800))
        self.rejects(lambda: context.open_payload(snapshot(), now=NOW-1))
        self.rejects(lambda: context.safe_summary('arbitrary', now=NOW))

    def test_issued_context_only_no_json_or_boolean_proof(self):
        self.rejects(lambda: self.m.PilotPlanContext().close_payload(self.pilot(), now=NOW))
        context = self.issue()
        self.rejects(lambda: copy.copy(context).close_payload(self.pilot(), now=NOW))
        self.rejects(lambda: context.close_payload({'authorized':True}, now=NOW))

    def test_fresh_full_comparison_prevents_concurrent_clobber(self):
        context = self.issue()
        mutations = [lambda v:v['Env'][6].update(value='new'), lambda v:v['Env'].reverse(),
                     lambda v:v['AutoUpdate'].update(ForcePullImage=False), lambda v:v.update(Status=2),
                     lambda v:v['GitConfig'].update(ConfigHash='b'*40),
                     lambda v:v['AdditionalFiles'].append('other.yml'),
                     lambda v:v['Env'][-1].update(value='b1234567-1234-4123-8123-123456789abc')]
        for mutate in mutations:
            with self.subTest(mutate=mutate):
                value = self.pilot(); mutate(value)
                self.rejects(lambda: context.close_payload(value, now=NOW))
        value = snapshot(); value['Env'][6]['value'] = 'new'
        self.rejects(lambda: context.open_payload(value, now=NOW))

    def test_git_basic_auth_preserved_without_leak(self):
        value = snapshot(); value['GitConfig']['Authentication'] = {'Username':'same-user','Password':SECRET}
        context = self.issue(value)
        body = context.open_payload(copy.deepcopy(value), now=NOW)['body']
        self.assertTrue(body['RepositoryAuthentication'])
        self.assertEqual(body['RepositoryUsername'], 'same-user')
        self.assertEqual(body['RepositoryPassword'], SECRET)
        self.assertNotIn(SECRET, json.dumps(context.safe_summary('open', now=NOW)))
        pilot = self.pilot(value); pilot['GitConfig']['Authentication']['Username'] = 'new-user'
        self.rejects(lambda: context.close_payload(pilot, now=NOW))

    def test_source_id_preserves_referenced_credentials(self):
        value = snapshot(); value['SourceID'] = 17
        value['GitConfig']['Authentication'] = {'Username':'same', 'Password':'', 'GitCredentialID':18, 'Provider':2, 'AuthorizationType':1}
        context = self.issue(value)
        self.assertEqual(context.open_payload(value, now=NOW)['body']['SourceID'], 17)
        del value['SourceID']
        self.rejects(lambda: self.issue(value))
        for source in [0, True, '17', -1]:
            value = snapshot(); value['SourceID'] = source
            self.rejects(lambda: self.issue(value))

    def test_no_auth_explicitly_false_and_autoupdate_null_preserved(self):
        value = snapshot(); value['AutoUpdate'] = None
        context = self.issue(value)
        body = context.open_payload(value, now=NOW)['body']
        self.assertFalse(body['RepositoryAuthentication'])
        self.assertIsNone(body['AutoUpdate'])
        value = snapshot(); del value['AutoUpdate']
        self.rejects(lambda: self.issue(value))

    def test_auth_shape_and_zero_reference_fields(self):
        for auth in [True, {}, {'Username':'u','Password':SECRET,'Extra':True},
                     {'Username':'u','Password':SECRET,'Provider':True},
                     {'Username':'u','Password':SECRET,'AuthorizationType':-1},
                     {'Username':'u','Password':SECRET,'GitCredentialID':1},
                     {'Username':'u\n','Password':SECRET}]:
            value = snapshot(); value['GitConfig']['Authentication'] = auth
            self.rejects(lambda: self.issue(value))
        value = snapshot(); value['GitConfig']['Authentication'] = {'Username':'u','Password':'',
            'Provider':0,'AuthorizationType':0,'GitCredentialID':0}
        context = self.issue(value)
        self.assertEqual(context.open_payload(value, now=NOW)['body']['RepositoryPassword'], '')
        value = snapshot(); value['GitConfig']['Authentication'] = None
        self.assertFalse(self.issue(value).open_payload(value, now=NOW)['body']['RepositoryAuthentication'])

    def test_exact_utf8_env_and_autoupdate_shapes(self):
        for mutate in [lambda v:v['Env'][6].update(value='\ud800'),
                       lambda v:v['Env'][6].update(value='x'*65537),
                       lambda v:v['Env'][6].update(extra=True),
                       lambda v:v['AutoUpdate'].update(ForceUpdate=1),
                       lambda v:v['AutoUpdate'].update(Webhook='invalid'),
                       lambda v:v['AutoUpdate'].update(unknown=True)]:
            value = snapshot(); mutate(value)
            self.rejects(lambda: self.issue(value))
        for commit, ref in [('B'*40, REF), ('a'*39, REF), (COMMIT,'refs/heads/main'),
                            (COMMIT,'refs/tags/other'), (True,REF)]:
            self.rejects(lambda: self.issue(expected_commit=commit, expected_ref=ref))

    def test_no_generic_gate_change_open_or_close(self):
        base = snapshot(); base['Env'][-1] = {'name':'WEACT_NEXT_CMS_WORKER_ENABLED','value':'0'}
        context = self.issue(base)
        opened = context.open_payload(base, now=NOW)['body']
        closed = context.close_payload(self.pilot(base), now=NOW)['body']
        for payload in [opened,closed]:
            values = {p['name']:p['value'] for p in payload['Env']}
            self.assertEqual(values['WEACT_CMS_WRITE_ENABLED'], '0')
            self.assertEqual(values['WEACT_CMS_WRITE_SCOPE'], 'disabled')
            self.assertEqual(values['WEACT_NEXT_CMS_WRITE_SCOPE'], 'disabled')
            self.assertEqual(values['WEACT_NEXT_CMS_WORKER_ENABLED'], '0')
        self.assertEqual(len(opened['Env']),len(base['Env'])+1)
        self.assertEqual(closed['Env'], base['Env'])

    def test_overlay_exact_only_five_env_changes(self):
        expected = '''# Dedicated run-bound draft pilot; generic writes remain disabled in the base CMS overlay.
services:
  wordpress:
    environment:
      WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW: "1"
      WEACT_NEXT_CMS_DRAFT_PILOT_RUN: "${WEACT_NEXT_CMS_DRAFT_PILOT_RUN:?owned pilot run required}"
      WEACT_DEMO: "0"
  next-cms:
    environment:
      WEACT_CMS_DRAFT_PILOT_ALLOW: "1"
      WEACT_CMS_DRAFT_PILOT_RUN: "${WEACT_NEXT_CMS_DRAFT_PILOT_RUN:?owned pilot run required}"
'''
        self.assertEqual((ROOT / 'compose.next-cms-draft-pilot.deploy.yaml').read_text(), expected)

    def test_default_direct_execution_no_api_or_secret(self):
        result = subprocess.run(['python3', str(PATH)], input=SECRET, text=True, capture_output=True)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(json.loads(result.stdout), {'status':'rejected','message':'Trusted in-process planning only'})
        self.assertEqual(result.stderr, '')

if __name__ == '__main__': unittest.main()
