#!/usr/bin/env python3
"""GET-only observations for a blocked Stage clone plan. Never deploys anything.

Secret-bearing inspect/config bytes and their hashes must never be serialized.
The CLI has no evidence-input option: Git blobs and GET responses are read here.
"""
import io
import hashlib
import json
import os
import pathlib
import re
import selectors
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.parse
import urllib.request

QUALIFIED_COMMIT = '71dbd8fe422d1e613bd7a2ab8a46db1bdeb8832d'
KINDS = ('wordpress', 'nginx', 'next-cms')
CODE_PREFIXES = ('wp-content/plugins/weact-core', 'wp-content/themes/weact', 'scripts/fixtures')
SINGLE_FILES = ('docker/wordpress/entrypoint.sh', 'docker/nginx/default.conf', 'docker/php/uploads.ini')
ARCHIVES = (
    ('wordpress', '/opt/weact/plugins/weact-core', CODE_PREFIXES[0]),
    ('wordpress', '/var/www/html/wp-content/plugins/weact-core', CODE_PREFIXES[0]),
    ('wordpress', '/opt/weact/themes/weact', CODE_PREFIXES[1]),
    ('wordpress', '/var/www/html/wp-content/themes/weact', CODE_PREFIXES[1]),
    ('wordpress', '/workspace/scripts/fixtures', CODE_PREFIXES[2]),
    ('wordpress', '/usr/local/bin/weact-entrypoint.sh', SINGLE_FILES[0]),
    ('nginx', '/etc/nginx/conf.d/default.conf', SINGLE_FILES[1]),
    ('wordpress', '/usr/local/etc/php/conf.d/weact-uploads.ini', SINGLE_FILES[2]),
)
CONFIG_PATH = '/var/www/html/wp-config.php'
TEMPLATE_PATH = '/usr/src/wordpress/wp-config-docker.php'
SALT_KEYS = ('AUTH_KEY', 'SECURE_AUTH_KEY', 'LOGGED_IN_KEY', 'NONCE_KEY', 'AUTH_SALT', 'SECURE_AUTH_SALT', 'LOGGED_IN_SALT', 'NONCE_SALT')
ENTRIES = {'wordpress': ['/usr/local/bin/weact-entrypoint.sh'], 'nginx': ['/docker-entrypoint.sh'], 'next-cms': ['docker-entrypoint.sh']}
COMMANDS = {'wordpress': ['php-fpm'], 'nginx': ['nginx', '-g', 'daemon off;'], 'next-cms': ['node', 'server.js']}
NETWORKS = {'wordpress': ('traefik_default', 'mariadb_default', 'minio_default', 'opensearch_opensearch-net'), 'nginx': ('traefik_default',), 'next-cms': ('traefik_default',)}
JSON_LIMIT = 2 * 1024 * 1024
CONFIG_LIMIT = 256 * 1024
FILE_LIMIT = 2 * 1024 * 1024
ARCHIVE_LIMIT = 32 * 1024 * 1024
TOTAL_LIMIT = 128 * 1024 * 1024
FILE_COUNT_LIMIT = 1000
REMAINING = ('compiledNextCommitVerification', 'configRuntimeEvaluation', 'cloneCronDisabled',
             'sourceCopyReadback', 'cloneStartupReadOnly', 'isolatedNetworkAllocation',
             'privateLoopbackProbe', 'ownedDraftFixtureAndCleanupApproval')


class EvidenceError(Exception):
    """Only fixed reason identifiers; never incorporates a remote exception."""
    def __init__(self, reason='invalidEvidence'):
        reasons = {'invalidEvidence', 'readLimit', 'invalidJson', 'archiveLimit', 'unsafeArchive',
                   'invalidManifest', 'invalidCommit', 'invalidEnvironment', 'deploymentMismatch',
                   'runtimeMismatch', 'closedGateMismatch', 'configLimit', 'configFormat',
                   'readFailed', 'sourceChanged', 'credentialsUnavailable', 'requestNotAllowed', 'readTimeout'}
        super().__init__(reason if type(reason) is str and reason in reasons else 'invalidEvidence')


def fail(reason='invalidEvidence'):
    raise EvidenceError(reason) from None


def inspect_path(kind):
    if kind not in KINDS: fail()
    return '/api/endpoints/3/docker/containers/weact-new-' + kind + '-1/json'


