"""DI-only owned COPY primitive. No default Docker client or CLI execution.

Root owns any actual Stage execution. Inspect/config/Env bytes stay in RAM.
No application process, DB call, object operation or acceptance promotion exists.
"""
import copy
import importlib.util
import json
import pathlib
import re
import time
import urllib.parse
import uuid


def _module(name, filename):
    path = pathlib.Path(__file__).resolve().with_name(filename)
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value)
    return value


e = _module('cms_copy_read_evidence', 'next-cms-stage-read-evidence.py')
plan = _module('cms_copy_blocked_plan', 'next-cms-stage-http-plan.py')
PREFIX = '/api/endpoints/3/docker'
COPY_COMMAND = 'cp -a /source/. /target/; for name in weact-core relevanssi; do test -d "/opt/weact/plugins/$name"; rm -rf "/target/wp-content/plugins/$name"; cp -a "/opt/weact/plugins/$name" "/target/wp-content/plugins/$name"; done; test -d /opt/weact/themes/weact; rm -rf /target/wp-content/themes/weact; cp -a /opt/weact/themes/weact /target/wp-content/themes/weact'
COPY_TIMEOUT = 120
OPERATION_TIMEOUT = 300
READBACK_PATHS = ('/target/wp-content/plugins/weact-core', '/target/wp-content/themes/weact',
                  '/target/wp-content/plugins/relevanssi', '/target/wp-config.php')
CANDIDATE_GIT_ARCHIVES = tuple((remote, source) for kind, remote, source in e.ARCHIVES
                               if kind == 'wordpress' and not remote.startswith('/var/www/html/'))
OFFICIAL_ENTRYPOINT = '/usr/local/bin/docker-entrypoint.sh'
CANDIDATE_PATHS = tuple(remote for remote, _ in CANDIDATE_GIT_ARCHIVES) + (
    '/opt/weact/plugins/relevanssi', e.TEMPLATE_PATH, OFFICIAL_ENTRYPOINT)
REASON = {'invalidRun', 'invalidRequest', 'nameExists', 'sourceUnavailable', 'sourceChanged',
          'codeUnverified', 'imageUnverified', 'copyFailed', 'copyTimeout', 'readbackFailed',
          'apiFailed', 'operationTimeout', 'ownershipRejected', 'cleanupFailed'}


class CopyError(Exception):
    def __init__(self, reason, cleanup='notNeeded'):
        super().__init__(reason if reason in REASON else 'invalidRequest')
        self.cleanup = cleanup if cleanup in ('notNeeded', 'completed', 'blocked') else 'blocked'


def fail(reason): raise CopyError(reason) from None


def names(run):
    try: result = plan.run_names(run)
    except Exception: fail('invalidRun')
    return {'container': result['copy'], 'volume': result['wp-data']}


def container_path(name):
    if not (re.fullmatch('[a-f0-9]{64}', name) or re.fullmatch('weact-cms-fixture-[a-f0-9-]{36}-copy', name)): fail('invalidRequest')
    return PREFIX + '/containers/' + name + '/json'


def volume_path(name):
    if not re.fullmatch('weact-cms-fixture-[a-f0-9-]{36}-wp-data', name): fail('invalidRequest')
    return PREFIX + '/volumes/' + name


def archive_path(identifier, remote):
    if not re.fullmatch('[a-f0-9]{64}', identifier): fail('invalidRequest')
    if remote not in READBACK_PATHS + CANDIDATE_PATHS: fail('invalidRequest')
    return PREFIX + '/containers/' + identifier + '/archive?path=' + urllib.parse.quote(remote, safe='')


def archive_remote(path):
    return urllib.parse.unquote(path.split('?path=', 1)[1], errors='strict')


def _json(raw):
    try: return e.decode_json(raw)
    except Exception: fail('apiFailed')


