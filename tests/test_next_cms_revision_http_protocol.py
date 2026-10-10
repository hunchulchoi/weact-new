"""CP79 offline preflight/proof policies; Docker and stage writes are mocked."""
import copy
import json
import pathlib
import tempfile
import unittest
from unittest import mock
from tests import test_next_cms_revisions_stage as revisions

RUN = '175be2fe-f2d5-45af-90e6-e9c822b6b887'
FIXTURE = '86c54992-a1e8-4fc5-b16c-e0cd327393c5'


def inspected(kind, name):
    labels = {'weact.fixture.owner': 'weact.next-cms.cp77.http-stack', 'weact.fixture.run': RUN}
    network = 'weact-cp77-http-' + RUN + '-network'
    if kind == 'network': return {'Name': name, 'Labels': labels}
    role = name.rsplit('-', 1)[-1]
    env = {
        'next': {'WEACT_CMS_WRITE_SCOPE': 'fixture', 'WEACT_CMS_WRITE_ENABLED': '1', 'WEACT_CMS_PROTOTYPE_ENABLED': '0', 'WEACT_CMS_ALLOW_STAGE_HTTP': '1', 'WEACT_CMS_PUBLIC_ORIGIN': 'http://127.0.0.1:18082', 'WEACT_API_BASE_URL': 'http://weact-new-nginx-1'},
        'wordpress': {'WEACT_NEXT_CMS_WRITE_SCOPE': 'fixture', 'WEACT_NEXT_CMS_BRIDGE_ENABLED': '1', 'WEACT_WORKER_ENABLED': '0', 'WEACT_DATA_SCOPE': 'weact-new', 'WORDPRESS_TABLE_PREFIX': 'weactnew_', 'WP_ENVIRONMENT_TYPE': 'staging', 'WORDPRESS_DB_HOST': 'stage.devfor.link:3306'},
        'nginx': {},
    }[role]
    ports = {'3000/tcp': [{'HostIp': '127.0.0.1', 'HostPort': '18082'}]} if role == 'next' else {}
    return {'Name': '/' + name, 'State': {'Running': True}, 'Config': {'Labels': labels, 'Env': [key + '=' + value for key, value in env.items()]}, 'NetworkSettings': {'Networks': {network: {}}, 'Ports': ports}}


