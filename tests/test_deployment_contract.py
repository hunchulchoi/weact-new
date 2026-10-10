"""Offline deployment config must agree with the app's stage storage boundary."""
import json
import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class DeploymentContractTests(unittest.TestCase):
    def config(self, endpoint='http://minio:9000', check=True):
        env = os.environ.copy()
        for key in ('S3_ENDPOINT', 'WP_URL', 'DB_HOST', 'DB_PORT', 'SEARCH_ENDPOINT'):
            env.pop(key, None)
        env.update(DB_NAME='synthetic', DB_USER='synthetic', DB_PASSWORD='synthetic',
                   S3_BUCKET='weact', S3_ACCESS_KEY='synthetic', S3_SECRET_KEY='synthetic',
                   SEARCH_ENDPOINT='http://opensearch:9200')
        if endpoint is not None:
            env['S3_ENDPOINT'] = endpoint
        result = subprocess.run(['docker', 'compose', '--env-file', '/dev/null',
                                 '-f', str(ROOT/'compose.deploy.yaml'), 'config', '--format', 'json'],
                                env=env, capture_output=True, text=True, timeout=30)
        if not check:
            return result
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_configured_internal_endpoint_matches_stage_allowance(self):
        for service in ('wordpress', 'wpcli'):
            env = self.config()['services'][service]['environment']
            self.assertEqual(env['WEACT_S3_ENDPOINT'], 'http://minio:9000')
            self.assertEqual(env['WEACT_ALLOW_STAGE_HTTP'], '1')
            self.assertEqual(env['WEACT_ALLOW_STAGE_INTERNAL_S3'], '1')
            self.assertEqual(env['WEACT_DATA_SCOPE'], 'weact-new')
            self.assertEqual(env['WEACT_S3_KEY_PREFIX'], 'weact-new/')
            self.assertIn("define('WP_ENVIRONMENT_TYPE', 'staging')", env['WORDPRESS_CONFIG_EXTRA'])

    def test_missing_storage_endpoint_fails_before_deploy(self):
        result = self.config(endpoint=None, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('S3_ENDPOINT', result.stderr)

    def test_explicit_stage_endpoint_is_preserved(self):
        for endpoint in ('http://minio:9000', 'http://stage.devfor.link:19000', 'https://stage.devfor.link'):
            config = self.config(endpoint)
            for service in ('wordpress', 'wpcli'):
                self.assertEqual(config['services'][service]['environment']['WEACT_S3_ENDPOINT'], endpoint)

    def test_app_services_use_existing_datastores(self):
        config = self.config()
        self.assertEqual(set(config['services']), {'wordpress', 'nginx', 'wpcli'})
        self.assertTrue(config['networks']['mariadb']['external'])
        self.assertTrue(config['networks']['minio']['external'])
