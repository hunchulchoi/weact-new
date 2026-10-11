#!/usr/bin/env python3
"""Root-only temporary CP77 HTTP stack. No DB/storage service or live gate changes.

Secrets stay in process memory and Docker CLI stdin, never command arguments,
receipts or exceptions. Stop requires completed fixture cleanup acknowledgement.
"""
import argparse
import json
import os
import pathlib
import re
import socket
import subprocess
import sys
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[2]
IMAGES = {
    'wordpress': 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
    'nginx': 'nginx@sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236',
    'next': 'weact-next-cms-cp76',
}
OWNER = 'weact.next-cms.cp77.http-stack'


class StackError(Exception):
    """Fixed safe diagnostic only; Docker output is intentionally suppressed."""


def authorize(env):
    if env.get('WEACT_STAGE_TEST_ALLOW') != '1' or env.get('WEACT_NEXT_CMS_HTTP_STACK_ALLOW') != '1':
        raise StackError('Temporary HTTP stack requires both root opt-ins')


def run_names(run):
    try:
        value = uuid.UUID(run)
        if value.version != 4 or str(value) != run: raise ValueError()
    except (ValueError, TypeError, AttributeError):
        raise StackError('Temporary HTTP stack run UUID invalid') from None
    return {key: 'weact-cp77-http-' + run + '-' + key for key in ('wordpress', 'nginx', 'next', 'network')}


def labels(run):
    run_names(run)
    return {'weact.fixture.owner': OWNER, 'weact.fixture.run': run}


def environment(config):
    result = {}
    for pair in config.get('Env', []):
        if not isinstance(pair, str) or '=' not in pair: raise StackError('Source environment shape invalid')
        key, value = pair.split('=', 1)
        if key in result or not re.fullmatch(r'[A-Z][A-Z0-9_]*', key):
            raise StackError('Source environment shape invalid')
        # Docker --env-file has one value per line; reviewed PHP defines can be compacted.
        if key == 'WORDPRESS_CONFIG_EXTRA' and ('\n' in value or '\r' in value):
            lines = [line.strip() for line in value.splitlines() if line.strip()]
            if len(lines) != 3 or not all(re.fullmatch(r"define\('(?:WP_ENVIRONMENT_TYPE|WP_HOME|WP_SITEURL)', '(?:staging|http://localhost:18080)'\);", line) for line in lines):
                raise StackError('Source WordPress configuration shape invalid')
            value = ''.join(lines)
        if any(char in value for char in ('\n', '\r', '\0')):
            raise StackError('Source environment shape invalid')
        result[key] = value
    return result


def clone_spec(kind, source, root=ROOT):
    if kind not in ('wordpress', 'nginx') or not isinstance(source, dict):
        raise StackError('Source container shape invalid')
    config = source.get('Config', {})
    if source.get('Name') != '/weact-stage-' + kind + '-1' or not source.get('State', {}).get('Running') or config.get('Image') != IMAGES[kind]:
        raise StackError('Source container identity invalid')
    env = environment(config)
    if kind == 'wordpress':
        required = {'WEACT_NEXT_CMS_WRITE_SCOPE': 'disabled', 'WEACT_WORKER_ENABLED': '0', 'WEACT_DATA_SCOPE': 'weact-new', 'WP_ENVIRONMENT_TYPE': 'staging', 'WORDPRESS_TABLE_PREFIX': 'weactnew_'}
        if any(env.get(key) != value for key, value in required.items()):
            raise StackError('Live source gates or data scope invalid')
        if env.get('WORDPRESS_DB_HOST', '').split(':')[0] != 'stage.devfor.link' or not re.fullmatch(r'https?://stage\.devfor\.link(?::[0-9]+)?/?', env.get('WEACT_S3_ENDPOINT', '')):
            raise StackError('Source must use existing remote stage database and storage')
        if any(not env.get(key) for key in ('WORDPRESS_DB_NAME', 'WORDPRESS_DB_USER', 'WORDPRESS_DB_PASSWORD', 'WEACT_S3_ACCESS_KEY', 'WEACT_S3_SECRET_KEY', 'WEACT_S3_BUCKET')):
            raise StackError('Source remote environment incomplete')
        if config.get('Cmd') != ['php-fpm'] or config.get('Entrypoint') != ['docker-entrypoint.sh'] or config.get('User', '') != '':
            raise StackError('Source WordPress process invalid')
        env.update(WEACT_NEXT_CMS_BRIDGE_ENABLED='1', WEACT_NEXT_CMS_WRITE_SCOPE='fixture', WEACT_WORKER_ENABLED='0')
    elif config.get('Cmd') != ['nginx', '-g', 'daemon off;'] or config.get('Entrypoint') != ['/docker-entrypoint.sh']:
        raise StackError('Source nginx process invalid')
    expected = {
        '/var/www/html': ('volume', 'weact-stage_wp_data'),
        '/var/www/html/wp-content/plugins/weact-core': ('bind', str(root / 'wp-content/plugins/weact-core')),
        '/var/www/html/wp-content/themes/weact': ('bind', str(root / 'wp-content/themes/weact')),
    }
    if kind == 'wordpress':
        expected.update({'/workspace': ('bind', str(root)), '/usr/local/etc/php/conf.d/weact-uploads.ini': ('bind', str(root / 'docker/php/uploads.ini'))})
    else: expected['/etc/nginx/conf.d/default.conf'] = ('bind', str(root / 'docker/nginx/default.conf'))
    mounts = []
    seen = set()
    for item in source.get('Mounts', []):
        dest = item.get('Destination')
        if dest in seen or dest not in expected: raise StackError('Source mount allowlist invalid')
        seen.add(dest)
        mount_type, allowed = expected[dest]
        source_value = item.get('Name') if mount_type == 'volume' else item.get('Source')
        if item.get('Type') != mount_type or source_value != allowed or any(char in str(source_value) + dest for char in (',', '\n', '\r', '\0')):
            raise StackError('Source mount allowlist invalid')
        mounts.append('type=' + mount_type + ',source=' + allowed + ',target=' + dest + ',readonly')
    if seen != set(expected): raise StackError('Source mounts incomplete')
    # Existing wp-config reads env dynamically. Direct php-fpm bypasses entrypoint
    # creation/chown; all shared WP/code mounts are read-only in both clones.
    return {'image': IMAGES[kind], 'env': env, 'mounts': mounts,
            'entrypoint': 'php-fpm' if kind == 'wordpress' else '/docker-entrypoint.sh',
            'cmd': [] if kind == 'wordpress' else config['Cmd'], 'workdir': config.get('WorkingDir', '/')}


