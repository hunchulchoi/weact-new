"""Regression checks for the canonical Next-only Portainer Compose file."""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
COMPOSE = ROOT / 'compose.deploy.yaml'


class NextCmsDeploymentContractTests(unittest.TestCase):
    def test_canonical_compose_contains_no_php_wordpress_or_legacy_proxy_services(self):
        source = COMPOSE.read_text()
        for token in ('wordpress:', 'wpcli:', 'nginx:', 'php-fpm', 'fastcgi_pass', 'WORDPRESS_DB_'):
            with self.subTest(token=token):
                self.assertNotIn(token, source)
        self.assertIn('next-cms:', source)
        self.assertIn('context: ./apps/cms', source)

    def test_next_owns_the_entire_site_host_and_uses_approved_stage_stores(self):
        source = COMPOSE.read_text()
        self.assertIn('traefik.http.routers.weact-new.rule: "Host(`${TRAEFIK_HOST:-weact-new.devfor.link}`)"', source)
        self.assertIn('traefik.http.services.weact-new.loadbalancer.server.port: "3000"', source)
        self.assertIn('name: "${POSTGRES_NETWORK:-postgres_default}"', source)
        self.assertIn('name: "${MINIO_NETWORK:-minio_default}"', source)
        self.assertIn('WEACT_S3_ENDPOINT: http://minio:9000', source)


if __name__ == '__main__':
    unittest.main()