class RevisionHttpProtocol(unittest.TestCase):
    def test_exact_loopback_external_v4_uuid_before_inspect(self):
        for base, run in [('https://weact-new.devfor.link', RUN), ('http://localhost:18082', RUN), ('http://127.0.0.1:18082/', RUN), ('http://127.0.0.1:18082', None), ('http://127.0.0.1:18082', RUN.upper())]:
            inspector = mock.Mock()
            with self.assertRaisesRegex(AssertionError, '^Owned revision HTTP stack rejected$'):
                revisions.assert_owned_http_stack(base, run, inspector)
            inspector.assert_not_called()

    def test_owned_network_three_containers_exact_gates_and_port(self):
        inspector = mock.Mock(side_effect=inspected)
        self.assertEqual(revisions.assert_owned_http_stack('http://127.0.0.1:18082', RUN, inspector), RUN)
        self.assertEqual(len(inspector.call_args_list), 4)
        self.assertTrue(all(call.args[1].startswith('weact-cp77-http-' + RUN + '-') for call in inspector.call_args_list))

    def test_foreign_labels_closed_gates_network_and_public_binding_refused(self):
        def changed(which, change):
            def inspect(kind, name):
                value = copy.deepcopy(inspected(kind, name))
                if name.endswith('-' + which): change(value)
                return value
            return inspect
        cases = [
            ('next', lambda v: v['Config']['Labels'].update({'weact.fixture.run': FIXTURE})),
            ('network', lambda v: v['Labels'].update({'weact.fixture.owner': 'foreign'})),
            ('wordpress', lambda v: v['State'].update(Running=False)),
            ('next', lambda v: v['Config']['Env'].append('WEACT_CMS_WRITE_SCOPE=disabled')),
            ('wordpress', lambda v: v['Config']['Env'].append('WORDPRESS_DB_HOST=localhost:3306')),
            ('nginx', lambda v: v['NetworkSettings'].update(Networks={'foreign': {}})),
            ('next', lambda v: v['NetworkSettings']['Ports']['3000/tcp'][0].update(HostIp='0.0.0.0')),
            ('wordpress', lambda v: v['NetworkSettings'].update(Ports={'9000/tcp': [{'HostIp': '127.0.0.1', 'HostPort': '19000'}]})),
        ]
        for role, change in cases:
            with self.subTest(role=role):
                with self.assertRaisesRegex(AssertionError, '^Owned revision HTTP stack rejected$'):
                    revisions.assert_owned_http_stack('http://127.0.0.1:18082', RUN, changed(role, change))

    def test_inspect_failure_contains_no_docker_credentials(self):
        inspector = mock.Mock(side_effect=RuntimeError('password=private-secret'))
        with self.assertRaisesRegex(AssertionError, '^Owned revision HTTP stack rejected$'):
            revisions.assert_owned_http_stack('http://127.0.0.1:18082', RUN, inspector)

    def test_early_proof_records_only_owned_run_before_setup(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            path = revisions.write_revision_http_proof(root, FIXTURE, RUN)
            proof = json.loads(path.read_text())
            self.assertEqual(path.name, 'next-cms-cp79-revisions-http-proof.json')
            self.assertEqual(proof['fixtureRun'], FIXTURE)
            self.assertEqual(proof['stackRun'], RUN)
            self.assertEqual(proof['result'], 'FAIL')
            self.assertEqual(proof['customerWrites'], 0)
            self.assertNotIn('residual', proof)

    def test_proof_rejects_private_metrics_invalid_uuid_and_residual(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            for changes in [{'metrics': {'cookieValue': 'secret'}}, {'metrics': {'nativeRestores': 'secret'}}, {'residual': {'users': 0}}, {'result': 'secret'}]:
                with self.assertRaisesRegex(AssertionError, '^Owned revision HTTP proof rejected$'):
                    revisions.write_revision_http_proof(root, FIXTURE, RUN, **changes)
            with self.assertRaisesRegex(AssertionError, '^Owned revision HTTP proof rejected$'):
                revisions.write_revision_http_proof(root, '../private', RUN)

    def test_final_proof_safe_metrics_and_cleanup(self):
        residual = dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0)
        with tempfile.TemporaryDirectory() as directory:
            path = revisions.write_revision_http_proof(pathlib.Path(directory), FIXTURE, RUN, metrics={'nativeRestores': 4, 'previewPhotosArePlaceholders': True}, residual=residual, result='PASS')
            proof = json.loads(path.read_text())
            self.assertEqual(proof['nativeRestores'], 4)
            self.assertEqual(proof['residual'], residual)
            self.assertTrue(proof['previewPhotosArePlaceholders'])

    def test_abort_still_persists_fail_and_exact_cleanup(self):
        residual = dict(users=0, posts=0, media=0, projections=0, options=0, s3Objects=0)
        runner = revisions.NextCmsRevisionsStage(methodName='runTest')
        def fixture(mode, *args):
            if mode == 'setup': raise AssertionError('Injected setup failure')
            self.assertEqual(mode, 'cleanup')
            return {'residual': residual}
        with tempfile.TemporaryDirectory() as directory, mock.patch.object(revisions, 'ROOT', pathlib.Path(directory)), mock.patch.object(revisions, 'assert_owned_http_stack', return_value=RUN), mock.patch.object(runner, 'fixture_command', side_effect=fixture), mock.patch('builtins.print'):
            with self.assertRaisesRegex(AssertionError, '^Injected setup failure$'):
                runner.test_historical_body_photo_featured_restore_and_owned_cleanup()
            proof = json.loads((pathlib.Path(directory) / 'artifacts/next-cms-cp79-revisions-http-proof.json').read_text())
            self.assertEqual(proof['result'], 'FAIL')
            self.assertEqual(proof['residual'], residual)
            self.assertEqual(proof['fixtureRun'], runner.run)

    def test_failed_cleanup_persists_recovery_run_and_safe_diagnostic(self):
        runner = revisions.NextCmsRevisionsStage(methodName='runTest')
        with tempfile.TemporaryDirectory() as directory, mock.patch.object(revisions, 'ROOT', pathlib.Path(directory)), mock.patch.object(revisions, 'assert_owned_http_stack', return_value=RUN), mock.patch.object(runner, 'fixture_command', side_effect=RuntimeError('password=private-secret')):
            with self.assertRaisesRegex(AssertionError, '^Owned revision cleanup incomplete; preserve stack/state for recovery$'):
                runner.test_historical_body_photo_featured_restore_and_owned_cleanup()
            proof = json.loads((pathlib.Path(directory) / 'artifacts/next-cms-cp79-revisions-http-proof.json').read_text())
            self.assertEqual(proof['result'], 'FAIL')
            self.assertTrue(proof['cleanupFailed'])
            self.assertNotIn('private-secret', repr(proof))

    def test_cookie_nonce_and_bounded_response_disclosure_guard(self):
        cookie = 'wordpress_logged_in_' + 'a' * 32 + '=actor%7Ctoken%7Chmac'
        revisions.revision_response_guard(b'{"ok":true}', [cookie])
        for raw in [cookie.encode(), b'actor|token|hmac', b'{"restNonce":"secret"}', b'_wpnonce=secret']:
            with self.assertRaises(AssertionError) as caught:
                revisions.revision_response_guard(raw, [cookie])
            self.assertNotIn('secret', str(caught.exception))


if __name__ == '__main__': unittest.main()