class Requests:
    def __init__(self, api, monotonic=time.monotonic, duration=OPERATION_TIMEOUT):
        self.api = api; self.monotonic = monotonic; self.deadline = monotonic() + duration; self.size = 0

    def __call__(self, method, path, body=None, *, limit=e.JSON_LIMIT, statuses=(200,)):
        remaining = self.deadline - self.monotonic()
        if remaining <= 0: fail('operationTimeout')
        try:
            response = self.api.request(method, path, copy.deepcopy(body), limit=limit, timeout=min(30, remaining))
            if self.monotonic() >= self.deadline: fail('operationTimeout')
            if type(response) is not tuple or len(response) != 2: fail('apiFailed')
            status, raw = response
            if type(status) is not int or type(raw) is not bytes or len(raw) > limit: fail('apiFailed')
            self.size += len(raw)
            if self.size > 3 * e.TOTAL_LIMIT or status not in statuses: fail('apiFailed')
            return status, raw
        except CopyError: raise
        except Exception: fail('apiFailed')

    def get(self, path, limit): return self('GET', path, limit=limit)[1]


class OwnedCopy:
    """Issued in-process handle, not a JSON permission/proof or a cleanup selector."""
    def __init__(self, run, labels, image, env, body, source_ids, candidate=False, image_labels=None, qualified_commit=None):
        self._run = run; self._labels = copy.deepcopy(labels); self._image = image; self._env = list(env); self._body = copy.deepcopy(body)
        self._id = None; self._volume_created = False; self._container_created = False; self._complete = False
        self._volume_attempted = False; self._container_attempted = False
        self._source_ids = frozenset(source_ids)
        self._candidate = candidate; self._prestart_verified = False
        self._container_labels = {**(image_labels or {}), **self._labels}
        self._qualified_commit = e.QUALIFIED_COMMIT if qualified_commit is None else qualified_commit

    def __repr__(self): return '<OwnedCopy COPY-only; private proof omitted>'

    def safe_summary(self):
        return {'status': 'copyVerified' if self._complete else 'blocked', 'run': self._run,
                'qualifiedCommit': self._qualified_commit, 'sourceStackId': 38, 'endpointId': 3,
                'copiedCodeVerified': self._complete, 'copiedConfigMatchesSource': self._complete,
                'sourceStable': self._complete, 'nativeStartupReadOnly': False, 'acceptanceCompleted': False,
                'candidateImageUsed': self._candidate, 'candidateImageManifestVerified': self._prestart_verified,
                'publishedFixtureAllowed': False, 'applicationProcessesStarted': 0, 'publicPorts': 0,
                'originalVolumeWritable': False, 'databaseOrObjectOperations': 0}


def _labels(run, now, qualified_commit=e.QUALIFIED_COMMIT):
    if type(now) is not int or now < 0: fail('invalidRequest')
    return {'weact.fixture.owner': plan.OWNER, 'weact.fixture.run': run,
            'weact.fixture.source-stack': '38', 'weact.fixture.endpoint': '3',
            'weact.fixture.commit': qualified_commit, 'weact.fixture.source-hash': qualified_commit,
            'weact.fixture.expires-at': str(now + 1800), 'weact.fixture.copy-attempt': str(uuid.uuid4()),
            'traefik.enable': 'false', 'sablier.enable': 'false'}


def _body(run, labels, image):
    owned = names(run)
    return {'Image': image, 'Entrypoint': ['/bin/sh'], 'Cmd': ['-eu', '-c', COPY_COMMAND], 'Env': [],
            'Labels': dict(labels), 'User': '0:0', 'WorkingDir': '/',
            'HostConfig': {'NetworkMode': 'none', 'Mounts': [
                {'Type': 'volume', 'Source': 'weact-new_wp_data', 'Target': '/source', 'ReadOnly': True, 'VolumeOptions': {'NoCopy': True}},
                {'Type': 'volume', 'Source': owned['volume'], 'Target': '/target', 'ReadOnly': False, 'VolumeOptions': {'NoCopy': True}}],
                'PortBindings': {}, 'PublishAllPorts': False, 'Privileged': False, 'ReadonlyRootfs': True,
                'CapDrop': ['ALL'], 'CapAdd': ['CHOWN', 'DAC_OVERRIDE', 'FOWNER'],
                'SecurityOpt': ['no-new-privileges:true'], 'RestartPolicy': {'Name': 'no'},
                'Tmpfs': {'/tmp': 'rw,nosuid,nodev,size=64m,mode=1777',
                          '/var/www/html': 'ro,nosuid,nodev,size=1m,mode=0555'}},
            'Healthcheck': {'Test': ['NONE']}}


