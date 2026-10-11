"""Disposable byte fixtures only; no network, containers, SQL or object writes."""
import copy
import importlib.util
import io
import json
import pathlib
import tarfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
PATH = ROOT / 'scripts/fixtures/next-cms-stage-read-evidence.py'
SPEC = importlib.util.spec_from_file_location('stage_read_evidence', PATH)
e = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(e)
SECRET = 'synthetic-private-value-never-emit'


def archive(files, extra=None):
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode='w', format=tarfile.USTAR_FORMAT) as tar:
        for name, value in files.items():
            row = tarfile.TarInfo(name); row.size = len(value)
            tar.addfile(row, io.BytesIO(value))
        if extra:
            tar.addfile(extra, io.BytesIO(b'x' * extra.size) if extra.size else None)
    return out.getvalue()


def template():
    salts = ''.join("define('%s', getenv_docker('WORDPRESS_%s', 'put your unique phrase here'));\n" % (k, k) for k in e.SALT_KEYS)
    return ("<?php\nfunction getenv_docker($env, $default) {}\n" + salts +
            "$table_prefix = getenv_docker('WORDPRESS_TABLE_PREFIX', 'wp_');\n" +
            "define('DB_NAME', getenv_docker('WORDPRESS_DB_NAME', 'wordpress'));\n" +
            "define('DB_USER', getenv_docker('WORDPRESS_DB_USER', 'example'));\n" +
            "define('DB_PASSWORD', getenv_docker('WORDPRESS_DB_PASSWORD', 'example'));\n" +
            "define('DB_HOST', getenv_docker('WORDPRESS_DB_HOST', 'mysql'));\n" +
            "eval(getenv_docker('WORDPRESS_CONFIG_EXTRA', ''));\n").encode()


def environment(kind):
    if kind == 'wordpress':
        return ['WEACT_NEXT_CMS_WRITE_SCOPE=disabled', 'WEACT_WORKER_ENABLED=0',
                'WEACT_SEARCH_HTTP_SERVE_ALLOW=0', 'WEACT_DATA_SCOPE=weact-new',
                'WORDPRESS_TABLE_PREFIX=weactnew_', 'WORDPRESS_DB_PASSWORD=' + SECRET,
                'WORDPRESS_CONFIG_EXTRA=private-' + SECRET]
    if kind == 'next-cms':
        return ['WEACT_CMS_WRITE_ENABLED=0', 'WEACT_CMS_WRITE_SCOPE=disabled']
    return []


def fixture():
    manifest = {prefix + '/file.php': b'<?php /* qualified synthetic code */' for prefix in e.CODE_PREFIXES}
    manifest.update({p: ('qualified:' + p).encode() for p in e.SINGLE_FILES})
    getter = FakeGet(manifest)
    return getter, manifest


class FakeGet:
    def __init__(self, manifest):
        self.paths = []; self.counts = {}; self.responses = {}; self.change = None
        stack = {'Id': 38, 'EndpointId': 3, 'Name': 'weact-new', 'Status': 1,
                 'GitConfig': {'ConfigHash': e.QUALIFIED_COMMIT},
                 'CurrentDeploymentInfo': {'ConfigHash': e.QUALIFIED_COMMIT}}
        self.responses['/api/stacks/38'] = json.dumps(stack).encode()
        for n, kind in enumerate(e.KINDS, 1):
            row = {'Id': str(n) * 64, 'Name': '/weact-new-' + kind + '-1',
                   'Image': 'sha256:' + str(n) * 64, 'State': {'Running': True, 'Health': {'Status': 'healthy'}},
                   'Config': {'Env': environment(kind), 'Labels': {'com.docker.compose.project': 'weact-new', 'com.docker.compose.service': kind},
                              'Entrypoint': e.ENTRIES[kind], 'Cmd': e.COMMANDS[kind]},
                   'HostConfig': {'Privileged': False, 'PortBindings': {}, 'PublishAllPorts': False},
                   'Mounts': [] if kind == 'next-cms' else [{'Type': 'volume', 'Name': 'weact-new_wp_data', 'Destination': '/var/www/html', 'RW': kind == 'wordpress'}],
                   'NetworkSettings': {'Networks': {k: {'NetworkID': 'a' * 64} for k in e.NETWORKS[kind]}}}
            self.responses[e.inspect_path(kind)] = json.dumps(row).encode()
        for kind, remote, source in e.ARCHIVES:
            if source in e.CODE_PREFIXES:
                files = {remote.split('/')[-1] + '/' + p[len(source) + 1:]: v for p, v in manifest.items() if p.startswith(source + '/')}
            else:
                value = manifest[source]
                if source == 'docker/nginx/default.conf':
                    value = value.replace(b'fastcgi_pass wordpress:9000', b'fastcgi_pass weact-new-php:9000')
                files = {remote.split('/')[-1]: value}
            self.responses[e.archive_path(str(e.KINDS.index(kind) + 1) * 64, remote)] = archive(files)
        self.responses[e.archive_path('1' * 64, e.CONFIG_PATH)] = archive({'wp-config.php': template().replace(b'put your unique phrase here', SECRET.encode())})
        self.responses[e.archive_path('1' * 64, e.TEMPLATE_PATH)] = archive({'wp-config-docker.php': template()})

    def __call__(self, path, limit):
        self.paths.append(path); self.counts[path] = self.counts.get(path, 0) + 1
        value = self.responses[path]
        if self.change:
            value = self.change(path, self.counts[path], value)
        if len(value) > limit:
            raise e.EvidenceError('readLimit')
        return value