def archive_path(container_id, path):
    if not re.fullmatch('[a-f0-9]{64}', container_id): fail()
    if path not in {x[1] for x in ARCHIVES} | {CONFIG_PATH, TEMPLATE_PATH}: fail()
    return '/api/endpoints/3/docker/containers/' + container_id + '/archive?path=' + urllib.parse.quote(path, safe='')


def decode_json(raw):
    if type(raw) is not bytes or len(raw) > JSON_LIMIT: fail('readLimit')
    def pairs(values):
        result = {}
        for key, value in values:
            if key in result: fail('invalidJson')
            result[key] = value
        return result
    def integer(value):
        if not re.fullmatch(r'0|-[1-9][0-9]*|[1-9][0-9]*', value): fail('invalidJson')
        return int(value)
    def reject(_): fail('invalidJson')
    try:
        return json.loads(raw.decode('utf-8', errors='strict'), object_pairs_hook=pairs,
                          parse_int=integer, parse_float=reject, parse_constant=reject)
    except EvidenceError: raise
    except Exception: fail('invalidJson')


def read_archive(raw, root):
    """Read uncompressed, bounded regular files in RAM; never extract a path."""
    if type(raw) is not bytes or len(raw) > ARCHIVE_LIMIT: fail('archiveLimit')
    if not re.fullmatch(r'[a-zA-Z0-9_.-]+', root): fail('unsafeArchive')
    files = {}; seen = set(); total = 0
    try:
        with tarfile.open(fileobj=io.BytesIO(raw), mode='r:') as tar:
            for row in tar:
                name = row.name.rstrip('/') if row.isdir() else row.name
                parts = name.split('/')
                if (not name or any(p in ('', '.', '..') for p in parts) or parts[0] != root or
                    '\\' in name or any(ord(c) < 32 or ord(c) == 127 for c in name) or
                    name in seen or len(seen) >= FILE_COUNT_LIMIT or row.pax_headers or row.sparse or
                    row.linkname or row.type not in (tarfile.REGTYPE, tarfile.AREGTYPE, tarfile.DIRTYPE)):
                    fail('unsafeArchive')
                seen.add(name)
                if row.isdir():
                    if row.size != 0: fail('unsafeArchive')
                    continue
                if row.size < 0 or row.size > FILE_LIMIT: fail('archiveLimit')
                total += row.size
                if total > ARCHIVE_LIMIT: fail('archiveLimit')
                handle = tar.extractfile(row)
                if handle is None: fail('unsafeArchive')
                data = handle.read(row.size + 1)
                if len(data) != row.size: fail('unsafeArchive')
                files[name] = data
            # Docker TAR padding is zero. A concatenated archive/nonzero trailer
            # must not disappear behind tarfile's first end-of-archive marker.
            if raw[tar.offset:].strip(b'\0'): fail('unsafeArchive')
    except EvidenceError: raise
    except Exception: fail('unsafeArchive')
    if not files: fail('unsafeArchive')
    return files


def checked_manifest(manifest):
    if type(manifest) is not dict or not 4 <= len(manifest) <= FILE_COUNT_LIMIT: fail('invalidManifest')
    size = 0
    for path, value in manifest.items():
        if (type(path) is not str or type(value) is not bytes or len(value) > FILE_LIMIT or
            not (path in SINGLE_FILES or any(path.startswith(p + '/') for p in CODE_PREFIXES)) or
            any(p in ('', '.', '..') for p in path.split('/')) or '\\' in path): fail('invalidManifest')
        size += len(value)
    if size > ARCHIVE_LIMIT or any(p not in manifest for p in SINGLE_FILES) or any(not any(f.startswith(p + '/') for f in manifest) for p in CODE_PREFIXES): fail('invalidManifest')
    return manifest


_CONTEXT_ISSUER = object()


class QualifiedGitContext:
    """Issued in trusted process code from Git objects, never a JSON attestation.

    Python object immutability is an API boundary, not hostile-code isolation.
    """
    __slots__ = ('_commit', '_items', '_seal')

    def __init__(self, commit, manifest, *, _issuer=None):
        if _issuer is not _CONTEXT_ISSUER: fail('invalidCommit')
        object.__setattr__(self, '_commit', _canonical_commit(commit))
        object.__setattr__(self, '_items', tuple(sorted(checked_manifest(manifest).items())))
        object.__setattr__(self, '_seal', _issuer)

    def __setattr__(self, key, value): raise AttributeError('immutable qualified Git context')
    def __delattr__(self, key): raise AttributeError('immutable qualified Git context')
    def __reduce__(self): fail('invalidCommit')
    @property
    def commit(self): return self._commit
    @property
    def manifest(self): return dict(self._items)
    def __repr__(self): return '<QualifiedGitContext commit=' + self._commit + '>'


