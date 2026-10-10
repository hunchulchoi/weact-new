"""Pinned native runtime must support its independent PDO source/query tools."""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
class NativeSearchRuntimeDriverTests(unittest.TestCase):
    def test_pinned_runtime_builds_mysql_pdo_without_bootstrap_or_configuration(self):
        source = (ROOT / 'Dockerfile').read_text()
        install = source.index('RUN docker-php-ext-install pdo_mysql')
        self.assertLess(source.index('FROM wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'), install)
        self.assertLess(install, source.index('COPY scripts/dev/install-relevanssi.php'))
        self.assertEqual(source.count('docker-php-ext-install pdo_mysql'), 1)
        command = source.splitlines()[source[:install].count('\n')]
        self.assertEqual(command, 'RUN docker-php-ext-install pdo_mysql')
        self.assertNotIn('WEACT_SEARCH_SOURCE_DB_PASSWORD', source)
        self.assertIn('CMD ["php-fpm"]', source)
        self.assertIn('ENTRYPOINT ["/usr/local/bin/weact-entrypoint.sh"]', source)