class ReadEvidence(unittest.TestCase):
    def test_real_collector_compares_baked_live_and_fixture_bytes_but_never_accepts(self):
        get, manifest = fixture(); result = e.collect_read_evidence(get, manifest)
        self.assertTrue(result['observed']['qualifiedCodeMatches'])
        self.assertTrue(result['observed']['sourceStable'])
        self.assertTrue(result['observed']['configMatchesObservedTemplateExceptSalts'])
        self.assertTrue(result['observed']['configEnvironmentReferences'])
        self.assertFalse(result['executionAllowed']); self.assertFalse(result['acceptanceCompleted'])
        self.assertFalse(result['publishedFixtureAllowed']); self.assertFalse(result['observed']['compiledNextCommitProven'])
        self.assertIn('cloneStartupReadOnly', result['remainingEvidence'])
        self.assertNotIn(SECRET, json.dumps(result)); self.assertNotIn('wp-config', json.dumps(result))
        self.assertTrue(all(p.startswith('/api/') for p in get.paths))

    def test_mismatch_is_observation_not_attestation_and_untracked_file_blocks_code(self):
        for payload in (archive({'weact-core/file.php': b'wrong'}), archive({'weact-core/file.php': b'<?php /* qualified synthetic code */', 'weact-core/extra.php': b'extra'})):
            get, manifest = fixture(); get.responses[e.archive_path('1' * 64, '/opt/weact/plugins/weact-core')] = payload
            value = e.collect_read_evidence(get, manifest)
            self.assertFalse(value['observed']['qualifiedCodeMatches'])
            self.assertIn('immutableCodeVerification', value['remainingEvidence'])

    def test_fresh_container_stack_environment_and_mount_fences(self):
        changes = [('Id', 'f' * 64), ('Image', 'sha256:' + 'f' * 64), ('Env', environment('wordpress') + ['EXTRA=' + SECRET]), ('Mounts', [])]
        for key, value in changes:
            get, manifest = fixture()
            def change(path, count, raw):
                if path == e.inspect_path('wordpress') and count == 2:
                    row = json.loads(raw)
                    (row['Config'] if key == 'Env' else row)[key] = value
                    return json.dumps(row).encode()
                return raw
            get.change = change
            with self.subTest(key=key), self.assertRaises(e.EvidenceError) as caught:
                e.collect_read_evidence(get, manifest)
            self.assertEqual(str(caught.exception), 'sourceChanged')
        get, manifest = fixture()
        get.change = lambda path, count, raw: raw.replace(e.QUALIFIED_COMMIT.encode(), b'f' * 40) if path == '/api/stacks/38' and count == 2 else raw
        with self.assertRaises(e.EvidenceError): e.collect_read_evidence(get, manifest)

    def test_no_caller_true_can_replace_git_bytes(self):
        get, manifest = fixture()
        for bad in ({'qualifiedCodeMatches': True}, {}, {'../secret': b'x'}, {next(iter(manifest)): True}):
            with self.subTest(bad=type(bad)), self.assertRaises(e.EvidenceError):
                e.collect_read_evidence(get, bad)

    def test_read_archive_rejects_unsafe_types_and_paths_without_extracting(self):
        for name, kind in [('../secret', tarfile.REGTYPE), ('/secret', tarfile.REGTYPE), ('root/../secret', tarfile.REGTYPE), ('root/link', tarfile.SYMTYPE), ('root/link', tarfile.LNKTYPE), ('root/fifo', tarfile.FIFOTYPE), ('root/device', tarfile.CHRTYPE)]:
            row = tarfile.TarInfo(name); row.type = kind; row.linkname = '/private/' + SECRET
            with self.subTest(name=name, kind=kind), self.assertRaises(e.EvidenceError):
                e.read_archive(archive({}, row), 'root')

    def test_archive_duplicate_size_compression_and_prefix_rejected(self):
        duplicate = io.BytesIO()
        with tarfile.open(fileobj=duplicate, mode='w') as tar:
            for _ in range(2):
                row = tarfile.TarInfo('root/file'); row.size = 1; tar.addfile(row, io.BytesIO(b'x'))
        for raw in (duplicate.getvalue(), b'\x1f\x8b' + b'0' * 1000, archive({'other/file': b'x'}), b'x' * (e.ARCHIVE_LIMIT + 1)):
            with self.assertRaises(e.EvidenceError): e.read_archive(raw, 'root')
        row = tarfile.TarInfo('root/bomb'); row.size = e.FILE_LIMIT + 1
        with self.assertRaises(e.EvidenceError): e.read_archive(archive({}, row), 'root')

    def test_config_secrets_never_return_and_changed_config_is_unproven(self):
        for mutate in (lambda b: b + b'/*' + SECRET.encode() + b'*/', lambda b: b.replace(b'getenv_docker', b'unsafe_loader'), lambda b: b.replace(b"'synthetic-private-value-never-emit'", b"'bad'); evil();//'")):
            get, manifest = fixture()
            raw = template().replace(b'put your unique phrase here', SECRET.encode())
            get.responses[e.archive_path('1' * 64, e.CONFIG_PATH)] = archive({'wp-config.php': mutate(raw)})
            result = e.collect_read_evidence(get, manifest)
            self.assertFalse(result['observed']['configMatchesObservedTemplateExceptSalts'])
            self.assertIn('wpConfigDynamic', result['remainingEvidence'])
            self.assertNotIn(SECRET, json.dumps(result))

    def test_observed_official_template_assignment_and_whitespace_flow(self):
        raw = template().replace(b"eval(getenv_docker('WORDPRESS_CONFIG_EXTRA', ''));", b"if ($configExtra = getenv_docker('WORDPRESS_CONFIG_EXTRA', '')) {\n\teval($configExtra);\n}")
        raw = raw.replace(b"getenv_docker('WORDPRESS_DB_NAME'", b"getenv_docker( 'WORDPRESS_DB_NAME'")
        self.assertEqual(e.config_observations(raw.replace(b'put your unique phrase here', SECRET.encode()), raw), (True, True))
        # Mere mention of a variable/key does not prove an eval call.
        absent = raw.replace(b'eval($configExtra);', b'/* no evaluation */')
        self.assertEqual(e.config_observations(absent, absent), (True, False))

    def test_archive_concatenation_hidden_payload_is_rejected(self):
        for raw in (archive({'root/file': b'x'}) + archive({'root/link': b'second archive'}), archive({'root/file': b'x'}) + SECRET.encode()):
            with self.assertRaises(e.EvidenceError): e.read_archive(raw, 'root')

    def test_get_method_size_identity_redirect_and_close_boundaries(self):
        class Response:
            status = 200
            def __init__(self, data=b'{}', length='2', encoding='identity'):
                self.headers = {'Content-Length': length, 'Content-Encoding': encoding}; self.data = io.BytesIO(data); self.closed = 0
            def read(self, size): return self.data.read(size)
            def close(self): self.closed += 1
        client = e.ReadOnlyPortainer('https://example.org', SECRET)
        for response in (Response(), Response(length='3'), Response(length='1'), Response(length='02'), Response(encoding='gzip'), Response(b'x' * 11, length='11')):
            with self.subTest(length=response.headers['Content-Length']):
                opener = mock.Mock(); opener.open.return_value = response; client._opener = opener
                if response.headers == {'Content-Length': '2', 'Content-Encoding': 'identity'}:
                    self.assertEqual(client('/api/stacks/38', 10), b'{}')
                else:
                    with self.assertRaises(e.EvidenceError): client('/api/stacks/38', 10)
                request = opener.open.call_args.args[0]
                self.assertEqual(request.get_method(), 'GET'); self.assertEqual(request.headers['Accept-encoding'], 'identity')
                self.assertEqual(response.closed, 1)
        with self.assertRaises(e.EvidenceError): e.NoRedirect().redirect_request(None, None, 302, None, None, 'https://other.org/' + SECRET)

    def test_get_errors_are_fixed_and_deadline_blocks_before_io(self):
        client = e.ReadOnlyPortainer('https://example.org', SECRET); client._opener = mock.Mock()
        client._opener.open.side_effect = RuntimeError(SECRET)
        with self.assertRaises(e.EvidenceError) as caught: client('/api/stacks/38', 10)
        self.assertEqual(str(caught.exception), 'readFailed')
        client._opener.reset_mock(); client._deadline = 0
        with self.assertRaises(e.EvidenceError) as caught: client('/api/stacks/38', 10)
        self.assertEqual(str(caught.exception), 'readTimeout'); client._opener.open.assert_not_called()

    def test_untrusted_shapes_and_private_exception_causes_are_not_disclosed(self):
        for mutate in (lambda r: r.update(Config=[]), lambda r: r.update(NetworkSettings=None), lambda r: r['Config'].update(Env=['EXTRA=\ud800'])):
            get, manifest = fixture(); key = e.inspect_path('wordpress'); row = json.loads(get.responses[key]); mutate(row); get.responses[key] = json.dumps(row).encode()
            with self.assertRaises(e.EvidenceError) as caught: e.collect_read_evidence(get, manifest)
            self.assertNotIn(SECRET, str(caught.exception))
        for exception in (RuntimeError(SECRET), e.EvidenceError(SECRET)):
            get, manifest = fixture(); failing = mock.Mock(side_effect=exception)
            with self.assertRaises(e.EvidenceError) as caught: e.collect_read_evidence(failing, manifest)
            self.assertNotIn(SECRET, str(caught.exception))

    def test_archive_sparse_pax_and_file_count_bounds(self):
        for options in ({'pax_headers': {'path': 'root/file'}}, {'type': tarfile.GNUTYPE_SPARSE}):
            row = tarfile.TarInfo('root/file')
            for key, value in options.items(): setattr(row, key, value)
            out = io.BytesIO()
            with tarfile.open(fileobj=out, mode='w', format=tarfile.PAX_FORMAT) as tar: tar.addfile(row)
            with self.assertRaises(e.EvidenceError): e.read_archive(out.getvalue(), 'root')
        too_many = {'root/file-' + str(i): b'x' for i in range(e.FILE_COUNT_LIMIT + 1)}
        with self.assertRaises(e.EvidenceError): e.read_archive(archive(too_many), 'root')

    def test_live_write_worker_missing_env_and_nonhealthy_fail_closed(self):
        for mutate in (lambda r: r['Config']['Env'].append('WEACT_WORKER_ENABLED=1'), lambda r: r['Config'].update(Env=[]), lambda r: r['State'].update(Running=False), lambda r: r['State']['Health'].update(Status='unhealthy'), lambda r: r['HostConfig'].update(Privileged=True)):
            get, manifest = fixture(); key = e.inspect_path('wordpress'); row = json.loads(get.responses[key]); mutate(row); get.responses[key] = json.dumps(row).encode()
            with self.assertRaises(e.EvidenceError): e.collect_read_evidence(get, manifest)

    def test_json_duplicate_keys_and_malformed_utf8_do_not_emit_raw_failures(self):
        for raw in (b'{"Id":38,"Id":38}', b'\xff', b'{"Id":3.8e1}', b'not-json-' + SECRET.encode()):
            get, manifest = fixture(); get.responses['/api/stacks/38'] = raw
            with self.assertRaises(e.EvidenceError) as caught: e.collect_read_evidence(get, manifest)
            self.assertNotIn(SECRET, str(caught.exception))

    def test_fixed_get_client_rejects_foreign_paths_and_never_mutates(self):
        client = e.ReadOnlyPortainer('https://example.org', SECRET)
        for path in ('https://evil.test/', '/api/stacks/39', '/api/endpoints/3/docker/containers/x/exec', '/api/endpoints/3/docker/containers/wordpress/logs', '/api/endpoints/3/docker/containers/' + '1' * 64 + '/archive?path=%2Fetc%2Fpasswd'):
            with self.assertRaises(e.EvidenceError): client(path, 100)
        self.assertNotIn(SECRET, repr(client))

    def test_manifest_uses_only_qualified_commit_and_not_head_or_current_worktree(self):
        for bad in ('HEAD', 'a' * 40, e.QUALIFIED_COMMIT.upper()):
            with self.assertRaises(e.EvidenceError): e.qualified_git_manifest(ROOT, bad)
        manifest = e.qualified_git_manifest(ROOT)
        self.assertGreater(len(manifest), 100)
        self.assertEqual(set(e.SINGLE_FILES) - set(manifest), set())
        self.assertNotIn('scripts/fixtures/next-cms-stage-read-evidence.py', manifest)


if __name__ == '__main__': unittest.main()