def _canonical_commit(commit):
    if type(commit) is not str or not re.fullmatch('[a-f0-9]{40}', commit): fail('invalidCommit')
    return commit


def _context_commit(context):
    if context is None: return QUALIFIED_COMMIT
    if type(context) is not QualifiedGitContext or getattr(context, '_seal', None) is not _CONTEXT_ISSUER: fail('invalidCommit')
    return _canonical_commit(context.commit)


def _git_read(repository, args, limit, reason, *, deadline=None):
    """Bound stdout before allocation; no shell, replacement refs or lazy fetch."""
    process = None
    try:
        now = time.monotonic()
        deadline = now + 10 if deadline is None else min(now + 10, deadline)
        if deadline <= now: fail(reason)
        if not isinstance(repository, (str, pathlib.Path)) or '\0' in str(repository): fail(reason)
        env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
        env.update(GIT_NO_REPLACE_OBJECTS='1', GIT_NO_LAZY_FETCH='1', GIT_TERMINAL_PROMPT='0', GIT_OPTIONAL_LOCKS='0')
        process = subprocess.Popen(['git', '--no-lazy-fetch', '--no-replace-objects', '-c', 'core.fsmonitor=false', '-C', str(repository), *args],
                                   stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env)
        chunks = []; size = 0
        with selectors.DefaultSelector() as selector:
            selector.register(process.stdout, selectors.EVENT_READ)
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0 or not selector.select(remaining): fail(reason)
                chunk = os.read(process.stdout.fileno(), min(65536, limit + 1 - size))
                if not chunk: break
                size += len(chunk)
                if size > limit: fail(reason)
                chunks.append(chunk)
        remaining = deadline - time.monotonic()
        if remaining <= 0 or process.wait(timeout=remaining) != 0: fail(reason)
        return b''.join(chunks)
    except EvidenceError: raise
    except Exception: fail(reason)
    finally:
        if process is not None:
            if process.poll() is None:
                try: process.kill()
                except Exception: pass
            try: process.wait(timeout=1)
            except Exception: pass
            if process.stdout is not None: process.stdout.close()


def qualified_git_context(repository, commit=QUALIFIED_COMMIT):
    """Root selects a qualified immutable SHA; this verifies objects, not review."""
    commit = _canonical_commit(commit)
    deadline = time.monotonic() + 30
    def git(args, limit, reason):
        return _git_read(repository, args, limit, reason, deadline=deadline)
    if git(['cat-file', '-t', commit], 64, 'invalidCommit') != b'commit\n': fail('invalidCommit')
    raw = git(['cat-file', 'commit', commit], FILE_LIMIT, 'invalidCommit')
    if hashlib.sha1(b'commit ' + str(len(raw)).encode('ascii') + b'\0' + raw).hexdigest() != commit: fail('invalidCommit')
    listing = git(['ls-tree', '-r', '-z', commit, '--', *CODE_PREFIXES, *SINGLE_FILES], JSON_LIMIT, 'invalidManifest')
    values = {}; total = 0
    try:
        for item in listing.split(b'\0'):
            if not item: continue
            header, path = item.split(b'\t', 1); mode, kind, oid = header.split(b' ')
            if mode not in (b'100644', b'100755') or kind != b'blob' or not re.fullmatch(b'[a-f0-9]{40}', oid): fail('invalidManifest')
            decoded = path.decode('utf-8', 'strict')
            if decoded in values or len(values) >= FILE_COUNT_LIMIT: fail('invalidManifest')
            value = git(['cat-file', 'blob', oid.decode('ascii')], FILE_LIMIT, 'invalidManifest')
            # Git object bytes must themselves match the named object, not replacements.
            if hashlib.sha1(b'blob ' + str(len(value)).encode('ascii') + b'\0' + value).hexdigest().encode('ascii') != oid: fail('invalidManifest')
            total += len(value)
            if total > ARCHIVE_LIMIT: fail('invalidManifest')
            values[decoded] = value
    except EvidenceError: raise
    except Exception: fail('invalidManifest')
    return QualifiedGitContext(commit, checked_manifest(values), _issuer=_CONTEXT_ISSUER)