class Docker:
    def call(self, args, stdin=None, allow_missing=False):
        try:
            result = subprocess.run(['docker', *args], input=stdin, capture_output=True, text=True, timeout=90)
        except Exception:
            raise StackError('Temporary HTTP stack Docker process failed') from None
        if result.returncode:
            missing_network = (len(args) == 3 and args[:2] == ['network', 'inspect']
                               and result.stderr.strip() == 'Error response from daemon: network ' + args[2] + ' not found')
            if allow_missing and result.returncode == 1 and (re.search(r'No such (?:object|container|network|image)', result.stderr) or missing_network): return None
            raise StackError('Temporary HTTP stack Docker operation failed')
        return result.stdout.strip()

    def inspect(self, kind, name):
        args = ['network', 'inspect', name] if kind == 'network' else ['inspect', '--type', kind, name]
        output = self.call(args, allow_missing=True)
        if output is None: return None
        try:
            value = json.loads(output)
            if not isinstance(value, list) or len(value) != 1 or not isinstance(value[0], dict): raise ValueError()
            return value[0]
        except Exception:
            raise StackError('Temporary HTTP stack Docker response invalid') from None

    def create(self, kind, options, env, image, command):
        if any(not re.fullmatch(r'[A-Z][A-Z0-9_]*', key) or any(char in value for char in ('\n', '\r', '\0')) for key, value in env.items()):
            raise StackError('Temporary container environment invalid')
        return self.call(['create', *options, '--env-file', '/dev/stdin', image, *command], '\n'.join(key + '=' + value for key, value in env.items()) + '\n')


def label_options(run):
    return [part for key, value in labels(run).items() for part in ('--label', key + '=' + value)]


