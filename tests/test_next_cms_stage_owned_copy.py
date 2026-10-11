"""Synthetic Docker state machine. No daemon, network, DB, S3 or Stage calls."""
import copy
import importlib.util
import json
import pathlib
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

c = load('stage_owned_copy', ROOT / 'scripts/fixtures/next-cms-stage-owned-copy.py')
fixtures = load('stage_read_fixtures', ROOT / 'tests/test_next_cms_stage_read_evidence.py')
RUN = '175be2fe-f2d5-45af-90e6-e9c822b6b887'
NOW = 1791676800
SECRET = fixtures.SECRET


class Clock:
    def __init__(self): self.value = 0
    def monotonic(self): return self.value
    def sleep(self, seconds): self.value += seconds


class Api:
    def __init__(self, manifest):
        self.read = fixtures.FakeGet(manifest); self.manifest = manifest
        self.calls = []; self.volume = None; self.container = None; self.hook = None; self.exit_code = 0; self.running = False
        self.vendor = {'relevanssi/plugin.php': b'qualified synthetic vendor'}
        self.missing_source_image = False; self.candidate_id = 'sha256:' + '4' * 64
        self.official_entry = b'#!/bin/sh\n# synthetic official entrypoint\n'
        self.image_labels = {}

    def request(self, method, path, body=None, *, limit, timeout):
        self.calls.append((method, path, copy.deepcopy(body)))
        self.assert_bounds(limit, timeout)
        if self.hook:
            result = self.hook(method, path, body)
            if result is not None: return result
        if method == 'GET':
            if path == c.volume_path(c.names(RUN)['volume']):
                return (200, json.dumps(self.volume).encode()) if self.volume else (404, b'')
            if path == c.container_path(c.names(RUN)['container']):
                return (200, json.dumps(self.container).encode()) if self.container else (404, b'')
            if path == c.container_path('9' * 64):
                return (200, json.dumps(self.container).encode()) if self.container else (404, b'')
            if '/images/' in path:
                if self.missing_source_image and path == c.PREFIX + '/images/sha256:' + '1' * 64 + '/json': return 404, b''
                identifier = self.candidate_id if self.missing_source_image else 'sha256:' + '1' * 64
                return 200, json.dumps({'Id': identifier, 'Config': {'Env': ['PATH=/usr/bin'], 'Entrypoint': c.e.ENTRIES['wordpress'], 'Volumes': {'/var/www/html': {}}, 'Labels': self.image_labels}}).encode()
            if '/archive?' in path and '/containers/' + '9' * 64 + '/' in path:
                remote = c.archive_remote(path)
                if remote == '/usr/local/bin/docker-entrypoint.sh': return 200, fixtures.archive({'docker-entrypoint.sh': self.official_entry})
                if remote == c.e.TEMPLATE_PATH: return 200, self.read.responses[c.e.archive_path('1' * 64, c.e.TEMPLATE_PATH)]
                for kind, candidate_remote, source in c.e.ARCHIVES:
                    if kind == 'wordpress' and candidate_remote == remote:
                        return 200, self.read.responses[c.e.archive_path('1' * 64, remote)]
                if remote == '/opt/weact/plugins/relevanssi': return 200, fixtures.archive(self.vendor)
                if remote == '/target/wp-config.php':
                    return 200, self.read.responses[c.e.archive_path('1' * 64, c.e.CONFIG_PATH)]
                if remote == '/target/wp-content/plugins/relevanssi': return 200, fixtures.archive(self.vendor)
                mapping = {'/target/wp-content/plugins/weact-core': c.e.CODE_PREFIXES[0], '/target/wp-content/themes/weact': c.e.CODE_PREFIXES[1]}
                source = mapping[remote]; root = remote.rsplit('/', 1)[-1]
                values = {root + '/' + p[len(source) + 1:]: v for p, v in self.manifest.items() if p.startswith(source + '/')}
                return 200, fixtures.archive(values)
            if '/archive?' in path and c.archive_remote(path) == '/opt/weact/plugins/relevanssi': return 200, fixtures.archive(self.vendor)
            if '/archive?' in path and c.archive_remote(path) == '/usr/local/bin/docker-entrypoint.sh': return 200, fixtures.archive({'docker-entrypoint.sh': self.official_entry})
            return 200, self.read(path, limit)
        if method == 'POST' and path == c.PREFIX + '/volumes/create':
            self.volume = {'Name': body['Name'], 'Labels': body['Labels'], 'Driver': 'local', 'Scope': 'local', 'Options': None}
            return 201, json.dumps(self.volume).encode()
        if method == 'POST' and '/containers/create?' in path:
            config = {key: copy.deepcopy(body[key]) for key in ('Image', 'Entrypoint', 'Cmd', 'Labels', 'Env')}
            config['Env'] = ['PATH=/usr/bin']; config['User'] = body['User']
            config['Labels'] = {**self.image_labels, **body['Labels']}
            self.container = {'Id': '9' * 64, 'Name': '/' + c.names(RUN)['container'], 'Image': body['Image'], 'Config': config,
                              'HostConfig': copy.deepcopy(body['HostConfig']),
                              'Mounts': [{'Type': 'volume', 'Name': m['Source'], 'Destination': m['Target'], 'RW': not m['ReadOnly']} for m in body['HostConfig']['Mounts']],
                              'NetworkSettings': {'Networks': {'none': {'NetworkID': 'd' * 64}}},
                              'State': {'Status': 'created', 'Running': False, 'ExitCode': 0}}
            return 201, b'{"Id":"' + b'9' * 64 + b'","Warnings":[]}'
        if method == 'POST' and path.endswith('/start'):
            self.container['State'] = {'Status': 'running' if self.running else 'exited', 'Running': self.running, 'ExitCode': self.exit_code}
            return 204, b''
        if method == 'DELETE' and '/containers/' in path:
            self.container = None; return 204, b''
        if method == 'DELETE' and '/volumes/' in path:
            self.volume = None; return 204, b''
        raise AssertionError('Unexpected synthetic API operation')

    def assert_bounds(self, limit, timeout):
        assert 0 < limit <= c.e.ARCHIVE_LIMIT
        assert 0 < timeout <= 30