def qualified_git_manifest(repository, commit=QUALIFIED_COMMIT):
    """Compatibility bytes API. Nondefault collection must use issued context."""
    return qualified_git_context(repository, commit).manifest


def private_env(config):
    rows = config.get('Env')
    if type(rows) is not list or len(rows) > 150: fail('invalidEnvironment')
    result = {}; total = 0
    for row in rows:
        if type(row) is not str or '=' not in row or '\0' in row: fail('invalidEnvironment')
        key, value = row.split('=', 1)
        if not re.fullmatch('[A-Z][A-Z0-9_]{0,100}', key) or key in result: fail('invalidEnvironment')
        try: total += len(row.encode('utf-8', 'strict'))
        except UnicodeError: fail('invalidEnvironment')
        if total > 65536: fail('invalidEnvironment')
        result[key] = value
    return result


def read_snapshot(get, *, context=None):
    qualified_commit = _context_commit(context)
    stack = decode_json(get('/api/stacks/38', JSON_LIMIT))
    if (type(stack) is not dict or stack.get('Id') != 38 or stack.get('EndpointId') != 3 or
        stack.get('Name') != 'weact-new' or stack.get('Status') != 1 or
        (stack.get('GitConfig') or {}).get('ConfigHash') != qualified_commit or
        (stack.get('CurrentDeploymentInfo') or {}).get('ConfigHash') != qualified_commit): fail('deploymentMismatch')
    containers = {}
    for kind in KINDS:
        row = decode_json(get(inspect_path(kind), JSON_LIMIT))
        if type(row) is not dict: fail()
        config = row.get('Config', {}); state = row.get('State', {}); host = row.get('HostConfig', {})
        labels = config.get('Labels', {})
        if (not re.fullmatch('[a-f0-9]{64}', str(row.get('Id', ''))) or
            not re.fullmatch('sha256:[a-f0-9]{64}', str(row.get('Image', ''))) or
            row.get('Name') != '/weact-new-' + kind + '-1' or state.get('Running') is not True or
            state.get('Health', {}).get('Status') != 'healthy' or
            labels.get('com.docker.compose.project') != 'weact-new' or labels.get('com.docker.compose.service') != kind or
            config.get('Entrypoint') != ENTRIES[kind] or config.get('Cmd') != COMMANDS[kind] or
            host.get('Privileged') is not False or host.get('PortBindings') not in ({}, None) or
            host.get('PublishAllPorts') is not False): fail('runtimeMismatch')
        mounts = row.get('Mounts')
        if kind == 'next-cms':
            if mounts != []: fail('runtimeMismatch')
        elif (type(mounts) is not list or len(mounts) != 1 or mounts[0].get('Type') != 'volume' or
              mounts[0].get('Name') != 'weact-new_wp_data' or mounts[0].get('Destination') != '/var/www/html' or mounts[0].get('RW') != (kind == 'wordpress')): fail('runtimeMismatch')
        networks = row.get('NetworkSettings', {}).get('Networks', {})
        if set(networks) != set(NETWORKS[kind]) or any(not re.fullmatch('[a-f0-9]{64}', str(x.get('NetworkID', ''))) for x in networks.values()): fail('runtimeMismatch')
        env = private_env(config)
        closed = {'wordpress': {'WEACT_NEXT_CMS_WRITE_SCOPE': 'disabled', 'WEACT_WORKER_ENABLED': '0',
                               'WEACT_DATA_SCOPE': 'weact-new', 'WORDPRESS_TABLE_PREFIX': 'weactnew_'},
                  'next-cms': {'WEACT_CMS_WRITE_ENABLED': '0', 'WEACT_CMS_WRITE_SCOPE': 'disabled'}, 'nginx': {}}[kind]
        if any(env.get(k) != v for k, v in closed.items()) or (kind == 'wordpress' and env.get('WEACT_SEARCH_HTTP_SERVE_ALLOW', '0') != '0'): fail('closedGateMismatch')
        # This collector observes the original services, never an allowed clone.
        # A disabled general scope does not close the independent draft pilot.
        if kind in ('wordpress', 'next-cms'):
            prefix = 'WEACT_NEXT_CMS_' if kind == 'wordpress' else 'WEACT_CMS_'
            if env.get(prefix + 'DRAFT_PILOT_ALLOW', '0') != '0' or prefix + 'DRAFT_PILOT_RUN' in env:
                fail('closedGateMismatch')
        # Keep all private Config/Env and runtime wiring, not just actor labels.
        # No hashes of secrets are returned. Volatile State timestamps are excluded.
        containers[kind] = {k: row[k] for k in ('Id', 'Image', 'Name', 'Config', 'Mounts', 'HostConfig', 'NetworkSettings')}
    return containers


