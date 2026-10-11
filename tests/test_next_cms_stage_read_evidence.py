"""Disposable byte fixtures only; no network, containers, SQL or object writes."""
import copy
import importlib.util
import io
import json
import pathlib
import subprocess
import tempfile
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
    def test_original_services_with_dedicated_pilot_flags_are_not_closed(self):
        for kind, prefix in [('wordpress', 'WEACT_NEXT_CMS_'), ('next-cms', 'WEACT_CMS_')]:
            for flag in ['1', '', 'true', '2', '01', ' 0']:
                with self.subTest(kind=kind, flag=flag):
                    get, manifest = fixture()
                    path = e.inspect_path(kind)
                    row = json.loads(get.responses[path])
                    row['Config']['Env'].append(prefix + 'DRAFT_PILOT_ALLOW=' + flag)
                    get.responses[path] = json.dumps(row).encode()
                    with self.assertRaises(e.EvidenceError) as caught:
                        e.collect_read_evidence(get, manifest)
                    self.assertEqual(str(caught.exception), 'closedGateMismatch')
                    self.assertNotIn(SECRET, str(caught.exception))
                    self.assertFalse(any('/archive?' in p for p in get.paths))

    def test_original_services_disabled_pilot_run_tuple_is_conservatively_refused(self):
        for kind, prefix in [('wordpress', 'WEACT_NEXT_CMS_'), ('next-cms', 'WEACT_CMS_')]:
            for allow in [None, '0']:
                for run in ['', 'a1421946-9047-4c01-b648-994433365967', SECRET]:
                    with self.subTest(kind=kind, allow=allow, run=run):
                        get, _ = fixture(); path = e.inspect_path(kind)
                        row = json.loads(get.responses[path])
                        row['Config']['Env'].append(prefix + 'DRAFT_PILOT_RUN=' + run)
                        if allow is not None:
                            row['Config']['Env'].append(prefix + 'DRAFT_PILOT_ALLOW=' + allow)
                        get.responses[path] = json.dumps(row).encode()
                        with self.assertRaises(e.EvidenceError) as caught:
                            e.read_snapshot(get)
                        self.assertEqual(str(caught.exception), 'closedGateMismatch')
                        self.assertNotIn(SECRET, str(caught.exception))

    def test_explicit_zero_dedicated_flags_without_runs_stay_closed(self):
        get, manifest = fixture()
        for kind, prefix in [('wordpress', 'WEACT_NEXT_CMS_'), ('next-cms', 'WEACT_CMS_')]:
            path = e.inspect_path(kind); row = json.loads(get.responses[path])
            row['Config']['Env'].append(prefix + 'DRAFT_PILOT_ALLOW=0')
            get.responses[path] = json.dumps(row).encode()
        result = e.collect_read_evidence(get, manifest)
        self.assertTrue(result['observed']['closedProcessEnvironment'])
        self.assertFalse(result['executionAllowed']); self.assertFalse(result['acceptanceCompleted'])

    def test_late_original_pilot_activation_cannot_emit_closed_observation(self):
        for kind, prefix in [('wordpress', 'WEACT_NEXT_CMS_'), ('next-cms', 'WEACT_CMS_')]:
            with self.subTest(kind=kind):
                get, manifest = fixture(); path = e.inspect_path(kind)
                def change(p, n, raw):
                    if p == path and n == 2:
                        row = json.loads(raw)
                        row['Config']['Env'].append(prefix + 'DRAFT_PILOT_ALLOW=1')
                        return json.dumps(row).encode()
                    return raw
                get.change = change
                with self.assertRaises(e.EvidenceError) as caught:
                    e.collect_read_evidence(get, manifest)
                self.assertEqual(str(caught.exception), 'sourceChanged')
                # Direct snapshot preserves the specific gate refusal; collector
                # intentionally maps all failures of its final frame to drift.
                direct, _ = fixture(); direct.change = change
                e.read_snapshot(direct)
                with self.assertRaises(e.EvidenceError) as direct_error:
                    e.read_snapshot(direct)
                self.assertEqual(str(direct_error.exception), 'closedGateMismatch')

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


