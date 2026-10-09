"""Offline legacy source identity and redirect fences; never invokes Stage."""
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a'
PATHS = ['/base/board/act_read.php', '/base/board/thehome_read.php',
         '/base/board/press_read.php', '/base/board/news_read.php',
         '/default/board/donateHistory_read.php']


class CmsRedirectTests(unittest.TestCase):
    def php(self, *args):
        return subprocess.run(['docker', 'run', '--rm', '--network', 'none',
                               '--entrypoint', 'php', '-v', f'{ROOT}:/app:ro', '-w', '/app',
                               IMAGE, 'tests/php/cms-redirect.php', *args],
                              capture_output=True, text=True, timeout=30)

    def test_composite_source_and_publication_fences(self):
        result = self.php()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('CMS redirect assertions passed:', result.stdout)

    def test_successful_handler_exits_after_permanent_redirect(self):
        result = self.php('--handle-good')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('REDIRECT 301 https://offline.invalid/?content=11111111-1111-4111-8111-111111111111', result.stdout)
        self.assertNotIn('HANDLER DID NOT EXIT', result.stdout)

    def test_nginx_forwards_only_the_five_exact_legacy_php_paths(self):
        source = (ROOT / 'docker/nginx/default.conf').read_text()
        for path in PATHS:
            match = re.search(r'location\s+=\s+' + re.escape(path) + r'\s*\{([^}]+)\}', source)
            self.assertIsNotNone(match, path)
            # Rewrite preserves the existing args automatically; explicit $args appends them twice.
            self.assertIn('rewrite ^ /index.php last;', match.group(1))
            self.assertNotIn('$args', match.group(1))
            self.assertLess(match.start(), source.index('location ~ \\.php$'))
        self.assertIn('try_files $uri =404;', source)
        self.assertNotIn('location ^~ /base/board/', source)
        self.assertNotIn('location ^~ /default/board/', source)

    def test_actual_nginx_rewrite_preserves_each_query_argument_once(self):
        source = (ROOT / 'docker/nginx/default.conf').read_text()
        blocks = '\n'.join(re.search(r'location\s+=\s+' + re.escape(path) + r'\s*\{[^}]+\}', source).group(0)
                           for path in PATHS)
        config = ('pid /tmp/redirect-nginx.pid; error_log /dev/stderr; events {} http { access_log off; '
                  'server { listen 127.0.0.1:8080; ' + blocks +
                  ' location = /index.php { return 200 "$request_uri|$args"; } } }')
        script = '''cat > /tmp/redirect-nginx.conf
nginx -c /tmp/redirect-nginx.conf
wget -q -O - 'http://127.0.0.1:8080/base/board/act_read.php?com_board_idx=42&com_board_id=16'
'''
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'sh', '-i',
                                 'nginx@sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236',
                                 '-c', script], input=config, capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, '/base/board/act_read.php?com_board_idx=42&com_board_id=16|com_board_idx=42&com_board_id=16')


if __name__ == '__main__':
    unittest.main(verbosity=2)