def _exists(request, path):
    status, _ = request('GET', path, statuses=(200, 404))
    return status == 200


def _created_container(raw):
    row = _json(raw)
    if (type(row) is not dict or set(row) not in ({'Id', 'Warnings'}, {'Id', 'Warnings', 'Portainer'}) or
        not re.fullmatch('[a-f0-9]{64}', str(row.get('Id', ''))) or row['Warnings'] not in (None, [])): fail('apiFailed')
    if 'Portainer' in row:
        metadata = row['Portainer']
        if (type(metadata) is not dict or set(metadata) != {'ResourceControl'} or
            (metadata['ResourceControl'] is not None and type(metadata['ResourceControl']) is not dict)): fail('apiFailed')
    # Portainer metadata is ignored. Engine ID identifies only the candidate;
    # actual ownership still requires issued labels and the full inspect profile.
    return row['Id']


def _validated_image(row, identifier=None):
    if (type(row) is not dict or not re.fullmatch('sha256:[a-f0-9]{64}', str(row.get('Id', ''))) or
        (identifier is not None and row['Id'] != identifier) or type(row.get('Config')) is not dict): fail('imageUnverified')
    try: env = e.private_env(row['Config'])
    except Exception: fail('imageUnverified')
    if row['Config'].get('Entrypoint') != e.ENTRIES['wordpress']: fail('imageUnverified')
    if row['Config'].get('Volumes') != {'/var/www/html': {}}: fail('imageUnverified')
    # Image defaults are inherited even when create Env=[]. No live DB/S3/worker
    # values may be inherited by the network-none shell operation.
    for key in env:
        if key.startswith(('WORDPRESS_DB_', 'WEACT_', 'AWS_', 'MINIO_', 'PORTAINER_')) or key == 'WORDPRESS_CONFIG_EXTRA' or any(word in key for word in ('PASSWORD', 'SECRET', 'TOKEN')):
            fail('imageUnverified')
    labels = row['Config'].get('Labels')
    if labels is None: labels = {}
    allowed = {'com.docker.compose.project', 'com.docker.compose.service', 'com.docker.compose.version'}
    if (type(labels) is not dict or set(labels) - allowed or any(
        type(value) is not str or len(value.encode('utf-8')) > 256 or
        re.search('[\\x00-\\x1f\\x7f-\\x9f]', value) for value in labels.values())): fail('imageUnverified')
    return row['Config']['Env'], dict(labels)


def _image(request, identifier):
    status, raw = request('GET', PREFIX + '/images/' + identifier + '/json', statuses=(200, 404))
    if status == 200:
        env, labels = _validated_image(_json(raw), identifier)
        return identifier, env, False, labels
    # Only a missing operating image ID permits the one fixed tag candidate.
    # The tag is never passed to container create and cannot prove code identity.
    tag = _json(request.get(PREFIX + '/images/weact-new-wordpress/json', e.JSON_LIMIT))
    _validated_image(tag)
    candidate = tag['Id']
    pinned = _json(request.get(PREFIX + '/images/' + candidate + '/json', e.JSON_LIMIT))
    env, labels = _validated_image(pinned, candidate)
    if pinned['Config'] != tag['Config']: fail('imageUnverified')
    return candidate, env, True, labels