class QualifiedContexts(unittest.TestCase):
    def make_context(self):
        temp=tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup); repo=pathlib.Path(temp.name)
        def git(*args, body=None):
            return subprocess.run(['git','-C',str(repo),*args],input=body,capture_output=True,check=True,timeout=10).stdout
        git('init','-q'); _, manifest=fixture()
        for path, value in manifest.items():
            file=repo/path; file.parent.mkdir(parents=True,exist_ok=True); file.write_bytes(value)
        git('add','.'); tree=git('write-tree').decode().strip()
        commit=git('-c','user.name=Synthetic','-c','user.email=synthetic@example.invalid','commit-tree',tree,body=b'synthetic qualified source\n').decode().strip()
        return repo,commit,manifest,git

    def fresh_get(self,manifest,commit):
        get=FakeGet(manifest)
        row=json.loads(get.responses['/api/stacks/38']);row['GitConfig']['ConfigHash']=commit;row['CurrentDeploymentInfo']['ConfigHash']=commit
        get.responses['/api/stacks/38']=json.dumps(row).encode()
        return get

    def test_issued_context_new_commit_alignment_and_safe_summary(self):
        repo,commit,manifest,_=self.make_context()
        context=e.qualified_git_context(repo,commit)
        self.assertEqual(context.commit,commit);self.assertEqual(context.manifest,manifest)
        get=self.fresh_get(manifest,commit)
        result=e.collect_read_evidence(get,context)
        self.assertEqual(result['qualifiedCommit'],commit)
        self.assertTrue(result['observed']['qualifiedCodeMatches']);self.assertFalse(result['executionAllowed'])
        self.assertFalse(result['acceptanceCompleted']);self.assertNotIn(SECRET,json.dumps(result))
        self.assertEqual(len(get.paths),18)

    def test_configured_actual_and_late_commit_drift_rejected(self):
        repo,commit,manifest,_=self.make_context();context=e.qualified_git_context(repo,commit)
        for field in ('GitConfig','CurrentDeploymentInfo'):
            get=self.fresh_get(manifest,commit);row=json.loads(get.responses['/api/stacks/38']);row[field]['ConfigHash']=e.QUALIFIED_COMMIT;get.responses['/api/stacks/38']=json.dumps(row).encode()
            with self.subTest(field=field),self.assertRaises(e.EvidenceError):e.collect_read_evidence(get,context)
        get=self.fresh_get(manifest,commit)
        get.change=lambda path,count,raw:raw.replace(commit.encode(),e.QUALIFIED_COMMIT.encode()) if path=='/api/stacks/38' and count==2 else raw
        with self.assertRaises(e.EvidenceError) as caught:e.collect_read_evidence(get,context)
        self.assertEqual(str(caught.exception),'sourceChanged')

    def test_no_head_tags_noncommit_nonexistent_uppercase_or_json_context(self):
        repo,commit,manifest,git=self.make_context()
        blob=git('hash-object','-w','--stdin',body=b'not a commit').decode().strip()
        tag=git('hash-object','-t','tag','-w','--stdin',body=('object '+commit+'\ntype commit\ntag qualified\ntagger Synthetic <s@example.invalid> 1 +0000\n\nmodel\n').encode()).decode().strip()
        for bad in ('HEAD','refs/tags/qualified','0'*40,'f'*40,commit.upper(),blob,tag,True,None,commit+'\n'):
            with self.subTest(bad=str(bad)),self.assertRaises(e.EvidenceError):e.qualified_git_context(repo,bad)
        get=self.fresh_get(manifest,commit)
        for bad in ({'commit':commit,'manifest':manifest,'verified':True}, {'qualifiedCommit':commit,'qualifiedCodeMatches':True}):
            with self.assertRaises(e.EvidenceError):e.collect_read_evidence(get,bad)
        self.assertEqual(get.paths,[])

    def test_context_seal_copy_and_tree_not_worktree_head_or_replace_refs(self):
        repo,commit,manifest,git=self.make_context();context=e.qualified_git_context(repo,commit)
        copy=context.manifest;copy[next(iter(copy))]=b'changed';self.assertEqual(context.manifest,manifest)
        with self.assertRaises((AttributeError,TypeError)):context.commit='f'*40
        with self.assertRaises((e.EvidenceError,TypeError)):e.QualifiedGitContext(commit,manifest)
        for path in manifest:(repo/path).write_bytes(b'untracked current worktree does not qualify')
        self.assertEqual(e.qualified_git_context(repo,commit).manifest,manifest)
        git('add','.');new_tree=git('write-tree').decode().strip();other=git('-c','user.name=Synthetic','-c','user.email=s@example.invalid','commit-tree',new_tree,body=b'other\n').decode().strip()
        git('update-ref','HEAD',other);git('replace',commit,other)
        self.assertEqual(e.qualified_git_context(repo,commit).manifest,manifest)
        self.assertEqual(e.qualified_git_manifest(repo,commit),manifest)

    def test_snapshot_requires_real_issued_context_and_defaults_remain_360(self):
        get,manifest=fixture();self.assertEqual(set(e.read_snapshot(get)),set(e.KINDS))
        get,manifest=fixture()
        with self.assertRaises(e.EvidenceError):e.read_snapshot(get,context={'commit':e.QUALIFIED_COMMIT,'verified':True})
        self.assertEqual(get.paths,[])


    def test_cli_explicit_sha_is_context_bound_and_invalid_refs_never_get(self):
        repo,commit,manifest,_=self.make_context();context=e.qualified_git_context(repo,commit);get=self.fresh_get(manifest,commit)
        with mock.patch.object(e.sys,'argv',['read-evidence','--qualified-commit='+commit]), mock.patch.object(e,'qualified_git_context',return_value=context) as factory, mock.patch.object(e,'ReadOnlyPortainer',return_value=get), mock.patch('sys.stdout',new_callable=io.StringIO) as out:
            self.assertEqual(e.main(),0);result=json.loads(out.getvalue());self.assertEqual(result['qualifiedCommit'],commit);factory.assert_called_once_with(ROOT,commit)
            self.assertNotIn(SECRET,out.getvalue());self.assertFalse(result['executionAllowed'])
        for argument in ('--qualified-commit=HEAD','--qualified-commit='+commit.upper(),'--qualified-commit=refs/tags/x','--evidence=verified.json','--qualified-commit='):
            with self.subTest(argument=argument), mock.patch.object(e.sys,'argv',['read-evidence',argument]), mock.patch.object(e,'ReadOnlyPortainer') as client, mock.patch('sys.stdout',new_callable=io.StringIO) as out:
                self.assertEqual(e.main(),1);client.assert_not_called();self.assertFalse(json.loads(out.getvalue())['executionAllowed'])

    def test_git_bounded_raw_read_no_replacements_lazy_fetch_or_env_redirect(self):
        repo,commit,manifest,git=self.make_context();blob=git('hash-object','-w','--stdin',body=b'x'*30).decode().strip()
        with self.assertRaises(e.EvidenceError) as caught:e._git_read(repo,['cat-file','blob',blob],10,'invalidManifest')
        self.assertEqual(str(caught.exception),'invalidManifest')
        original=e.subprocess.Popen
        with mock.patch.dict(e.os.environ,{'GIT_DIR':'/not-the-trusted-repository','GIT_WORK_TREE':'/not-the-worktree','GIT_CONFIG_COUNT':'1','GIT_CONFIG_KEY_0':'remote.origin.url','GIT_CONFIG_VALUE_0':SECRET}), mock.patch.object(e.subprocess,'Popen',wraps=original) as spawn:
            self.assertEqual(e.qualified_git_context(repo,commit).manifest,manifest)
            for call in spawn.call_args_list:
                argv=call.args[0];env=call.kwargs['env'];self.assertIn('--no-lazy-fetch',argv);self.assertIn('--no-replace-objects',argv)
                self.assertNotIn('GIT_DIR',env);self.assertNotIn('GIT_WORK_TREE',env);self.assertNotIn('GIT_CONFIG_COUNT',env)
                self.assertEqual(call.kwargs['stdin'],subprocess.DEVNULL);self.assertEqual(call.kwargs['stderr'],subprocess.DEVNULL)
        with self.assertRaises(e.EvidenceError):e.qualified_git_context(repo,'f'*40)

    def test_context_subclasses_and_deleted_identity_are_not_admitted(self):
        repo,commit,manifest,_=self.make_context();context=e.qualified_git_context(repo,commit)
        with self.assertRaises(AttributeError):del context._commit
        get=self.fresh_get(manifest,commit)
        class Duck:
            commit='f'*40
            manifest={}
            verified=True
        with self.assertRaises(e.EvidenceError):e.read_snapshot(get,context=Duck())
        class Derived(e.QualifiedGitContext):pass
        with self.assertRaises(e.EvidenceError):e.read_snapshot(get,context=object.__new__(Derived))
        with self.assertRaises(e.EvidenceError):e.read_snapshot(get,context=object.__new__(e.QualifiedGitContext))
        self.assertEqual(get.paths,[])


    def test_expired_git_phase_refuses_before_process_or_get(self):
        with mock.patch.object(e.time,'monotonic',return_value=31), mock.patch.object(e.subprocess,'Popen') as spawn:
            with self.assertRaises(e.EvidenceError):e._git_read(ROOT,['cat-file','-t',e.QUALIFIED_COMMIT],64,'invalidCommit',deadline=30)
            spawn.assert_not_called()


if __name__ == '__main__': unittest.main()