def config_observations(config, template):
    if len(config) > CONFIG_LIMIT or len(template) > CONFIG_LIMIT: fail('configLimit')
    try:
        c = config.decode('utf-8', 'strict'); t = template.decode('utf-8', 'strict')
    except Exception: fail('configFormat')
    def redact(text):
        for key in SALT_KEYS:
            # PHP single quoted literal escapes only. No arbitrary code replacement.
            expression = re.compile(r"(getenv_docker\(\s*'WORDPRESS_" + key + r"'\s*,\s*)'(?:[^'\\\r\n]|\\['\\])*'(\s*\))")
            text, count = expression.subn(lambda m: m[1] + "'<redacted>'" + m[2], text)
            if count != 1: return None
        return text
    left, right = redact(c), redact(t)
    matching = left is not None and right is not None and left == right
    references = matching and all(re.search(r"getenv_docker\(\s*'" + key + r"'\s*,", c) for key in ('WORDPRESS_DB_NAME', 'WORDPRESS_DB_USER', 'WORDPRESS_DB_PASSWORD', 'WORDPRESS_DB_HOST', 'WORDPRESS_TABLE_PREFIX'))
    direct = re.search(r"eval\(\s*getenv_docker\(\s*'WORDPRESS_CONFIG_EXTRA'\s*,\s*''\s*\)\s*\)\s*;", c)
    assigned = re.search(r"if\s*\(\s*\$configExtra\s*=\s*getenv_docker\(\s*'WORDPRESS_CONFIG_EXTRA'\s*,\s*''\s*\)\s*\)\s*\{\s*eval\(\s*\$configExtra\s*\)\s*;\s*\}", c)
    references = references and bool(direct or assigned)
    # Static references do NOT prove actual config evaluation or clone startup.
    return matching, bool(references)


def _collect_read_evidence(trusted_get, qualified_manifest):
    """Trusted injection for tests; CLI always constructs both dependencies itself."""
    context = qualified_manifest if type(qualified_manifest) is QualifiedGitContext else None
    qualified_commit = _context_commit(context)
    manifest = checked_manifest(context.manifest if context is not None else qualified_manifest)
    total = 0
    def get(path, limit):
        nonlocal total
        try: raw = trusted_get(path, limit)
        except EvidenceError: raise
        except Exception: fail('readFailed')
        if type(raw) is not bytes or len(raw) > limit: fail('readLimit')
        total += len(raw)
        if total > TOTAL_LIMIT: fail('readLimit')
        return raw
    before = read_snapshot(get, context=context); code_matches = True; count = 0
    for kind, remote, source in ARCHIVES:
        root = remote.rsplit('/', 1)[-1]
        files = read_archive(get(archive_path(before[kind]['Id'], remote), ARCHIVE_LIMIT), root)
        if source in CODE_PREFIXES:
            expected = {root + '/' + p[len(source) + 1:]: value for p, value in manifest.items() if p.startswith(source + '/')}
        else:
            value = manifest[source]
            if source == 'docker/nginx/default.conf':
                value = value.replace(b'fastcgi_pass wordpress:9000', b'fastcgi_pass weact-new-php:9000')
            expected = {root: value}
        code_matches = code_matches and files == expected
        count += len(files)
    def config_file(path):
        root = path.rsplit('/', 1)[-1]
        files = read_archive(get(archive_path(before['wordpress']['Id'], path), CONFIG_LIMIT + 16384), root)
        if set(files) != {root}: fail('configFormat')
        return files[root]
    matching, references = config_observations(config_file(CONFIG_PATH), config_file(TEMPLATE_PATH))
    try: after = read_snapshot(get, context=context)
    except EvidenceError: fail('sourceChanged')
    if before != after: fail('sourceChanged')
    remaining = list(REMAINING)
    if not code_matches: remaining.insert(0, 'immutableCodeVerification')
    if not references: remaining.insert(0, 'wpConfigDynamic')
    return {'status': 'blocked', 'executed': False, 'executionAllowed': False, 'acceptanceCompleted': False,
            'publishedFixtureAllowed': False, 'sourceStackId': 38, 'endpointId': 3,
            'qualifiedCommit': qualified_commit,
            'observed': {'sourceStable': True, 'closedProcessEnvironment': True,
                         'qualifiedCodeMatches': code_matches, 'comparedCodeFiles': count,
                         'configMatchesObservedTemplateExceptSalts': matching,
                         'configEnvironmentReferences': references, 'compiledNextCommitProven': False},
            'remainingEvidence': remaining}