def _volume(request, handle):
    row = _json(request.get(volume_path(names(handle._run)['volume']), e.JSON_LIMIT))
    if (type(row) is not dict or row.get('Name') != names(handle._run)['volume'] or row.get('Driver') != 'local' or row.get('Scope') != 'local' or
        row.get('Labels') != handle._labels or row.get('Options') not in (None, {})): fail('ownershipRejected')
    return row


def _caps(value, expected):
    if type(value) is not list or any(type(v) is not str for v in value): return False
    normalized = [v[4:] if v.startswith('CAP_') else v for v in value]
    return len(set(normalized)) == len(normalized) and set(normalized) == set(expected)


def _copy_environment(config, handle):
    try:
        observed = e.private_env(config)
        inherited = e.private_env({'Env': handle._env})
    except Exception: return False
    hostname = handle._id[:12]
    if config.get('Hostname', hostname) != hostname: return False
    if 'HOSTNAME' in observed and 'HOSTNAME' not in inherited:
        if observed.pop('HOSTNAME') != hostname: return False
    return observed == inherited


def _container(request, handle):
    # Name AND ID must still identify the exact container issued by create.
    if handle._id in handle._source_ids: fail('ownershipRejected')
    row = _json(request.get(container_path(names(handle._run)['container']), e.JSON_LIMIT))
    if type(row) is not dict or row.get('Id') != handle._id or row.get('Name') != '/' + names(handle._run)['container'] or row.get('Image') != handle._image: fail('ownershipRejected')
    config = row.get('Config', {}); host = row.get('HostConfig', {})
    if (config.get('Labels') != handle._container_labels or not _copy_environment(config, handle) or
        config.get('Entrypoint') != ['/bin/sh'] or config.get('Cmd') != ['-eu', '-c', COPY_COMMAND] or
        config.get('User') not in ('0', '0:0') or config.get('Image') != handle._image): fail('ownershipRejected')
    for key, value in handle._body['HostConfig'].items():
        if key in ('Mounts', 'RestartPolicy', 'PortBindings', 'CapAdd', 'CapDrop', 'SecurityOpt'): continue
        if host.get(key) != value: fail('ownershipRejected')
    if (not _caps(host.get('CapAdd'), ('CHOWN', 'DAC_OVERRIDE', 'FOWNER')) or
        not _caps(host.get('CapDrop'), ('ALL',)) or
        host.get('SecurityOpt') not in (['no-new-privileges'], ['no-new-privileges:true'], ['no-new-privileges=true'])): fail('ownershipRejected')
    if host.get('PortBindings') not in (None, {}): fail('ownershipRejected')
    restart = host.get('RestartPolicy')
    if type(restart) is not dict or restart.get('Name') != 'no' or restart.get('MaximumRetryCount', 0) != 0 or set(restart) - {'Name', 'MaximumRetryCount'}: fail('ownershipRejected')
    host_mounts = host.get('Mounts')
    if type(host_mounts) is not list or len(host_mounts) != 2: fail('ownershipRejected')
    for current, approved in zip(host_mounts, handle._body['HostConfig']['Mounts']):
        if (type(current) is not dict or set(current) - {'Type', 'Source', 'Target', 'ReadOnly', 'VolumeOptions'} or
            any(current.get(key) != approved[key] for key in ('Type', 'Source', 'Target')) or
            current.get('VolumeOptions') != {'NoCopy': True} or
            type(current.get('ReadOnly', False)) is not bool or current.get('ReadOnly', False) != approved['ReadOnly']): fail('ownershipRejected')
    if host.get('Binds') not in (None, []) or host.get('VolumesFrom') not in (None, []) or host.get('Devices') not in (None, []) or host.get('DeviceRequests') not in (None, []): fail('ownershipRejected')
    if (host.get('PidMode', '') != '' or host.get('UTSMode', '') != '' or host.get('UsernsMode', '') != '' or
        host.get('IpcMode', '') not in ('', 'private') or host.get('Links') not in (None, []) or
        host.get('ExtraHosts') not in (None, [])): fail('ownershipRejected')
    expected = [{'Type': 'volume', 'Name': m['Source'], 'Destination': m['Target'], 'RW': not m['ReadOnly']} for m in handle._body['HostConfig']['Mounts']]
    mounts = row.get('Mounts')
    if type(mounts) is not list or not 2 <= len(mounts) <= 4: fail('ownershipRejected')
    approved_volumes = {v['Destination']: v for v in expected}; seen = set()
    for current in mounts:
        if type(current) is not dict or type(current.get('RW')) is not bool: fail('ownershipRejected')
        destination = current.get('Destination')
        if type(destination) is not str or destination in seen: fail('ownershipRejected')
        seen.add(destination)
        if current.get('Type') == 'volume':
            approved = approved_volumes.get(destination)
            if approved is None or any(current.get(k) != v for k, v in approved.items()): fail('ownershipRejected')
        elif current.get('Type') == 'tmpfs' and destination in ('/tmp', '/var/www/html'):
            if current['RW'] != (destination == '/tmp') or current.get('Name') not in (None, '') or current.get('Source') not in (None, ''): fail('ownershipRejected')
        else: fail('ownershipRejected')
    if not set(approved_volumes) <= seen: fail('ownershipRejected')
    if set(row.get('NetworkSettings', {}).get('Networks', {})) not in (set(), {'none'}): fail('ownershipRejected')
    state = row.get('State')
    if type(state) is not dict or type(state.get('Running')) is not bool or type(state.get('ExitCode')) is not int: fail('ownershipRejected')
    return row