class OwnedCopy(unittest.TestCase):
    def setUp(self):
        _, self.manifest = fixtures.fixture(); self.api = Api(self.manifest); self.clock = Clock()
        self.patch = mock.patch.object(c.e, 'qualified_git_manifest', return_value=self.manifest); self.git = self.patch.start(); self.addCleanup(self.patch.stop)

    def prepare(self, run=RUN):
        return c.prepare_copy(run, self.api, ROOT, now=NOW, monotonic=self.clock.monotonic, sleep=self.clock.sleep)

    def test_real_evidence_to_copy_only_and_readback_without_acceptance_or_secret(self):
        result = self.prepare(); safe = result.safe_summary()
        self.assertTrue(safe['copiedCodeVerified']); self.assertTrue(safe['copiedConfigMatchesSource']); self.assertTrue(safe['sourceStable'])
        self.assertFalse(safe['acceptanceCompleted']); self.assertFalse(safe['nativeStartupReadOnly']); self.assertFalse(safe['publishedFixtureAllowed'])
        self.assertNotIn(SECRET, json.dumps(safe) + repr(result))
        self.git.assert_called_once_with(ROOT)
        mutations = [call for call in self.api.calls if call[0] != 'GET']
        self.assertEqual([x[0] for x in mutations], ['POST', 'POST', 'POST'])
        body = mutations[1][2]; self.assertEqual(body['Env'], []); self.assertEqual(body['Entrypoint'], ['/bin/sh']); self.assertEqual(body['Cmd'], ['-eu', '-c', c.COPY_COMMAND])
        self.assertEqual(body['HostConfig']['NetworkMode'], 'none'); self.assertEqual(body['HostConfig']['PortBindings'], {}); self.assertFalse(body['HostConfig']['PublishAllPorts'])
        self.assertEqual(body['HostConfig']['Mounts'], [{'Type': 'volume', 'Source': 'weact-new_wp_data', 'Target': '/source', 'ReadOnly': True, 'VolumeOptions': {'NoCopy': True}}, {'Type': 'volume', 'Source': c.names(RUN)['volume'], 'Target': '/target', 'ReadOnly': False, 'VolumeOptions': {'NoCopy': True}}])
        self.assertNotIn('NetworkingConfig', body)

    def test_name_collision_has_zero_create_and_never_deletes_existing(self):
        for kind in ('container', 'volume'):
            api = Api(self.manifest)
            if kind == 'container': api.container = {'Id': 'f' * 64}
            else: api.volume = {'Name': c.names(RUN)['volume']}
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertEqual(str(caught.exception), 'nameExists')
            self.assertTrue(all(x[0] == 'GET' for x in api.calls))

    def test_invalid_run_rejected_before_any_api_or_git(self):
        for run in (RUN.upper(), '../x', None, '175be2fe-f2d5-15af-90e6-e9c822b6b887'):
            with self.assertRaises(c.CopyError): self.prepare(run)
        self.assertEqual(self.api.calls, []); self.git.assert_not_called()

    def test_code_config_and_image_mismatch_cannot_be_caller_attested(self):
        for kind in ('code', 'config', 'image'):
            api = Api(self.manifest)
            if kind == 'code': api.read.responses[c.e.archive_path('1' * 64, '/opt/weact/plugins/weact-core')] = fixtures.archive({'weact-core/file.php': b'wrong'})
            if kind == 'config': api.read.responses[c.e.archive_path('1' * 64, c.e.CONFIG_PATH)] = fixtures.archive({'wp-config.php': b'invalid-' + SECRET.encode()})
            if kind == 'image': api.hook = lambda method, path, body: (200, b'{"Id":"sha256:' + b'f' * 64 + b'","Config":{"Env":[]}}') if '/images/' in path else None
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertNotIn(SECRET, str(caught.exception)); self.assertTrue(all(x[0] == 'GET' for x in api.calls))

    def test_failed_copy_exit_rolls_back_only_new_owned_resources(self):
        self.api.exit_code = 7
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(str(caught.exception), 'copyFailed'); self.assertIsNone(self.api.container); self.assertIsNone(self.api.volume)
        deleted = [x[1] for x in self.api.calls if x[0] == 'DELETE']
        self.assertEqual(deleted, [c.PREFIX + '/containers/' + '9' * 64 + '?force=true&v=false', c.volume_path(c.names(RUN)['volume'])])
        self.assertNotIn('weact-new_wp_data', ''.join(deleted))

    def test_bounded_wait_never_boots_application_or_auto_retries_start(self):
        self.api.running = True
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(str(caught.exception), 'copyTimeout'); self.assertLessEqual(self.clock.value, 121)
        self.assertEqual(len([x for x in self.api.calls if x[0] == 'POST' and x[1].endswith('/start')]), 1)
        self.assertIsNone(self.api.container); self.assertIsNone(self.api.volume)

    def test_readback_changed_code_config_and_source_after_copy_fail_closed(self):
        for kind in ('code', 'config', 'source'):
            api = Api(self.manifest)
            def hook(method, path, body):
                if method == 'GET' and api.container and '/archive?' in path and '/containers/' + '9' * 64 in path:
                    remote = c.archive_remote(path)
                    if kind == 'code' and remote.endswith('weact-core'): return 200, fixtures.archive({'weact-core/file.php': b'changed'})
                    if kind == 'config' and remote.endswith('wp-config.php'): return 200, fixtures.archive({'wp-config.php': b'changed-' + SECRET.encode()})
                if kind == 'source' and api.container and path == c.e.inspect_path('wordpress'):
                    row = json.loads(api.read.responses[path]); row['Id'] = 'f' * 64; return 200, json.dumps(row).encode()
                return None
            api.hook = hook
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError): self.prepare()
            self.assertIsNone(api.container); self.assertIsNone(api.volume)

    def test_cleanup_guards_ownership_mounts_network_and_ids_before_any_delete(self):
        for mutate in (lambda api: api.container['Config']['Labels'].update({'weact.fixture.run': 'foreign'}), lambda api: api.container['HostConfig'].update(NetworkMode='bridge'), lambda api: api.container['Mounts'][0].update(RW=True), lambda api: api.container.update(Id='f' * 64), lambda api: api.volume.update(Labels={})):
            api = Api(self.manifest)
            with mock.patch.object(self, 'api', api): result = self.prepare()
            mutate(api); before = len(api.calls)
            with self.assertRaises(c.CopyError): c.cleanup_copy(result, api)
            self.assertTrue(all(x[0] == 'GET' for x in api.calls[before:]))

    def test_explicit_cleanup_removes_only_owned_copy_and_preserves_source(self):
        result = self.prepare(); before = copy.deepcopy(self.api.read.responses)
        summary = c.cleanup_copy(result, self.api)
        self.assertTrue(summary['ownedCopyRemoved']); self.assertFalse(summary['acceptanceCompleted'])
        self.assertEqual(self.api.read.responses, before); self.assertIsNone(self.api.volume); self.assertIsNone(self.api.container)
        with self.assertRaises(c.CopyError): c.cleanup_copy({'verified': True, 'run': RUN}, self.api)

    def test_real_docker_omitempty_mount_and_restart_defaults_are_safe(self):
        result = self.prepare()
        self.api.container['HostConfig']['Mounts'][1].pop('ReadOnly')
        self.api.container['HostConfig']['RestartPolicy']['MaximumRetryCount'] = 0
        self.api.container['HostConfig']['PortBindings'] = None
        self.assertTrue(c.cleanup_copy(result, self.api)['ownedCopyRemoved'])

    def test_docker_capability_security_option_and_hostname_normalization(self):
        for security in ('no-new-privileges', 'no-new-privileges=true', 'no-new-privileges:true'):
            api = Api(self.manifest)
            with mock.patch.object(self, 'api', api): result = self.prepare()
            host = api.container['HostConfig']; host['CapAdd'] = ['CAP_FOWNER', 'CAP_CHOWN', 'CAP_DAC_OVERRIDE']; host['CapDrop'] = ['CAP_ALL']; host['SecurityOpt'] = [security]
            api.container['Config']['Hostname'] = '9' * 12; api.container['Config']['Env'] = ['HOSTNAME=' + '9' * 12, 'PATH=/usr/bin']
            self.assertTrue(c.cleanup_copy(result, api)['ownedCopyRemoved'])

    def test_normalization_never_allows_extra_caps_false_nnp_or_foreign_hostname(self):
        for mutate in (lambda row: row['HostConfig'].update(CapAdd=['CAP_CHOWN', 'CAP_DAC_OVERRIDE', 'CAP_FOWNER', 'CAP_SYS_ADMIN']), lambda row: row['HostConfig'].update(SecurityOpt=['no-new-privileges:false']), lambda row: row['Config']['Env'].append('HOSTNAME=foreign'), lambda row: row['Config'].update(Hostname='foreign'), lambda row: row['Config']['Env'].append('PATH=/different')):
            api = Api(self.manifest)
            with mock.patch.object(self, 'api', api): result = self.prepare()
            mutate(api.container); before = len(api.calls)
            with self.assertRaises(c.CopyError): c.cleanup_copy(result, api)
            self.assertTrue(all(method == 'GET' for method, _, _ in api.calls[before:]))

    def test_ambiguous_create_response_discovers_only_unique_attempt_owned_objects(self):
        for stage in ('volume', 'container'):
            api = Api(self.manifest); original = api.request
            def request(method, path, body=None, *, limit, timeout):
                value = original(method, path, body, limit=limit, timeout=timeout)
                if method == 'POST' and ((stage == 'volume' and path.endswith('/volumes/create')) or (stage == 'container' and '/containers/create?' in path)):
                    return 503, b'private upstream error-' + SECRET.encode()
                return value
            api.request = request
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertEqual(caught.exception.cleanup, 'completed')
            self.assertIsNone(api.container); self.assertIsNone(api.volume)
            self.assertNotIn(SECRET, str(caught.exception))

    def test_foreign_racing_volume_is_never_adopted_or_removed(self):
        original = self.api.request
        def request(method, path, body=None, *, limit, timeout):
            value = original(method, path, body, limit=limit, timeout=timeout)
            if method == 'POST' and path.endswith('/volumes/create'):
                self.api.volume['Labels']['weact.fixture.copy-attempt'] = 'foreign'
            return value
        self.api.request = request
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(caught.exception.cleanup, 'blocked')
        self.assertIsNotNone(self.api.volume)
        self.assertFalse(any(method == 'DELETE' for method, _, _ in self.api.calls))

    def test_create_conflict_cleans_own_volume_but_never_foreign_container(self):
        self.api.hook = lambda method, path, body: (409, b'') if method == 'POST' and '/containers/create?' in path else None
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(caught.exception.cleanup, 'completed')
        self.assertIsNone(self.api.volume); self.assertIsNone(self.api.container)
        self.assertEqual([path for method, path, _ in self.api.calls if method == 'DELETE'], [c.volume_path(c.names(RUN)['volume'])])

    def test_unsafe_copy_container_profile_is_blocked_before_start(self):
        for mutate in (lambda row: row['HostConfig']['Mounts'][0].update(ReadOnly=False), lambda row: row['HostConfig'].update(Binds=['/host:/danger']), lambda row: row['HostConfig'].update(PidMode='host'), lambda row: row['HostConfig'].update(PortBindings={'80/tcp': [{'HostPort': '9999'}]}), lambda row: row['Config']['Env'].append('WORDPRESS_DB_PASSWORD=' + SECRET)):
            api = Api(self.manifest); original = api.request
            def request(method, path, body=None, *, limit, timeout):
                value = original(method, path, body, limit=limit, timeout=timeout)
                if method == 'POST' and '/containers/create?' in path: mutate(api.container)
                return value
            api.request = request
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError): self.prepare()
            self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in api.calls))
            self.assertFalse(any(method == 'DELETE' for method, _, _ in api.calls))

    def test_image_inherited_db_env_or_unavailable_inspect_has_no_create(self):
        for status, raw in ((404, b''), (200, json.dumps({'Id': 'sha256:' + '1' * 64, 'Config': {'Env': ['WORDPRESS_DB_PASSWORD=' + SECRET], 'Entrypoint': c.e.ENTRIES['wordpress']}}).encode())):
            api = Api(self.manifest); api.hook = lambda method, path, body: (status, raw) if '/images/' in path else None
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError): self.prepare()
            self.assertTrue(all(method == 'GET' for method, _, _ in api.calls))

    def test_source_config_changed_in_place_after_copy_is_not_verified(self):
        api = self.api; original = api.request
        def request(method, path, body=None, *, limit, timeout):
            value = original(method, path, body, limit=limit, timeout=timeout)
            if method == 'POST' and path.endswith('/start'):
                api.read.responses[c.e.archive_path('1' * 64, c.e.CONFIG_PATH)] = fixtures.archive({'wp-config.php': fixtures.template().replace(b'put your unique phrase here', b'changed-salt')})
            return value
        api.request = request
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(str(caught.exception), 'readbackFailed'); self.assertEqual(caught.exception.cleanup, 'completed')

    def test_no_default_api_or_cli_cannot_accidentally_connect(self):
        source = (ROOT / 'scripts/fixtures/next-cms-stage-owned-copy.py').read_text()
        for forbidden in ('infra-env', 'import socket', 'import requests', 'urllib.request', 'os.environ', '__main__'):
            self.assertNotIn(forbidden, source)

    def test_actual_immutable_git_manifest_feeds_entire_mock_copy_readback(self):
        self.patch.stop()
        manifest = c.e.qualified_git_manifest(ROOT)
        api = Api(manifest)
        result = c.prepare_copy(RUN, api, ROOT, now=NOW, monotonic=self.clock.monotonic, sleep=self.clock.sleep)
        self.assertTrue(result.safe_summary()['copiedCodeVerified']); self.assertGreater(len(manifest), 100)

    def test_total_deadline_after_ambiguous_volume_create_still_guarded_cleanup(self):
        api = self.api; original = api.request
        def request(method, path, body=None, *, limit, timeout):
            response = original(method, path, body, limit=limit, timeout=timeout)
            if method == 'POST' and path.endswith('/volumes/create'): self.clock.value += c.OPERATION_TIMEOUT + 1
            return response
        api.request = request
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(str(caught.exception), 'operationTimeout'); self.assertEqual(caught.exception.cleanup, 'completed')
        self.assertIsNone(api.volume); self.assertIsNone(api.container)

    def test_unbounded_malformed_response_and_private_exception_fail_before_mutation(self):
        for response in ((200, b'x' * (c.e.JSON_LIMIT + 1)), (200, b'{"Id":38,"Id":38}'), {'verified': True}):
            api = Api(self.manifest); api.hook = lambda method, path, body: response if path == '/api/stacks/38' else None
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertNotIn(SECRET, str(caught.exception)); self.assertTrue(all(method == 'GET' for method, _, _ in api.calls))
        self.api.request = mock.Mock(side_effect=RuntimeError(SECRET))
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(str(caught.exception), 'apiFailed')

    def test_cleanup_second_phase_volume_replacement_is_not_deleted(self):
        result = self.prepare(); api = self.api; original = api.request
        def request(method, path, body=None, *, limit, timeout):
            response = original(method, path, body, limit=limit, timeout=timeout)
            if method == 'DELETE' and '/containers/' in path: api.volume['Labels']['weact.fixture.copy-attempt'] = 'foreign'
            return response
        api.request = request
        with self.assertRaises(c.CopyError): c.cleanup_copy(result, api)
        self.assertIsNotNone(api.volume)
        self.assertFalse(any(method == 'DELETE' and '/volumes/' in path for method, path, _ in api.calls))

    def test_engine_volume_population_cannot_write_original_during_mount_setup(self):
        result = self.prepare(); body = result._body
        self.assertTrue(body['HostConfig']['Mounts'][0]['VolumeOptions']['NoCopy'])
        self.api.container['HostConfig']['Mounts'][0]['VolumeOptions']['NoCopy'] = False
        before = len(self.api.calls)
        with self.assertRaises(c.CopyError): c.cleanup_copy(result, self.api)
        self.assertTrue(all(method == 'GET' for method, _, _ in self.api.calls[before:]))

    def test_source_container_ids_can_never_be_started_or_deleted_as_copy(self):
        api = self.api; original = api.request
        def request(method, path, body=None, *, limit, timeout):
            response = original(method, path, body, limit=limit, timeout=timeout)
            if method == 'POST' and '/containers/create?' in path:
                api.container['Id'] = '1' * 64
                return 201, b'{"Id":"' + b'1' * 64 + b'","Warnings":[]}'
            return response
        api.request = request
        with self.assertRaises(c.CopyError): self.prepare()
        self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in api.calls))
        self.assertFalse(any(method == 'DELETE' and '/containers/' + '1' * 64 in path for method, path, _ in api.calls))

    def test_missing_operating_image_uses_fixed_tag_candidate_only_after_stopped_manifest(self):
        self.api.missing_source_image = True
        result = self.prepare(); safe = result.safe_summary()
        self.assertTrue(safe['candidateImageUsed']); self.assertTrue(safe['candidateImageManifestVerified'])
        created = next(body for method, path, body in self.api.calls if method == 'POST' and '/containers/create?' in path)
        self.assertEqual(created['Image'], self.api.candidate_id)
        start = next(i for i, (method, path, _) in enumerate(self.api.calls) if method == 'POST' and path.endswith('/start'))
        prior = {c.archive_remote(path) for method, path, _ in self.api.calls[:start] if method == 'GET' and '/containers/' + '9' * 64 + '/archive?' in path}
        self.assertEqual(prior, {'/opt/weact/plugins/weact-core', '/opt/weact/themes/weact', '/workspace/scripts/fixtures', '/usr/local/bin/weact-entrypoint.sh', '/usr/local/etc/php/conf.d/weact-uploads.ini', '/opt/weact/plugins/relevanssi', c.e.TEMPLATE_PATH, '/usr/local/bin/docker-entrypoint.sh'})
        self.assertFalse(safe['nativeStartupReadOnly']); self.assertFalse(safe['acceptanceCompleted'])

    def test_every_candidate_manifest_mismatch_has_zero_start_and_owned_cleanup(self):
        paths = ('/opt/weact/plugins/weact-core', '/opt/weact/themes/weact', '/workspace/scripts/fixtures', '/usr/local/bin/weact-entrypoint.sh', '/usr/local/etc/php/conf.d/weact-uploads.ini', '/opt/weact/plugins/relevanssi', c.e.TEMPLATE_PATH, '/usr/local/bin/docker-entrypoint.sh')
        for selected in paths:
            api = Api(self.manifest); api.missing_source_image = True
            def hook(method, path, body):
                if method == 'GET' and '/containers/' + '9' * 64 + '/archive?' in path and c.archive_remote(path) == selected:
                    return 200, fixtures.archive({selected.rsplit('/', 1)[-1]: b'wrong-' + SECRET.encode()})
                return None
            api.hook = hook
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertEqual(caught.exception.cleanup, 'completed')
            self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in api.calls))
            self.assertIsNone(api.container); self.assertIsNone(api.volume)
            self.assertNotIn(SECRET, str(caught.exception))

    def test_non404_image_error_never_uses_tag_and_tag_never_is_creation_selector(self):
        for status in (401, 403, 500, 503):
            api = Api(self.manifest); api.hook = lambda method, path, body: (status, b'') if '/images/' in path else None
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError): self.prepare()
            self.assertFalse(any('/images/weact-new-wordpress/' in path for _, path, _ in api.calls))
            self.assertTrue(all(method == 'GET' for method, _, _ in api.calls))

    def test_candidate_id_reinspection_and_db_env_must_pass_before_any_create(self):
        for kind in ('malformed', 'missing', 'different', 'dbEnv'):
            api = Api(self.manifest); api.missing_source_image = True
            def hook(method, path, body):
                if kind == 'malformed' and path == c.PREFIX + '/images/weact-new-wordpress/json': return 200, b'{"Id":"latest","Config":{}}'
                if path == c.PREFIX + '/images/' + api.candidate_id + '/json':
                    if kind == 'missing': return 404, b''
                    identifier = 'sha256:' + '5' * 64 if kind == 'different' else api.candidate_id
                    env = ['WORDPRESS_DB_PASSWORD=' + SECRET] if kind == 'dbEnv' else ['PATH=/usr/bin']
                    return 200, json.dumps({'Id': identifier, 'Config': {'Env': env, 'Entrypoint': c.e.ENTRIES['wordpress'], 'Volumes': {'/var/www/html': {}}}}).encode()
                return None
            api.hook = hook
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError): self.prepare()
            self.assertTrue(all(method == 'GET' for method, _, _ in api.calls))

    def test_declared_volume_mask_never_creates_anonymous_wp_volume(self):
        result = self.prepare()
        self.assertEqual(result._body['HostConfig']['Tmpfs']['/var/www/html'], 'ro,nosuid,nodev,size=1m,mode=0555')
        self.api.container['Mounts'].reverse()
        self.api.container['Mounts'].append({'Type': 'tmpfs', 'Destination': '/var/www/html', 'RW': False})
        self.assertTrue(c.cleanup_copy(result, self.api)['ownedCopyRemoved'])

    def test_unknown_image_volume_or_anonymous_mount_is_rejected(self):
        api = Api(self.manifest)
        api.hook = lambda method, path, body: (200, json.dumps({'Id': 'sha256:' + '1' * 64, 'Config': {'Env': ['PATH=/usr/bin'], 'Entrypoint': c.e.ENTRIES['wordpress'], 'Volumes': {'/var/www/html': {}, '/extra': {}}}}).encode()) if '/images/' in path else None
        with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError): self.prepare()
        self.assertTrue(all(method == 'GET' for method, _, _ in api.calls))
        result = self.prepare(); self.api.container['Mounts'].append({'Type': 'volume', 'Name': 'anonymous', 'Destination': '/var/www/html', 'RW': False})
        before = len(self.api.calls)
        with self.assertRaises(c.CopyError): c.cleanup_copy(result, self.api)
        self.assertTrue(all(method == 'GET' for method, _, _ in self.api.calls[before:]))

    def test_source_code_changes_during_candidate_review_never_start_copy(self):
        self.api.missing_source_image = True
        original = self.api.request
        def request(method, path, body=None, *, limit, timeout):
            response = original(method, path, body, limit=limit, timeout=timeout)
            if method == 'GET' and path == c.archive_path('9' * 64, c.OFFICIAL_ENTRYPOINT):
                source = c.e.archive_path('1' * 64, '/var/www/html/wp-content/plugins/weact-core')
                self.api.read.responses[source] = fixtures.archive({'weact-core/file.php': b'changed'})
            return response
        self.api.request = request
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(caught.exception.cleanup, 'completed')
        self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in self.api.calls))

    def test_candidate_archive_traversal_is_rejected_before_start(self):
        self.api.missing_source_image = True
        self.api.hook = lambda method, path, body: (200, fixtures.archive({'weact-core/../escape': b'unsafe'})) if method == 'GET' and path == c.archive_path('9' * 64, '/opt/weact/plugins/weact-core') else None
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(caught.exception.cleanup, 'completed')
        self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in self.api.calls))

    def test_candidate_is_stopped_and_source_template_entrypoint_config_are_reread(self):
        for kind in ('running', 'template', 'official', 'config'):
            api = Api(self.manifest); api.missing_source_image = True
            original = api.request
            def request(method, path, body=None, *, limit, timeout):
                response = original(method, path, body, limit=limit, timeout=timeout)
                if method == 'POST' and '/containers/create?' in path and kind == 'running':
                    api.container['State'].update(Status='running', Running=True)
                if method == 'GET' and path == c.archive_path('9' * 64, c.OFFICIAL_ENTRYPOINT):
                    if kind == 'official': api.official_entry = b'changed'
                    if kind == 'template': api.read.responses[c.e.archive_path('1' * 64, c.e.TEMPLATE_PATH)] = fixtures.archive({'wp-config-docker.php': b'changed'})
                    if kind == 'config': api.read.responses[c.e.archive_path('1' * 64, c.e.CONFIG_PATH)] = fixtures.archive({'wp-config.php': b'changed'})
                return response
            api.request = request
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertEqual(caught.exception.cleanup, 'completed')
            self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in api.calls))

    def test_actual_immutable_manifest_checks_candidate_without_tag_selector(self):
        self.patch.stop()
        manifest = c.e.qualified_git_manifest(ROOT)
        api = Api(manifest); api.missing_source_image = True
        result = c.prepare_copy(RUN, api, ROOT, now=NOW, monotonic=self.clock.monotonic, sleep=self.clock.sleep)
        self.assertTrue(result.safe_summary()['candidateImageManifestVerified'])
        self.assertGreater(len(manifest), 100)
        self.assertEqual(result._image, api.candidate_id)

    def test_volume_create_accepts_docker_200_and_201_but_container_requires_201(self):
        for volume_status in (200, 201):
            api = Api(self.manifest); original = api.request
            def request(method, path, body=None, *, limit, timeout):
                status, raw = original(method, path, body, limit=limit, timeout=timeout)
                return (volume_status, raw) if method == 'POST' and path.endswith('/volumes/create') else (status, raw)
            api.request = request
            with mock.patch.object(self, 'api', api): result = self.prepare()
            self.assertTrue(result.safe_summary()['copiedCodeVerified'])
            self.assertTrue(c.cleanup_copy(result, api)['ownedCopyRemoved'])
        for endpoint, status in (('volume', 202), ('volume', 204), ('volume', 400), ('volume', 409), ('volume', 500), ('container', 200)):
            api = Api(self.manifest); original = api.request
            def request(method, path, body=None, *, limit, timeout):
                actual, raw = original(method, path, body, limit=limit, timeout=timeout)
                selected = path.endswith('/volumes/create') if endpoint == 'volume' else '/containers/create?' in path
                return (status, raw) if method == 'POST' and selected else (actual, raw)
            api.request = request
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertEqual(caught.exception.cleanup, 'completed')
            self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in api.calls))
            self.assertIsNone(api.container); self.assertIsNone(api.volume)

    def test_trusted_image_compose_labels_are_merged_only_for_container(self):
        for candidate in (False, True):
            api = Api(self.manifest); api.missing_source_image = candidate
            api.image_labels = {'com.docker.compose.project': 'weact-new', 'com.docker.compose.service': 'wordpress', 'com.docker.compose.version': ''}
            with mock.patch.object(self, 'api', api): result = self.prepare()
            self.assertEqual(api.container['Config']['Labels'], {**api.image_labels, **result._labels})
            self.assertEqual(api.volume['Labels'], result._labels)
            self.assertEqual(result._body['Labels'], result._labels)
            self.assertTrue(c.cleanup_copy(result, api)['ownedCopyRemoved'])

    def test_unknown_create_warning_stays_blocked_but_image_labels_allow_owned_cleanup(self):
        self.api.image_labels = {'com.docker.compose.project': 'weact-new', 'com.docker.compose.service': 'wordpress', 'com.docker.compose.version': ''}
        original = self.api.request
        def request(method, path, body=None, *, limit, timeout):
            status, raw = original(method, path, body, limit=limit, timeout=timeout)
            if method == 'POST' and '/containers/create?' in path:
                return status, json.dumps({'Id': '9' * 64, 'Warnings': ['unknown platform warning']}).encode()
            return status, raw
        self.api.request = request
        with self.assertRaises(c.CopyError) as caught: self.prepare()
        self.assertEqual(caught.exception.cleanup, 'completed')
        self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in self.api.calls))
        self.assertIsNone(self.api.container); self.assertIsNone(self.api.volume)

    def test_untrusted_sensitive_or_proxy_image_labels_have_no_mutations(self):
        for labels in ({'unknown.label': 'value'}, {'traefik.enable': 'true'}, {'sablier.enable': 'true'}, {'password': SECRET}, {'weact.fixture.owner': 'foreign'}, {'com.docker.compose.project': ['invalid']}, {'com.docker.compose.version': 'x' * 257}, {'com.docker.compose.service': 'word\npress'}):
            api = Api(self.manifest); api.image_labels = labels
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertTrue(all(method == 'GET' for method, _, _ in api.calls))
            self.assertNotIn(SECRET, str(caught.exception))

    def test_extra_or_modified_inherited_container_and_volume_labels_reject_cleanup(self):
        for destination, change in (('container', {'com.docker.compose.service': 'foreign'}), ('container', {'unknown.label': 'value'}), ('volume', {'com.docker.compose.project': 'weact-new'})):
            api = Api(self.manifest); api.image_labels = {'com.docker.compose.project': 'weact-new', 'com.docker.compose.service': 'wordpress', 'com.docker.compose.version': ''}
            with mock.patch.object(self, 'api', api): result = self.prepare()
            (api.container['Config']['Labels'] if destination == 'container' else api.volume['Labels']).update(change)
            before = len(api.calls)
            with self.assertRaises(c.CopyError): c.cleanup_copy(result, api)
            self.assertTrue(all(method == 'GET' for method, _, _ in api.calls[before:]))

    def test_portainer_create_metadata_is_optional_and_not_ownership_proof(self):
        for control in (None, {}, {'Id': 42, 'AccessLevel': 1}):
            api = Api(self.manifest); original = api.request
            def request(method, path, body=None, *, limit, timeout):
                status, raw = original(method, path, body, limit=limit, timeout=timeout)
                if method == 'POST' and '/containers/create?' in path:
                    envelope = json.loads(raw); envelope['Portainer'] = {'ResourceControl': control}
                    return status, json.dumps(envelope).encode()
                return status, raw
            api.request = request
            with mock.patch.object(self, 'api', api): result = self.prepare()
            self.assertTrue(result.safe_summary()['copiedCodeVerified'])
            self.assertNotIn('Portainer', result._body)
            self.assertTrue(c.cleanup_copy(result, api)['ownedCopyRemoved'])

    def test_portainer_metadata_malformed_or_unknown_envelope_is_rejected_without_start(self):
        for extra in ({'Unknown': {}}, {'Portainer': None}, {'Portainer': []}, {'Portainer': {}}, {'Portainer': {'ResourceControl': True}}, {'Portainer': {'ResourceControl': 1}}, {'Portainer': {'ResourceControl': []}}, {'Portainer': {'ResourceControl': {}, 'Unknown': None}}):
            api = Api(self.manifest); original = api.request
            def request(method, path, body=None, *, limit, timeout):
                status, raw = original(method, path, body, limit=limit, timeout=timeout)
                if method == 'POST' and '/containers/create?' in path:
                    envelope = json.loads(raw); envelope.update(extra)
                    return status, json.dumps(envelope).encode()
                return status, raw
            api.request = request
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertEqual(caught.exception.cleanup, 'completed')
            self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in api.calls))
            self.assertIsNone(api.container); self.assertIsNone(api.volume)

    def test_portainer_metadata_does_not_allow_warning_or_replace_engine_id_or_labels(self):
        for kind in ('warning', 'id', 'labels'):
            api = Api(self.manifest); original = api.request
            def request(method, path, body=None, *, limit, timeout):
                status, raw = original(method, path, body, limit=limit, timeout=timeout)
                if method == 'POST' and '/containers/create?' in path:
                    envelope = json.loads(raw); envelope['Portainer'] = {'ResourceControl': {'Id': '9' * 64, 'Labels': body['Labels']}}
                    if kind == 'warning': envelope['Warnings'] = ['unknown warning']
                    if kind == 'id': envelope['Id'] = 'invalid'
                    if kind == 'labels': api.container['Config']['Labels']['weact.fixture.copy-attempt'] = 'foreign'
                    return status, json.dumps(envelope).encode()
                return status, raw
            api.request = request
            with mock.patch.object(self, 'api', api), self.assertRaises(c.CopyError) as caught: self.prepare()
            self.assertEqual(caught.exception.cleanup, 'blocked' if kind == 'labels' else 'completed')
            self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in api.calls))
            if kind == 'labels': self.assertFalse(any(method == 'DELETE' for method, _, _ in api.calls))

    def context_fixture(self):
        repo, commit, manifest, _ = fixtures.QualifiedContexts.make_context(self)
        context = c.e.qualified_git_context(repo, commit)
        api = Api(manifest)
        stack = json.loads(api.read.responses['/api/stacks/38'])
        stack['GitConfig']['ConfigHash'] = commit; stack['CurrentDeploymentInfo']['ConfigHash'] = commit
        api.read.responses['/api/stacks/38'] = json.dumps(stack).encode()
        return repo, context, api

    def test_issued_nondefault_git_context_pins_candidate_labels_receipt_and_readback(self):
        repo, context, original = self.context_fixture()
        for candidate in (False, True):
            api = Api(context.manifest); api.read.responses['/api/stacks/38'] = original.read.responses['/api/stacks/38']; api.missing_source_image = candidate
            result = c.prepare_copy(RUN, api, repo, now=NOW, monotonic=self.clock.monotonic, sleep=self.clock.sleep, qualified_context=context)
            self.assertEqual(result.safe_summary()['qualifiedCommit'], context.commit)
            self.assertEqual(result._labels['weact.fixture.commit'], context.commit)
            self.assertEqual(result._labels['weact.fixture.source-hash'], context.commit)
            self.assertEqual(api.volume['Labels']['weact.fixture.commit'], context.commit)
            self.assertTrue(result.safe_summary()['copiedCodeVerified'])
            self.assertTrue(c.cleanup_copy(result, api)['ownedCopyRemoved'])
        self.git.assert_not_called()

    def test_context_configured_actual_mismatch_has_no_post(self):
        for field in ('GitConfig', 'CurrentDeploymentInfo'):
            repo, context, api = self.context_fixture()
            row = json.loads(api.read.responses['/api/stacks/38']); row[field]['ConfigHash'] = c.e.QUALIFIED_COMMIT
            api.read.responses['/api/stacks/38'] = json.dumps(row).encode()
            with self.assertRaises(c.CopyError): c.prepare_copy(RUN, api, repo, now=NOW, qualified_context=context)
            self.assertTrue(all(method == 'GET' for method, _, _ in api.calls))

    def test_json_duck_subclass_crossmodule_or_forged_context_never_creates(self):
        repo, context, _ = self.context_fixture()
        class Duck:
            commit = context.commit
            manifest = context.manifest
        class Derived(c.e.QualifiedGitContext): pass
        forged = object.__new__(c.e.QualifiedGitContext)
        object.__setattr__(forged, '_commit', context.commit); object.__setattr__(forged, '_items', tuple(context.manifest.items())); object.__setattr__(forged, '_seal', object())
        other_module = fixtures.e.qualified_git_context(repo, context.commit)
        for value in (True, {'commit': context.commit, 'manifest': context.manifest, 'verified': True}, Duck(), object.__new__(Derived), other_module, forged):
            api = Api(context.manifest)
            with self.assertRaises(c.CopyError): c.prepare_copy(RUN, api, repo, now=NOW, qualified_context=value)
            self.assertTrue(all(method == 'GET' for method, _, _ in api.calls))
        self.git.assert_not_called()

    def test_context_hash_drift_during_candidate_review_never_starts(self):
        repo, context, api = self.context_fixture(); api.missing_source_image = True
        original = api.request
        def request(method, path, body=None, *, limit, timeout):
            response = original(method, path, body, limit=limit, timeout=timeout)
            if method == 'GET' and path == c.archive_path('9' * 64, c.OFFICIAL_ENTRYPOINT):
                row = json.loads(api.read.responses['/api/stacks/38']); row['CurrentDeploymentInfo']['ConfigHash'] = c.e.QUALIFIED_COMMIT
                api.read.responses['/api/stacks/38'] = json.dumps(row).encode()
            return response
        api.request = request
        with self.assertRaises(c.CopyError) as caught: c.prepare_copy(RUN, api, repo, now=NOW, qualified_context=context)
        self.assertEqual(caught.exception.cleanup, 'completed')
        self.assertFalse(any(method == 'POST' and path.endswith('/start') for method, path, _ in api.calls))

    def test_context_copy_manifest_is_immutable_and_final_hash_drift_cleans_own_copy(self):
        repo, context, api = self.context_fixture()
        detached = context.manifest; detached[next(iter(detached))] = b'not a qualified blob'
        self.assertNotEqual(detached, context.manifest)
        original = api.request
        def request(method, path, body=None, *, limit, timeout):
            response = original(method, path, body, limit=limit, timeout=timeout)
            if method == 'POST' and path.endswith('/start'):
                row = json.loads(api.read.responses['/api/stacks/38']); row['GitConfig']['ConfigHash'] = c.e.QUALIFIED_COMMIT
                api.read.responses['/api/stacks/38'] = json.dumps(row).encode()
            return response
        api.request = request
        with self.assertRaises(c.CopyError) as caught: c.prepare_copy(RUN, api, repo, now=NOW, qualified_context=context)
        self.assertEqual(caught.exception.cleanup, 'completed')
        self.assertIsNone(api.container); self.assertIsNone(api.volume)


if __name__ == '__main__': unittest.main()
