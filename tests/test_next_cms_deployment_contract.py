"""Regression checks for the canonical Next-only Portainer Compose file."""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
COMPOSE = ROOT / 'compose.deploy.yaml'
CANDIDATE = ROOT / 'compose.candidate.yaml'


class NextCmsDeploymentContractTests(unittest.TestCase):
    def test_candidate_is_host_isolated_and_attached_only_to_shared_stage_dependencies(self):
        import json
        import os
        import subprocess

        env = {key: os.environ[key] for key in ('PATH', 'HOME') if key in os.environ}
        env.update(
            WEACT_CMS_DATABASE_URL='postgresql://weact_cms_runtime:synthetic@postgres:5432/weact?sslmode=disable',
            WEACT_CMS_PG_INTERNAL_PLAINTEXT='1',
            WEACT_CMS_PUBLIC_ORIGIN='https://weact-new.devfor.link',
            WEACT_S3_ACCESS_KEY='synthetic-access',
            WEACT_S3_SECRET_KEY='synthetic-secret',
            WEACT_S3_BUCKET_STAGING='weact-cms-staging',
            WEACT_S3_BUCKET_ORIGINALS='weact-cms-originals',
            WEACT_S3_BUCKET_DERIVATIVES='weact-cms-derivatives',
        )
        result = subprocess.run(
            ['docker', 'compose', '--env-file', '/dev/null', '-f', str(CANDIDATE), 'config', '--format', 'json'],
            cwd=ROOT, env=env, capture_output=True, text=True, timeout=30,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        config = json.loads(result.stdout)
        self.assertEqual(set(config['services']), {'next-cms-candidate'})
        service = config['services']['next-cms-candidate']
        self.assertEqual(set(service['networks']), {'traefik', 'postgres', 'minio', 'opensearch'})
        self.assertFalse(service.get('ports'))
        labels = service['labels']
        self.assertEqual(labels['traefik.http.routers.weact-next.rule'], 'Host(`weact-next.devfor.link`)')
        self.assertEqual(labels['traefik.http.routers.weact-next.tls'], 'true')
        self.assertEqual(labels['traefik.http.routers.weact-next.service'], 'weact-next')
        self.assertEqual(labels['traefik.http.services.weact-next.loadbalancer.server.port'], '3000')
        self.assertNotIn('weact-new.devfor.link', labels['traefik.http.routers.weact-next.rule'])
        self.assertEqual(service['environment']['WEACT_CMS_WRITE_ENABLED'], '0')
        self.assertEqual(service['environment']['WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED'], '0')
        self.assertEqual(config['networks']['traefik']['name'], 'traefik_default')
        self.assertEqual(config['networks']['postgres']['name'], 'postgres_default')
        self.assertEqual(config['networks']['minio']['name'], 'minio_default')

    def test_repository_has_no_alternate_wordpress_application_image(self):
        # Portainer and local operators must use the Node/Next image referenced
        # by the Next-only compose, with no root-level WP/PHP image build.
        self.assertFalse((ROOT / 'Dockerfile').exists())
        self.assertFalse((ROOT / 'docker' / 'nginx' / 'Dockerfile').exists())
        self.assertFalse((ROOT / 'docker' / 'wpcli' / 'Dockerfile').exists())

    def test_cms_does_not_advertise_legacy_wordpress_source_environment(self):
        legacy_env = ROOT / 'apps' / 'cms' / '.env.example'
        self.assertFalse(legacy_env.exists())
        native_env = (ROOT / '.env.next.example').read_text()
        self.assertIn('WEACT_CMS_DATABASE_URL=', native_env)
        self.assertIn('WEACT_CMS_PUBLIC_ORIGIN=', native_env)
        self.assertIn('WEACT_S3_ACCESS_KEY=', native_env)
        self.assertNotIn('WEACT_API_BASE_URL=', native_env)

    def test_transition_overlays_and_portainer_planners_are_retired(self):
        retired = (
            'compose.next-cms.deploy.yaml',
            'compose.next-cms-draft-pilot.deploy.yaml',
            'scripts/deploy/next-cms-stage-plan.py',
            'scripts/deploy/next-cms-draft-pilot-plan.py',
            'docs/next-cms-stage-plan.md',
            'docs/next-cms-draft-pilot-stage-plan.md',
        )
        for relative in retired:
            with self.subTest(path=relative):
                self.assertFalse((ROOT / relative).exists())

        guide = (ROOT / 'docs/next-cms-stage-deployment.md').read_text()
        self.assertNotIn('compose.next-cms', guide)

    def test_canonical_compose_contains_no_php_wordpress_or_legacy_proxy_services(self):
        source = COMPOSE.read_text()
        for token in ('wordpress:', 'wpcli:', 'nginx:', 'php-fpm', 'fastcgi_pass', 'WORDPRESS_DB_'):
            with self.subTest(token=token):
                self.assertNotIn(token, source)
        self.assertIn('next-cms:', source)
        self.assertIn('context: ./apps/cms', source)

    def test_deployed_image_is_the_standalone_next_runtime(self):
        dockerfile = (ROOT / 'apps/cms' / 'Dockerfile').read_text().lower()
        self.assertIn('from node:', dockerfile)
        for token in ('wordpress', 'php-fpm', 'wp-content/plugins', 'docker-php-ext-install'):
            with self.subTest(token=token):
                self.assertNotIn(token, dockerfile)

    def test_next_owns_the_entire_site_host_and_uses_approved_stage_stores(self):
        source = COMPOSE.read_text()
        self.assertIn('traefik.http.routers.weact-new.rule: "Host(`${TRAEFIK_HOST:-weact-new.devfor.link}`)"', source)
        self.assertIn('traefik.http.services.weact-new.loadbalancer.server.port: "3000"', source)
        self.assertIn('name: "${POSTGRES_NETWORK:-postgres_default}"', source)
        self.assertIn('name: "${MINIO_NETWORK:-minio_default}"', source)
        self.assertIn('WEACT_S3_ENDPOINT: http://minio:9000', source)


if __name__ == '__main__':
    unittest.main()