def _read_archive(request, identifier, path):
    root = path.rsplit('/', 1)[-1]
    value = request.get(archive_path(identifier, path), e.ARCHIVE_LIMIT)
    try: return e.read_archive(value, root)
    except Exception: fail('readbackFailed')


def _config(request, identifier):
    raw = request.get(e.archive_path(identifier, e.CONFIG_PATH), e.CONFIG_LIMIT + 16384)
    try: files = e.read_archive(raw, 'wp-config.php')
    except Exception: fail('sourceUnavailable')
    if set(files) != {'wp-config.php'} or len(files['wp-config.php']) > e.CONFIG_LIMIT: fail('sourceUnavailable')
    return files['wp-config.php']


def _one_file(request, identifier, path):
    files = _read_archive(request, identifier, path)
    root = path.rsplit('/', 1)[-1]
    if set(files) != {root} or len(files[root]) > e.CONFIG_LIMIT: fail('imageUnverified')
    return files[root]


def _candidate_manifest(request, handle, manifest, vendor, template, official):
    state = _container(request, handle)['State']
    if state.get('Status') != 'created' or state['Running']: fail('ownershipRejected')
    for remote, source in CANDIDATE_GIT_ARCHIVES:
        root = remote.rsplit('/', 1)[-1]
        expected = ({root + '/' + path[len(source) + 1:]: value for path, value in manifest.items() if path.startswith(source + '/')}
                    if source in e.CODE_PREFIXES else {root: manifest[source]})
        if _read_archive(request, handle._id, remote) != expected: fail('imageUnverified')
    if (_read_archive(request, handle._id, '/opt/weact/plugins/relevanssi') != vendor or
        _one_file(request, handle._id, e.TEMPLATE_PATH) != template or
        _one_file(request, handle._id, OFFICIAL_ENTRYPOINT) != official): fail('imageUnverified')
    handle._prestart_verified = True


def _cleanup(handle, request):
    # Validate BOTH resources before ANY deletion, including original RO mount.
    if handle._container_created: _container(request, handle)
    if handle._volume_created: _volume(request, handle)
    if handle._container_created:
        request('DELETE', PREFIX + '/containers/' + handle._id + '?force=true&v=false', statuses=(204,))
        handle._container_created = False
    if handle._volume_created:
        # Inspect again after container removal; no deleting a replaced volume.
        _volume(request, handle)
        request('DELETE', volume_path(names(handle._run)['volume']), statuses=(204,))
        handle._volume_created = False
    handle._complete = False


