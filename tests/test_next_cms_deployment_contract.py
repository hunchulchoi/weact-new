"""Regression checks for the canonical Next-only Portainer Compose file."""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
COMPOSE = ROOT / 'compose.deploy.yaml'


class NextCmsDeploymentContractTests(unittest.TestCase):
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
