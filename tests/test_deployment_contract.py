"""Canonical Stage deployment is a Next-only service on approved shared stores."""
import json
import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class DeploymentContractTests(unittest.TestCase):
    def config(self, changes=None, *, check=True):
        env = {key: os.environ[key] for key in ('PATH', 'HOME') if key in os.environ}
        env.update(
            WEACT_CMS_DATABASE_URL='postgresql://weact:synthetic@postgres:5432/weact?sslmode=verify-full',
            WEACT_CMS_PUBLIC_ORIGIN='https://weact-new.devfor.link',
            WEACT_S3_ACCESS_KEY='synthetic-access',
            WEACT_S3_SECRET_KEY='synthetic-secret',
            WEACT_S3_BUCKET_STAGING='weact-staging',
            WEACT_S3_BUCKET_ORIGINALS='weact-originals',
            WEACT_S3_BUCKET_DERIVATIVES='weact-derivatives',
            WEACT_CMS_NORI_ENDPOINT='http://opensearch-nori:9200',
        )
        for key, value in (changes or {}).items():
            if value is None:
                env.pop(key, None)
            else:
                env[key] = value
        result = subprocess.run(
            ['docker', 'compose', '--env-file', '/dev/null', '-f', str(ROOT / 'compose.deploy.yaml'), 'config', '--format', 'json'],
            cwd=ROOT, env=env, capture_output=True, text=True, timeout=30,
        )
        if not check:
            return result
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_only_next_service_routes_the_public_host(self):
        config = self.config()
        self.assertEqual(set(config['services']), {'next-cms'})
        service = config['services']['next-cms']
        self.assertEqual(pathlib.Path(service['build']['context']), ROOT / 'apps/cms')
        self.assertEqual(service['build']['dockerfile'], 'Dockerfile')
        self.assertEqual(service['restart'], 'no')
        self.assertFalse(service.get('volumes'))
        self.assertFalse(service.get('ports'))
        self.assertNotIn('image', service)
        labels = service['labels']
        self.assertEqual(labels['traefik.http.routers.weact-new.rule'], 'Host(`weact-new.devfor.link`)')
        self.assertEqual(labels['traefik.http.services.weact-new.loadbalancer.server.port'], '3000')
        self.assertEqual(labels['traefik.http.routers.weact-new.tls'], 'true')
        self.assertEqual(labels['traefik.http.routers.weact-new.middlewares'], 'crowdsec-bouncer@file,global-ratelimit@file,sablier-weact-new@file')

    def test_uses_existing_external_postgres_minio_and_search_networks(self):
        config = self.config()
        self.assertEqual(set(config['networks']), {'traefik', 'postgres', 'minio', 'opensearch'})
        self.assertTrue(all(network['external'] for network in config['networks'].values()))
        service = config['services']['next-cms']
        self.assertEqual(set(service['networks']), {'traefik', 'postgres', 'minio', 'opensearch'})
        self.assertEqual(config['networks']['postgres']['name'], 'postgres_default')
        self.assertEqual(config['networks']['minio']['name'], 'minio_default')
        self.assertEqual(service['environment']['WEACT_S3_ENDPOINT'], 'http://minio:9000')

    def test_internal_postgres_plaintext_is_explicit_and_scoped_to_shared_stage_network(self):
        config = self.config({
            'WEACT_CMS_DATABASE_URL': 'postgresql://weact:synthetic@postgres:5432/weact?sslmode=disable',
            'WEACT_CMS_PG_INTERNAL_PLAINTEXT': '1',
        })
        env = config['services']['next-cms']['environment']
        self.assertEqual(env['WEACT_CMS_PG_INTERNAL_PLAINTEXT'], '1')
        self.assertEqual(config['networks']['postgres']['name'], 'postgres_default')

    def test_native_storage_environment_is_required_and_write_gates_stay_closed(self):
        config = self.config({'WEACT_CMS_WRITE_ENABLED': '1', 'WEACT_CMS_WRITE_SCOPE': 'fixture'})
        env = config['services']['next-cms']['environment']
        self.assertIn('WEACT_CMS_DATABASE_URL', env)
        self.assertEqual(env['WEACT_CMS_PUBLIC_ORIGIN'], 'https://weact-new.devfor.link')
        self.assertEqual(env['WEACT_S3_ENDPOINT'], 'http://minio:9000')
        self.assertEqual(env['WEACT_S3_FORCE_PATH_STYLE'], 'true')
        self.assertEqual(env['WEACT_S3_KEY_PREFIX'], 'weact-new/')
        self.assertEqual(env['WEACT_CMS_WRITE_ENABLED'], '0')
        self.assertEqual(env['WEACT_CMS_WRITE_SCOPE'], 'disabled')
        self.assertEqual(env['WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED'], '0')
        self.assertEqual(env['WEACT_CMS_PROTOTYPE_ENABLED'], '0')
        self.assertEqual(env['WEACT_CMS_NORI_ENDPOINT'], 'http://opensearch-nori:9200')
        self.assertFalse(any(key.startswith('NEXT_PUBLIC_') for key in env))
        for key in ('WEACT_CMS_DATABASE_URL', 'WEACT_CMS_PUBLIC_ORIGIN', 'WEACT_S3_ACCESS_KEY',
                    'WEACT_S3_SECRET_KEY', 'WEACT_S3_BUCKET_STAGING', 'WEACT_S3_BUCKET_ORIGINALS',
                    'WEACT_S3_BUCKET_DERIVATIVES'):
            with self.subTest(key=key):
                result = self.config({key: None}, check=False)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(key, result.stderr)

    def test_native_account_writes_have_a_separate_explicit_portainer_switch(self):
        defaulted = self.config()['services']['next-cms']['environment']
        enabled = self.config({'WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED': '1'})['services']['next-cms']['environment']
        self.assertEqual(defaulted['WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED'], '0')
        self.assertEqual(enabled['WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED'], '1')
        self.assertEqual(enabled['WEACT_CMS_WRITE_ENABLED'], '0')

    def test_healthcheck_is_local_and_host_router_has_no_legacy_path_split(self):
        service = self.config()['services']['next-cms']
        health = ' '.join(service['healthcheck']['test'])
        self.assertIn('http://127.0.0.1:3000/api/health/ready', health)
        self.assertEqual(service['labels']['traefik.http.routers.weact-new.rule'], 'Host(`weact-new.devfor.link`)')

    def test_image_healthcheck_uses_storage_readiness(self):
        dockerfile = (ROOT / 'apps/cms/Dockerfile').read_text()
        self.assertIn("fetch('http://127.0.0.1:3000/api/health/ready')", dockerfile)
        self.assertNotIn("fetch('http://127.0.0.1:3000/api/health/live')", dockerfile)


if __name__ == '__main__':
    unittest.main()