def _discover_created(handle, request):
    """Ambiguous POST is never retried. Inspect unique attempt labels instead.

    Docker volume create can return an existing name. A fresh random attempt
    label distinguishes this operation; foreign/conflicting labels block cleanup.
    """
    owned = names(handle._run)
    if handle._volume_attempted and not handle._volume_created:
        status, _ = request('GET', volume_path(owned['volume']), statuses=(200, 404))
        if status == 200:
            _volume(request, handle); handle._volume_created = True
    if handle._container_attempted and not handle._container_created:
        status, raw = request('GET', container_path(owned['container']), statuses=(200, 404))
        if status == 200:
            row = _json(raw)
            if type(row) is not dict or not re.fullmatch('[a-f0-9]{64}', str(row.get('Id', ''))): fail('ownershipRejected')
            handle._id = row['Id']
            _container(request, handle); handle._container_created = True


def cleanup_copy(issued_copy, trustedDockerApi):
    if type(issued_copy) is not OwnedCopy: fail('ownershipRejected')
    request = Requests(trustedDockerApi, duration=60)
    try: _cleanup(issued_copy, request)
    except Exception: fail('ownershipRejected')
    return {'ownedCopyRemoved': True, 'acceptanceCompleted': False, 'originalVolumeRemoved': False}


