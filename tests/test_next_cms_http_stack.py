"""Mocked ownership and secret containment checks; no Docker/stage mutation."""
import importlib.util
import pathlib
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('cms_http_stack', ROOT / 'scripts/fixtures/next-cms-http-stack.py')
stack = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(stack)
RUN = '175be2fe-f2d5-45af-90e6-e9c822b6b887'


def source(kind):
    wp = kind == 'wordpress'
    mounts = [dict(Type='volume', Name='weact-stage_wp_data', Source='/volumes/wp', Destination='/var/www/html', RW=wp)]
    extras = {'/workspace': ROOT, '/usr/local/etc/php/conf.d/weact-uploads.ini': ROOT / 'docker/php/uploads.ini'} if wp else {'/etc/nginx/conf.d/default.conf': ROOT / 'docker/nginx/default.conf'}
    extras.update({'/var/www/html/wp-content/plugins/weact-core': ROOT / 'wp-content/plugins/weact-core', '/var/www/html/wp-content/themes/weact': ROOT / 'wp-content/themes/weact'})
    mounts.extend(dict(Type='bind', Source=str(path), Destination=dest, RW=wp) for dest, path in extras.items())
    env = ['WORDPRESS_DB_HOST=stage.devfor.link:3306', 'WORDPRESS_DB_NAME=owned', 'WORDPRESS_DB_USER=private-user', 'WORDPRESS_DB_PASSWORD=private-password', 'WEACT_S3_ENDPOINT=https://stage.devfor.link', 'WEACT_S3_ACCESS_KEY=private-key', 'WEACT_S3_SECRET_KEY=private-secret', 'WEACT_S3_BUCKET=owned', 'WEACT_DATA_SCOPE=weact-new', 'WORDPRESS_TABLE_PREFIX=weactnew_', 'WP_ENVIRONMENT_TYPE=staging', 'WEACT_NEXT_CMS_WRITE_SCOPE=disabled', 'WEACT_WORKER_ENABLED=0', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1'] if wp else ['PATH=/usr/bin']
    return {'Name': '/weact-stage-' + kind + '-1', 'State': {'Running': True}, 'Config': {'Image': stack.IMAGES[kind], 'Env': env, 'Entrypoint': ['docker-entrypoint.sh' if wp else '/docker-entrypoint.sh'], 'Cmd': ['php-fpm'] if wp else ['nginx', '-g', 'daemon off;'], 'WorkingDir': '/var/www/html' if wp else '/', 'User': ''}, 'Mounts': mounts}


class HttpStackPolicy(unittest.TestCase):
    def test_repeated_reviewed_php_upstreams_are_allowed_but_foreign_or_empty_are_refused(self):
        config = ROOT / 'docker/nginx/default.conf'
        original = pathlib.Path.read_text
        def reviewed(text):
            return mock.patch.object(pathlib.Path, 'read_text', lambda path, *args, **kwargs: text if path == config else original(path, *args, **kwargs))
        client, _ = self.fake_client()
        with reviewed('fastcgi_pass wordpress:9000; fastcgi_pass wordpress:9000;'), mock.patch.object(stack.socket, 'socket'):
            self.assertEqual(stack.start(client, RUN, ROOT)['run'], RUN)
        for text in ('', 'fastcgi_pass foreign:9000;', 'fastcgi_pass wordpress:9000; fastcgi_pass foreign:9000;', 'fastcgi_pass $dynamic;'):
            client, _ = self.fake_client()
            with self.subTest(text=text), reviewed(text), mock.patch.object(stack.socket, 'socket'), self.assertRaises(stack.StackError):
                stack.start(client, RUN, ROOT)
            client.call.assert_not_called()
            client.create.assert_not_called()

    def test_sources_validate_and_readonly_mount_clone(self):
        for kind in ('wordpress', 'nginx'):
            clone = stack.clone_spec(kind, source(kind), ROOT)
            self.assertEqual(clone['image'], stack.IMAGES[kind])
            self.assertTrue(all('readonly' in item for item in clone['mounts']))
        clone = stack.clone_spec('wordpress', source('wordpress'), ROOT)
        self.assertEqual(clone['env']['WORDPRESS_DB_PASSWORD'], 'private-password')
        self.assertEqual(clone['env']['WEACT_NEXT_CMS_WRITE_SCOPE'], 'fixture')
        self.assertEqual(clone['entrypoint'], 'php-fpm')
        self.assertEqual(clone['cmd'], [])

    def test_bad_source_identity_image_gate_mount_and_local_db_refused(self):
        changes = [lambda c: c.update(Name='/other'), lambda c: c['State'].update(Running=False), lambda c: c['Config'].update(Image='wordpress:latest'), lambda c: c['Config']['Env'].append('WEACT_NEXT_CMS_WRITE_SCOPE=fixture'), lambda c: c['Mounts'][0].update(Name='foreign-volume'), lambda c: c['Mounts'][1].update(Source='/foreign'), lambda c: c['Config']['Env'].append('WORDPRESS_DB_HOST=localhost:3306')]
        for change in changes:
            with self.subTest(change=change):
                value = source('wordpress'); change(value)
                with self.assertRaises(stack.StackError): stack.clone_spec('wordpress', value, ROOT)

    def test_only_uuid_v4_allowed(self):
        self.assertEqual(stack.run_names(RUN)['next'], 'weact-cp77-http-' + RUN + '-next')
        for value in ('', '../x', '175be2fe-f2d5-15af-90e6-e9c822b6b887', RUN.upper()):
            with self.assertRaises(stack.StackError): stack.run_names(value)

    def test_secret_environment_uses_stdin_not_argv(self):
        client = stack.Docker()
        with mock.patch.object(stack.subprocess, 'run') as execute:
            execute.return_value = mock.Mock(returncode=0, stdout='container-id', stderr='')
            client.create('next', ['--name', 'owned'], {'SECRET': 'private-password'}, 'image', [])
            args, kwargs = execute.call_args
            self.assertNotIn('private-password', repr(args))
            self.assertIn('SECRET=private-password', kwargs['input'])
            self.assertEqual(args[0][:2], ['docker', 'create'])
            self.assertIn('/dev/stdin', args[0])

    def test_docker_errors_do_not_disclose_process_output(self):
        with mock.patch.object(stack.subprocess, 'run', return_value=mock.Mock(returncode=1, stdout='private-password', stderr='private-secret')):
            with self.assertRaises(stack.StackError) as caught: stack.Docker().call(['inspect', 'owned'])
            self.assertNotIn('private', str(caught.exception))

    def test_docker_actual_missing_network_wording_is_absent_only_for_that_name(self):
        name = stack.run_names(RUN)['network']
        missing = mock.Mock(returncode=1, stdout='[]', stderr='Error response from daemon: network ' + name + ' not found\n')
        with mock.patch.object(stack.subprocess, 'run', return_value=missing):
            self.assertIsNone(stack.Docker().inspect('network', name))
            with self.assertRaises(stack.StackError):
                stack.Docker().inspect('network', 'different-network')

    def test_cleanup_checks_all_labels_before_any_mutation(self):
        names = stack.run_names(RUN)
        client = mock.Mock()
        def inspect(kind, name):
            if kind == 'network': return {'Labels': stack.labels(RUN)}
            return {'Config': {'Labels': stack.labels(RUN) if name != names['wordpress'] else {'foreign': '1'}}}
        client.inspect.side_effect = inspect
        with self.assertRaises(stack.StackError): stack.stop(client, RUN, fixtures_cleaned=True)
        client.call.assert_not_called()

    def test_cleanup_requires_fixture_confirmation(self):
        client = mock.Mock()
        with self.assertRaises(stack.StackError): stack.stop(client, RUN, fixtures_cleaned=False)
        client.inspect.assert_not_called()

    def test_owned_cleanup_exact_names_no_volumes(self):
        names = stack.run_names(RUN)
        client = mock.Mock()
        client.inspect.side_effect = lambda kind, name: {'Labels': stack.labels(RUN)} if kind == 'network' else {'Config': {'Labels': stack.labels(RUN)}}
        result = stack.stop(client, RUN, fixtures_cleaned=True)
        self.assertEqual(result['run'], RUN)
        calls = [item.args[0] for item in client.call.call_args_list]
        self.assertEqual(calls, [['rm', '-f', names['next']], ['rm', '-f', names['nginx']], ['rm', '-f', names['wordpress']], ['network', 'rm', names['network']]])
        self.assertNotIn('-v', repr(calls))

    def test_start_refuses_existing_name_before_mutation(self):
        client = mock.Mock()
        client.inspect.side_effect = lambda kind, name: {} if name == stack.run_names(RUN)['next'] else None
        with self.assertRaises(stack.StackError): stack.start(client, RUN, ROOT)
        client.call.assert_not_called()

    def fake_client(self, fail_kind=None):
        client = mock.Mock()
        objects = {}
        names = stack.run_names(RUN)
        def inspect(kind, name):
            if name.startswith('weact-stage-'):
                return source('wordpress' if 'wordpress' in name else 'nginx')
            if kind == 'image': return {'Id': 'approved-next'}
            return objects.get(name)
        def call(args):
            if args[:2] == ['network', 'create']:
                objects[names['network']] = {'Labels': stack.labels(RUN)}
                return 'network-id'
            if args[0] == 'rm': objects.pop(args[-1], None)
            if args[:2] == ['network', 'rm']: objects.pop(args[-1], None)
            return ''
        def create(kind, options, env, image, command):
            if kind == fail_kind: raise stack.StackError('Docker create failed')
            objects[names[kind]] = {'Config': {'Labels': stack.labels(RUN)}}
            return kind + '-id'
        client.inspect.side_effect = inspect
        client.call.side_effect = call
        client.create.side_effect = create
        return client, objects

    def test_start_only_temporary_fixture_gates_next_port_and_readonly_clones(self):
        client, objects = self.fake_client()
        with mock.patch.object(stack.socket, 'socket'):
            result = stack.start(client, RUN, ROOT)
        self.assertEqual(result['origin'], 'http://127.0.0.1:18082')
        self.assertFalse(result['liveGateChanged'])
        self.assertFalse(result['databaseOrStorageCreated'])
        self.assertEqual(len(objects), 4)
        creates = client.create.call_args_list
        self.assertEqual([call.args[0] for call in creates], ['wordpress', 'nginx', 'next'])
        self.assertEqual(creates[0].args[2]['WEACT_NEXT_CMS_WRITE_SCOPE'], 'fixture')
        self.assertEqual(creates[2].args[2]['WEACT_CMS_WRITE_SCOPE'], 'fixture')
        self.assertEqual(creates[2].args[2]['WEACT_CMS_PROTOTYPE_ENABLED'], '0')
        self.assertNotIn('--publish', creates[0].args[1])
        self.assertNotIn('--publish', creates[1].args[1])
        self.assertIn('127.0.0.1:18082:3000', creates[2].args[1])
        for call in creates[:2]:
            options = call.args[1]
            self.assertTrue(all('readonly' in options[i+1] for i, item in enumerate(options) if item == '--mount'))

    def test_start_failure_rolls_back_only_owned_created_resources(self):
        client, objects = self.fake_client(fail_kind='nginx')
        with mock.patch.object(stack.socket, 'socket'):
            with self.assertRaises(stack.StackError): stack.start(client, RUN, ROOT)
        names = stack.run_names(RUN)
        cleanup = [call.args[0] for call in client.call.call_args_list if call.args[0][0] == 'rm' or call.args[0][:2] == ['network', 'rm']]
        self.assertEqual(cleanup, [['rm', '-f', names['wordpress']], ['network', 'rm', names['network']]])
        self.assertEqual(objects, {})
        self.assertNotIn('weact-stage-wordpress-1', repr(cleanup))

    def test_live_source_fixture_gate_refused_before_any_create(self):
        client, _ = self.fake_client()
        original = client.inspect.side_effect
        def inspect(kind, name):
            value = original(kind, name)
            if name == 'weact-stage-wordpress-1':
                value['Config']['Env'] = [item.replace('WEACT_NEXT_CMS_WRITE_SCOPE=disabled', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture') for item in value['Config']['Env']]
            return value
        client.inspect.side_effect = inspect
        with mock.patch.object(stack.socket, 'socket'):
            with self.assertRaises(stack.StackError): stack.start(client, RUN, ROOT)
        client.call.assert_not_called()
        client.create.assert_not_called()

    def test_multiline_secret_refused_reviewed_php_defines_compacted(self):
        value = source('wordpress')
        value['Config']['Env'].append("WORDPRESS_CONFIG_EXTRA=define('WP_ENVIRONMENT_TYPE', 'staging');\ndefine('WP_HOME', 'http://localhost:18080');\ndefine('WP_SITEURL', 'http://localhost:18080');\n")
        self.assertNotIn('\n', stack.clone_spec('wordpress', value, ROOT)['env']['WORDPRESS_CONFIG_EXTRA'])
        value['Config']['Env'].append('OTHER_SECRET=line1\nline2')
        with self.assertRaises(stack.StackError): stack.clone_spec('wordpress', value, ROOT)

    def test_missing_inspect_allowed_but_unrelated_docker_error_refused(self):
        with mock.patch.object(stack.subprocess, 'run', return_value=mock.Mock(returncode=1, stdout='', stderr='Error: No such object: owned')):
            self.assertIsNone(stack.Docker().inspect('container', 'owned'))
        with mock.patch.object(stack.subprocess, 'run', return_value=mock.Mock(returncode=1, stdout='', stderr='Error: authentication private-secret')):
            with self.assertRaises(stack.StackError): stack.Docker().inspect('container', 'owned')

    def test_authorization_two_optins(self):
        with self.assertRaises(stack.StackError): stack.authorize({})
        with self.assertRaises(stack.StackError): stack.authorize({'WEACT_STAGE_TEST_ALLOW': '1'})
        stack.authorize({'WEACT_STAGE_TEST_ALLOW': '1', 'WEACT_NEXT_CMS_HTTP_STACK_ALLOW': '1'})


if __name__ == '__main__': unittest.main()
