"""Local development must run the same Next-only CMS against shared Stage stores."""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
COMPOSE = ROOT / 'compose.yaml'
UP = ROOT / 'scripts/dev/up.sh'
ENV_EXAMPLE = ROOT / '.env.next.example'


class NextOnlyDevelopmentContractTests(unittest.TestCase):
    def test_root_readme_matches_the_next_only_local_compose_and_stage_gate(self):
        source = (ROOT / 'README.md').read_text()
        self.assertIn('compose.yaml', source)
        self.assertIn('next-cms', source)
        self.assertIn('Stage', source)
        for stale_claim in ('로컬 compose 역시 기존 PHP/WordPress', '로컬 compose에는 기존 WordPress/nginx/WP-CLI'):
            with self.subTest(claim=stale_claim):
                self.assertNotIn(stale_claim, source)
        self.assertNotIn('test_integration.py', source)
        self.assertNotIn('php -l', source)

    def test_development_compose_runs_only_next_and_uses_external_shared_stores(self):
        source = COMPOSE.read_text()
        services = re.findall(r'^  ([a-zA-Z0-9_-]+):\s*$', source.split('networks:', 1)[0], re.M)
        self.assertEqual(services, ['next-cms'])
        for forbidden in ('image: postgres', 'image: minio', 'wordpress:', 'wpcli:', 'nginx:', 'php-fpm', 'fastcgi_pass', 'WORDPRESS_DB_'):
            with self.subTest(token=forbidden):
                self.assertNotIn(forbidden, source)
        self.assertIn('context: ./apps/cms', source)
        self.assertIn('name: postgres_default', source)
        self.assertIn('name: minio_default', source)
        self.assertIn('WEACT_S3_ENDPOINT: http://minio:9000', source)
        self.assertIn('127.0.0.1:${WEBPORT:-18080}:3000', source)
        self.assertIn('WEACT_CMS_LOCAL_HTTP_ORIGIN: "1"', source)
        self.assertIn('WEACT_CMS_PROTOTYPE_ENABLED: "0"', source)

    def test_both_compose_files_configure_the_native_session_ttl(self):
        for compose in (COMPOSE, ROOT / 'compose.deploy.yaml'):
            with self.subTest(compose=compose.name):
                source = compose.read_text()
                self.assertIn('WEACT_CMS_SESSION_TTL_SECONDS: "${WEACT_CMS_SESSION_TTL_SECONDS:-28800}"', source)
        self.assertIn('WEACT_CMS_SESSION_TTL_SECONDS=28800', ENV_EXAMPLE.read_text())

    def test_dev_launcher_has_no_php_install_or_wp_cli_side_effects(self):
        source = UP.read_text()
        self.assertIn('.env.next', source)
        self.assertIn('up -d --build --wait next-cms', source)
        for forbidden in ('wpcli', 'wordpress', 'wp core install', 'plugin activate', 'DB_HOST', 'WP_ADMIN_'):
            with self.subTest(token=forbidden):
                self.assertNotIn(forbidden, source)

    def test_example_env_documents_postgres_tls_and_stage_minio_without_secrets(self):
        source = ENV_EXAMPLE.read_text()
        self.assertIn('sslmode=verify-full', source)
        self.assertIn('WEACT_CMS_PUBLIC_ORIGIN=http://localhost:18080', source)
        self.assertIn('WEACT_S3_BUCKET_STAGING=', source)
        self.assertIn('WEACT_CMS_DATABASE_URL=postgresql://weact:REPLACE_ME@postgres:5432/weact?sslmode=verify-full', source)
        self.assertIn('WEACT_S3_SECRET_KEY=REPLACE_ME', source)


if __name__ == '__main__':
    unittest.main(verbosity=2)