def prepare_copy(run, trustedDockerApi, repository, *, now=None, monotonic=time.monotonic, sleep=time.sleep, qualified_context=None):
    """Explicit injected API only. Does not run on module import/script launch.

    The trusted adapter must enforce each timeout, bound/close responses, use
    endpoint 3 only, and return (status:int, body:bytes). No automatic retry.
    """
    owned = names(run)
    # Accept only the context class issued by this module's evidence dependency.
    # Its public collector also checks the issuing seal before any resource POST.
    if qualified_context is not None and type(qualified_context) is not e.QualifiedGitContext: fail('invalidRequest')
    try:
        qualified_commit = e.QUALIFIED_COMMIT if qualified_context is None else qualified_context.commit
        if type(qualified_commit) is not str or not re.fullmatch('[a-f0-9]{40}', qualified_commit): fail('invalidRequest')
        manifest = None if qualified_context is None else e.checked_manifest(qualified_context.manifest)
    except Exception: fail('invalidRequest')
    labels = _labels(run, int(time.time()) if now is None else now, qualified_commit)
    request = Requests(trustedDockerApi, monotonic)
    handle = None
    try:
        if _exists(request, container_path(owned['container'])) or _exists(request, volume_path(owned['volume'])): fail('nameExists')
        if qualified_context is None: manifest = e.qualified_git_manifest(repository)
        evidence = manifest if qualified_context is None else qualified_context
        observation = e.collect_read_evidence(request.get, evidence)
        if not observation['observed']['qualifiedCodeMatches'] or not observation['observed']['configEnvironmentReferences']: fail('codeUnverified')
        before = e.read_snapshot(request.get, context=qualified_context)
        identifier = before['wordpress']['Id']
        image, env, candidate, image_labels = _image(request, before['wordpress']['Image'])
        original_config = _config(request, identifier)
        vendor = _read_archive(request, identifier, '/opt/weact/plugins/relevanssi')
        template = _one_file(request, identifier, e.TEMPLATE_PATH) if candidate else None
        official = _one_file(request, identifier, OFFICIAL_ENTRYPOINT) if candidate else None
        if candidate and e.config_observations(original_config, template) != (True, True): fail('codeUnverified')
        if before != e.read_snapshot(request.get, context=qualified_context): fail('sourceChanged')
        body = _body(run, labels, image); handle = OwnedCopy(run, labels, image, env, body, (row['Id'] for row in before.values()), candidate, image_labels, qualified_commit)
        handle._volume_attempted = True
        _, raw = request('POST', PREFIX + '/volumes/create', {'Name': owned['volume'], 'Driver': 'local', 'Labels': labels}, statuses=(200, 201))
        row = _json(raw)
        if type(row) is not dict or row.get('Name') != owned['volume']: fail('apiFailed')
        handle._volume_created = True
        _volume(request, handle)
        handle._container_attempted = True
        _, raw = request('POST', PREFIX + '/containers/create?name=' + owned['container'], body, statuses=(201,))
        handle._id = _created_container(raw); handle._container_created = True
        state = _container(request, handle)['State']
        if state.get('Status') != 'created' or state['Running']: fail('ownershipRejected')
        if candidate:
            _candidate_manifest(request, handle, manifest, vendor, template, official)
            if (template != _one_file(request, identifier, e.TEMPLATE_PATH) or
                official != _one_file(request, identifier, OFFICIAL_ENTRYPOINT) or
                vendor != _read_archive(request, identifier, '/opt/weact/plugins/relevanssi')): fail('sourceChanged')
            # Candidate review can span multiple archive reads. Reuse actual
            # live/baked code evidence before permitting the first shell start.
            fresh = e.collect_read_evidence(request.get, evidence)
            if not fresh['observed']['qualifiedCodeMatches'] or not fresh['observed']['configEnvironmentReferences']: fail('sourceChanged')
        if original_config != _config(request, identifier): fail('sourceChanged')
        if before != e.read_snapshot(request.get, context=qualified_context): fail('sourceChanged')
        request('POST', PREFIX + '/containers/' + handle._id + '/start', statuses=(204,))
        wait_until = monotonic() + COPY_TIMEOUT
        polls = 0
        while True:
            polls += 1
            state = _container(request, handle)['State']
            if not state['Running']:
                if state.get('Status') != 'exited' or state['ExitCode'] != 0: fail('copyFailed')
                break
            if monotonic() >= wait_until or polls > COPY_TIMEOUT + 1: fail('copyTimeout')
            sleep(min(1, wait_until - monotonic()))
        for target, source in ((READBACK_PATHS[0], e.CODE_PREFIXES[0]), (READBACK_PATHS[1], e.CODE_PREFIXES[1])):
            root = target.rsplit('/', 1)[-1]
            expected = {root + '/' + path[len(source) + 1:]: value for path, value in manifest.items() if path.startswith(source + '/')}
            if _read_archive(request, handle._id, target) != expected: fail('readbackFailed')
        if _read_archive(request, handle._id, READBACK_PATHS[2]) != vendor: fail('readbackFailed')
        copied_config = _read_archive(request, handle._id, READBACK_PATHS[3])
        if copied_config != {'wp-config.php': original_config}: fail('readbackFailed')
        if original_config != _config(request, identifier): fail('sourceChanged')
        # Re-read actual code evidence, not a caller-provided verified boolean.
        final = e.collect_read_evidence(request.get, evidence)
        if not final['observed']['qualifiedCodeMatches'] or not final['observed']['configEnvironmentReferences'] or before != e.read_snapshot(request.get, context=qualified_context): fail('sourceChanged')
        if _read_archive(request, identifier, '/opt/weact/plugins/relevanssi') != vendor: fail('sourceChanged')
        _container(request, handle); _volume(request, handle)
        handle._complete = True
        return handle
    except Exception as error:
        reason = str(error) if isinstance(error, CopyError) else ('sourceChanged' if isinstance(error, e.EvidenceError) and str(error) == 'sourceChanged' else 'sourceUnavailable')
        cleanup = 'notNeeded'
        if handle is not None and (handle._container_attempted or handle._volume_attempted):
            try:
                rescue = Requests(trustedDockerApi, monotonic, duration=60)
                _discover_created(handle, rescue)
                _cleanup(handle, rescue); cleanup = 'completed'
            except Exception: cleanup = 'blocked'
        raise CopyError(reason, cleanup) from None


# Deliberately no default API, credentials loading, CLI or automatic invocation.
