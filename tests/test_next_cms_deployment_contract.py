"""Offline merged deployment contract; compose config never creates infra."""
import json
import os
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
OVERLAY = ROOT / 'compose.next-cms.deploy.yaml'


class NextCmsDeploymentContractTests(unittest.TestCase):
    def config(self, changes=None, *, check=True):
        # Dummy values only; do not inherit stack credentials or write gates.
        env = {key: os.environ[key] for key in ('PATH', 'HOME') if key in os.environ}
        env.update(DB_NAME='synthetic', DB_USER='synthetic', DB_PASSWORD='synthetic',
                   SEARCH_ENDPOINT='http://opensearch:9200', S3_ENDPOINT='http://minio:9000',
                   S3_BUCKET='synthetic', S3_ACCESS_KEY='synthetic', S3_SECRET_KEY='synthetic',
                   WEACT_CMS_API_BASE_URL='http://weact-new-nginx-1',
                   WEACT_CMS_PUBLIC_ORIGIN='https://weact-new.devfor.link',
                   WEACT_CMS_NORI_ENDPOINT='http://opensearch-nori:9200',
                   WEACT_CMS_DATABASE_URL='postgresql://weact:synthetic@postgres:5432/weact?sslmode=verify-full',
                   WEACT_S3_ACCESS_KEY='synthetic-access', WEACT_S3_SECRET_KEY='synthetic-secret',
                   WEACT_S3_BUCKET_STAGING='weact-staging', WEACT_S3_BUCKET_ORIGINALS='weact-originals',
                   WEACT_S3_BUCKET_DERIVATIVES='weact-derivatives')
        for key, value in (changes or {}).items():
            if value is None:
                env.pop(key, None)
            else:
                env[key] = value
        result = subprocess.run(['docker', 'compose', '--env-file', '/dev/null',
                                 '-f', str(ROOT / 'compose.deploy.yaml'), '-f', str(OVERLAY),
                                 'config', '--format', 'json'], cwd=ROOT, env=env,
                                capture_output=True, text=True, timeout=30)
        if not check:
            return result
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_adds_only_next_service_without_new_infrastructure_or_source_binds(self):
        config = self.config()
        self.assertEqual(set(config['services']), {'wordpress', 'nginx', 'wpcli', 'next-cms'})
        self.assertEqual(set(config['networks']), {'traefik', 'mariadb', 'minio', 'opensearch', 'postgres'})
        self.assertTrue(all(network['external'] for network in config['networks'].values()))
        next_service = config['services']['next-cms']
        self.assertEqual(set(next_service['networks']), {'traefik', 'postgres', 'minio', 'opensearch'})
        self.assertEqual(next_service['networks']['traefik']['aliases'], ['weact-new-next-cms'])
        self.assertFalse(next_service.get('volumes'))
        self.assertFalse(next_service.get('ports'))
        self.assertNotIn('image', next_service)
        self.assertEqual(pathlib.Path(next_service['build']['context']), ROOT / 'apps/cms')
        self.assertEqual(next_service['build']['dockerfile'], 'Dockerfile')
        self.assertEqual(next_service['restart'], 'no')
        self.assertEqual(config['volumes'].keys(), {'wp_data'})
        self.assertEqual(set(config['services']['wordpress']['networks']), {'traefik', 'mariadb', 'minio', 'opensearch'})
        self.assertEqual(config['services']['wordpress']['environment']['WEACT_S3_ENDPOINT'], 'http://minio:9000')

    def test_write_gates_are_literal_disabled_even_with_hostile_stack_environment(self):
        config = self.config({'WEACT_CMS_WRITE_ENABLED': '1', 'WEACT_CMS_WRITE_SCOPE': 'fixture',
                              'WEACT_NEXT_CMS_WRITE_SCOPE': 'fixture', 'WEACT_CMS_ALLOW_STAGE_HTTP': '0'})
        native = config['services']['wordpress']['environment']
        self.assertEqual(native['WEACT_NEXT_CMS_BRIDGE_ENABLED'], '1')
        self.assertEqual(native['WEACT_NEXT_CMS_WRITE_SCOPE'], 'disabled')
        env = config['services']['next-cms']['environment']
        self.assertEqual(env['WEACT_CMS_WRITE_ENABLED'], '0')
        self.assertEqual(env['WEACT_CMS_WRITE_SCOPE'], 'disabled')
        self.assertEqual(env['WEACT_CMS_NORI_ENDPOINT'], 'http://opensearch-nori:9200')
        self.assertEqual(env['WEACT_CMS_ALLOW_STAGE_HTTP'], '1')
        self.assertEqual(env['WEACT_CMS_PROTOTYPE_ENABLED'], '1')
        self.assertEqual(env['WEACT_API_BASE_URL'], 'http://weact-new-nginx-1')
        self.assertEqual(env['WEACT_CMS_PUBLIC_ORIGIN'], 'https://weact-new.devfor.link')
        self.assertEqual(env['WEACT_CMS_DATABASE_URL'], 'postgresql://weact:synthetic@postgres:5432/weact?sslmode=verify-full')
        self.assertEqual(env['WEACT_S3_ENDPOINT'], 'http://minio:9000')
        self.assertEqual(env['WEACT_S3_FORCE_PATH_STYLE'], 'true')
        self.assertEqual(env['WEACT_S3_KEY_PREFIX'], 'weact-new/')
        self.assertEqual(env['WEACT_DATA_SCOPE'], 'weact-new')
        self.assertEqual(env['WEACT_ALLOW_STAGE_INTERNAL_S3'], '1')
        self.assertEqual(env['WEACT_S3_BUCKET_STAGING'], 'weact-staging')
        self.assertEqual(env['WEACT_S3_BUCKET_ORIGINALS'], 'weact-originals')
        self.assertEqual(env['WEACT_S3_BUCKET_DERIVATIVES'], 'weact-derivatives')
        self.assertIn('WEACT_S3_ACCESS_KEY', env)
        self.assertIn('WEACT_S3_SECRET_KEY', env)
        self.assertFalse(any(key.startswith('NEXT_PUBLIC_') for key in env))

    def test_native_read_bridge_can_be_disabled_without_enabling_writes(self):
        env = self.config({'WEACT_NEXT_CMS_BRIDGE_ENABLED': '0'})['services']['wordpress']['environment']
        self.assertEqual(env['WEACT_NEXT_CMS_BRIDGE_ENABLED'], '0')
        self.assertEqual(env['WEACT_NEXT_CMS_WRITE_SCOPE'], 'disabled')

    def test_runtime_storage_and_public_origin_are_required_stack_variables(self):
        for key in ('WEACT_CMS_API_BASE_URL', 'WEACT_CMS_PUBLIC_ORIGIN', 'WEACT_CMS_DATABASE_URL',
                    'WEACT_S3_ACCESS_KEY', 'WEACT_S3_SECRET_KEY', 'WEACT_S3_BUCKET_STAGING',
                    'WEACT_S3_BUCKET_ORIGINALS', 'WEACT_S3_BUCKET_DERIVATIVES'):
            with self.subTest(key=key):
                result = self.config({key: None}, check=False)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(key, result.stderr)

    def test_next_router_is_tls_scoped_and_preserves_existing_wordpress_router(self):
        labels = self.config()['services']['next-cms']['labels']
        rule = labels['traefik.http.routers.weact-new-next-cms.rule']
        self.assertEqual(rule, 'Host(`weact-new.devfor.link`) && (PathPrefix(`/admin`) || PathPrefix(`/api/cms`) || PathPrefix(`/_next`) || PathPrefix(`/brand`) || Path(`/favicon.ico`) || PathPrefix(`/public/content/`) || PathPrefix(`/public/photos/`) || Path(`/public/stories`) || Path(`/public/stories/`) || Path(`/public/animals`) || PathPrefix(`/public/animals/`) || PathPrefix(`/public/pages/`) || PathPrefix(`/public/animal-photos/`) || PathPrefix(`/public/search/`) || Path(`/public/search`) || Query(`view`,`stories`) || Query(`content`))')
        self.assertNotIn('/wp-login', rule)
        self.assertNotIn('/wp-admin', rule)
        self.assertNotIn('/wp-json', rule)
        self.assertEqual(labels['traefik.http.routers.weact-new-next-cms.priority'], '200')
        self.assertEqual(labels['traefik.http.routers.weact-new-next-cms.tls'], 'true')
        self.assertEqual(labels['traefik.http.routers.weact-new-next-cms.tls.certresolver'], 'letsencrypt')
        self.assertEqual(labels['traefik.http.routers.weact-new-next-cms.middlewares'], 'crowdsec-bouncer@file,global-ratelimit@file,sablier-weact-new@file')
        self.assertEqual(labels['traefik.http.services.weact-new-next-cms.loadbalancer.server.port'], '3000')
        self.assertEqual(labels['sablier.group'], 'weact-new')
        self.assertEqual(labels['sablier.enable'], 'true')
        self.assertEqual(labels['traefik.docker.network'], 'traefik_default')
        self.assertEqual(labels['traefik.docker.allownonrunning'], 'true')
        wp_labels = self.config()['services']['nginx']['labels']
        self.assertEqual(wp_labels['traefik.http.routers.weact-new.rule'], 'Host(`weact-new.devfor.link`)')
        self.assertEqual(wp_labels['traefik.http.services.weact-new.loadbalancer.server.port'], '80')

    def test_public_pilot_is_scoped_without_routing_the_existing_public_root(self):
        rule = self.config()['services']['next-cms']['labels']['traefik.http.routers.weact-new-next-cms.rule']
        self.assertIn('PathPrefix(`/public/content/`)', rule)
        self.assertIn('PathPrefix(`/public/photos/`)', rule)
        self.assertIn('Path(`/public/stories`)', rule)
        self.assertIn('Path(`/public/stories/`)', rule)
        self.assertIn('Path(`/public/animals`)', rule)
        self.assertIn('PathPrefix(`/public/animals/`)', rule)
        self.assertIn('PathPrefix(`/public/pages/`)', rule)
        self.assertIn('PathPrefix(`/public/animal-photos/`)', rule)
        self.assertIn('PathPrefix(`/public/search/`)', rule)
        self.assertIn('Path(`/public/search`)', rule)
        self.assertNotIn('PathPrefix(`/public`)', rule)
        self.assertNotIn('PathPrefix(`/`)', rule)
        self.assertNotIn('Path(`/`)', rule)
        self.assertIn('Query(`view`,`stories`)', rule)
        self.assertIn('Query(`content`)', rule)

    def test_root_favicon_uses_the_original_weact_binary(self):
        self.assertEqual((ROOT / 'apps/cms/public/favicon.ico').read_bytes(),
                         (ROOT / 'wp-content/themes/weact/assets/logo_favicon_32x32.ico').read_bytes())
        rule = self.config()['services']['next-cms']['labels']['traefik.http.routers.weact-new-next-cms.rule']
        self.assertIn('Path(`/favicon.ico`)', rule)
        self.assertNotIn('PathPrefix(`/favicon', rule)

    def test_router_uses_existing_host_entrypoint_resolver_and_network_overrides(self):
        config = self.config({'TRAEFIK_HOST': 'weact-new.devfor.link', 'TRAEFIK_ENTRYPOINTS': 'websecure',
                              'TRAEFIK_CERTRESOLVER': 'synthetic-resolver', 'TRAEFIK_NETWORK': 'synthetic-network',
                              'POSTGRES_NETWORK': 'stage-postgres', 'MINIO_NETWORK': 'stage-minio'})
        labels = config['services']['next-cms']['labels']
        self.assertEqual(labels['traefik.http.routers.weact-new-next-cms.entrypoints'], 'websecure')
        self.assertEqual(labels['traefik.http.routers.weact-new-next-cms.tls.certresolver'], 'synthetic-resolver')
        self.assertEqual(labels['traefik.docker.network'], 'synthetic-network')
        self.assertEqual(config['networks']['postgres']['name'], 'stage-postgres')
        self.assertEqual(config['networks']['minio']['name'], 'stage-minio')

    def test_health_is_internal_liveness_without_authentication_database_or_public_route(self):
        service = self.config()['services']['next-cms']
        health = ' '.join(service['healthcheck']['test'])
        self.assertIn('http://127.0.0.1:3000/api/health/live', health)
        self.assertIn('node', health)
        self.assertNotIn('/api/health', service['labels']['traefik.http.routers.weact-new-next-cms.rule'])
        self.assertEqual(service['depends_on']['nginx']['condition'], 'service_started')


if __name__ == '__main__':
    unittest.main()