def start(client, run, root=ROOT, *, next_image=IMAGES['next'], write_gate='fixture'):
    if next_image not in ('weact-next-cms-cp76', 'weact-next-cms-cp80', 'weact-next-cms-cp81', 'weact-next-cms-cp82', 'weact-next-cms-cp83') or write_gate not in ('fixture', 'disabled'):
        raise StackError('Temporary HTTP stack image or gate rejected')
    names = run_names(run)
    for kind, name in names.items():
        if client.inspect('network' if kind == 'network' else 'container', name) is not None:
            raise StackError('Temporary HTTP stack resource already exists')
    try:
        with socket.socket() as probe: probe.bind(('127.0.0.1', 18082))
    except OSError:
        raise StackError('Temporary HTTP stack loopback port unavailable') from None
    specs = {kind: clone_spec(kind, client.inspect('container', 'weact-stage-' + kind + '-1'), root) for kind in ('wordpress', 'nginx')}
    specs['wordpress']['env']['WEACT_NEXT_CMS_WRITE_SCOPE'] = write_gate
    try: config_text = (root / 'docker/nginx/default.conf').read_text()
    except OSError: raise StackError('Reviewed nginx upstream unavailable') from None
    upstreams = re.findall(r'fastcgi_pass\s+([^;]+);', config_text)
    if not upstreams or any(upstream != 'wordpress:9000' for upstream in upstreams):
        raise StackError('Reviewed nginx upstream invalid')
    if client.inspect('image', next_image) is None: raise StackError('Current reviewed Next image unavailable')
    created = []
    try:
        network_id = client.call(['network', 'create', *label_options(run), names['network']]); created.append(('network', names['network']))
        container_ids = {}
        for kind in ('wordpress', 'nginx'):
            spec = specs[kind]
            options = ['--name', names[kind], '--network', names['network'], '--network-alias', 'wordpress' if kind == 'wordpress' else 'weact-new-nginx-1', *label_options(run), '--entrypoint', spec['entrypoint'], '--workdir', spec['workdir']]
            for mount in spec['mounts']: options.extend(['--mount', mount])
            container_ids[kind] = client.create(kind, options, spec['env'], spec['image'], spec['cmd']); created.append(('container', names[kind]))
            client.call(['start', names[kind]])
        env = {'WEACT_API_BASE_URL': 'http://weact-new-nginx-1', 'WEACT_CMS_ALLOW_STAGE_HTTP': '1', 'WEACT_CMS_PUBLIC_ORIGIN': 'http://127.0.0.1:18082', 'WEACT_CMS_PROTOTYPE_ENABLED': '0', 'WEACT_CMS_WRITE_ENABLED': '1' if write_gate=='fixture' else '0', 'WEACT_CMS_WRITE_SCOPE': write_gate}
        container_ids['next'] = client.create('next', ['--name', names['next'], '--network', names['network'], '--publish', '127.0.0.1:18082:3000', *label_options(run)], env, next_image, [])
        created.append(('container', names['next'])); client.call(['start', names['next']])
        return {'run': run, 'names': names, 'containers': container_ids, 'network': network_id, 'origin': 'http://127.0.0.1:18082', 'wordpressGate': write_gate, 'nextGate': write_gate, 'liveGateChanged': False, 'sharedMountsReadOnly': True, 'databaseOrStorageCreated': False}
    except Exception:
        # Start has not handed ownership to a fixture yet. Remove only resources
        # successfully created here, after rechecking immutable ownership labels.
        for kind, name in reversed(created):
            try:
                value = client.inspect(kind, name)
                actual = value.get('Labels', {}) if kind == 'network' else value.get('Config', {}).get('Labels', {})
                if all(actual.get(key) == item for key, item in labels(run).items()):
                    client.call(['network', 'rm', name] if kind == 'network' else ['rm', '-f', name])
            except Exception: pass
        raise StackError('Temporary HTTP stack start failed; inspect owned resources before retry') from None


def stop(client, run, *, fixtures_cleaned):
    if not fixtures_cleaned: raise StackError('Finish owned DB/S3 fixture cleanup before stopping HTTP stack')
    names = run_names(run)
    present = []
    for kind in ('next', 'nginx', 'wordpress', 'network'):
        value = client.inspect('network' if kind == 'network' else 'container', names[kind])
        if value is None: continue
        actual = value.get('Labels', {}) if kind == 'network' else value.get('Config', {}).get('Labels', {})
        if any(actual.get(key) != item for key, item in labels(run).items()):
            raise StackError('Temporary HTTP stack ownership mismatch; no resources removed')
        present.append(kind)
    for kind in present:
        client.call(['network', 'rm', names[kind]] if kind == 'network' else ['rm', '-f', names[kind]])
    return {'run': run, 'removed': [names[kind] for kind in present], 'fixtureCleanupAcknowledged': True, 'liveGateChanged': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('start', 'stop'))
    parser.add_argument('--run', required=True)
    parser.add_argument('--next-image', choices=('weact-next-cms-cp76', 'weact-next-cms-cp80', 'weact-next-cms-cp81', 'weact-next-cms-cp82', 'weact-next-cms-cp83'), default=IMAGES['next'])
    parser.add_argument('--write-gate', choices=('fixture', 'disabled'), default='fixture')
    args = parser.parse_args()
    try:
        authorize(os.environ)
        result = start(Docker(), args.run, next_image=args.next_image, write_gate=args.write_gate) if args.mode == 'start' else stop(Docker(), args.run, fixtures_cleaned=os.environ.get('WEACT_NEXT_CMS_HTTP_FIXTURE_CLEANED') == '1')
        print(json.dumps(result, sort_keys=True)); return 0
    except StackError as error:
        print(str(error), file=sys.stderr); return 1
    except Exception:
        print('Temporary HTTP stack operation failed', file=sys.stderr); return 1


if __name__ == '__main__': sys.exit(main())