def collect_read_evidence(trusted_get, qualified_manifest):
    try: return _collect_read_evidence(trusted_get, qualified_manifest)
    except EvidenceError: raise
    except Exception: fail()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        fail('readFailed')


class ReadOnlyPortainer:
    """Only whitelisted GET requests. Credential bytes never included in repr/errors."""
    def __init__(self, base, token):
        parsed = urllib.parse.urlsplit(base)
        if parsed.scheme != 'https' or not parsed.netloc or parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path not in ('', '/'): fail('credentialsUnavailable')
        if type(token) is not str or not token or any(ord(c) < 32 for c in token): fail('credentialsUnavailable')
        self._base = base.rstrip('/'); self._token = token; self._deadline = time.monotonic() + 180
        self._opener = urllib.request.build_opener(NoRedirect())

    def __repr__(self): return '<ReadOnlyPortainer GET-only; credentials omitted>'

    def __call__(self, path, limit):
        fixed = {'/api/stacks/38'} | {inspect_path(k) for k in KINDS}
        matched = re.fullmatch(r'/api/endpoints/3/docker/containers/([a-f0-9]{64})/archive\?path=(.*)', path)
        if path not in fixed:
            if not matched: fail('requestNotAllowed')
            remote = urllib.parse.unquote(matched[2], errors='strict')
            if path != archive_path(matched[1], remote): fail('requestNotAllowed')
        if type(limit) is not int or not 1 <= limit <= ARCHIVE_LIMIT: fail('readLimit')
        response = None
        try:
            remaining = self._deadline - time.monotonic()
            if remaining <= 0: fail('readTimeout')
            request = urllib.request.Request(self._base + path, headers={'X-API-Key': self._token, 'Accept-Encoding': 'identity'}, method='GET')
            response = self._opener.open(request, timeout=min(30, remaining))
            if response.status != 200 or response.headers.get('Content-Encoding', 'identity') != 'identity': fail('readFailed')
            length = response.headers.get('Content-Length')
            if length is not None and (not re.fullmatch(r'0|[1-9][0-9]*', length) or int(length) > limit): fail('readLimit')
            chunks = []; size = 0
            while True:
                if time.monotonic() >= self._deadline: fail('readTimeout')
                chunk = response.read(min(65536, limit + 1 - size))
                if not chunk: break
                size += len(chunk)
                if size > limit: fail('readLimit')
                chunks.append(bytes(chunk))
            if length is not None and size != int(length): fail('readFailed')
            return b''.join(chunks)
        except EvidenceError: raise
        except Exception: fail('readFailed')
        finally:
            if response is not None:
                try: response.close()
                except Exception: pass


def main():
    try:
        commit = QUALIFIED_COMMIT
        if len(sys.argv) == 2 and sys.argv[1].startswith('--qualified-commit='):
            commit = _canonical_commit(sys.argv[1].split('=', 1)[1])
        elif len(sys.argv) != 1: fail('requestNotAllowed')
        repository = pathlib.Path(__file__).resolve().parents[2]
        manifest = qualified_git_context(repository, commit)
        client = ReadOnlyPortainer(os.environ.get('PORTAINER_URL', ''), os.environ.get('PORTAINER_ACCESS_TOKEN', ''))
        result = collect_read_evidence(client, manifest)
        print(json.dumps(result, separators=(',', ':')))
        return 0
    except EvidenceError as error:
        print(json.dumps({'status': 'blocked', 'executionAllowed': False, 'acceptanceCompleted': False, 'failure': str(error)}))
        return 1
    except Exception:
        print(json.dumps({'status': 'blocked', 'executionAllowed': False, 'acceptanceCompleted': False, 'failure': 'invalidEvidence'}))
        return 1


if __name__ == '__main__': sys.exit(main())
