"""Exact nginx→FPM port, actual HTTP in an isolated shared network namespace."""
import json
import pathlib
import re
import subprocess
import tempfile
import time
import unittest
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
PHP = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
NGINX = 'nginx@sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236'
CLIENT = r'''
$s=@stream_socket_client('tcp://127.0.0.1:8080',$errno,$error,1);if(!$s){echo 'NOT_READY';exit(2);}stream_set_timeout($s,5);
fwrite($s,$argv[1].' '.$argv[2]." HTTP/1.1\r\nHost: ignored.example.invalid\r\nCookie: SYNTHETIC_IGNORED_COOKIE\r\nWeact-Search-Http-Serve-Allow: 1\r\nWeact-Search-Source-Db-Host: localhost\r\nConnection: close\r\n\r\n");
$raw=stream_get_contents($s,1048576);$meta=stream_get_meta_data($s);fclose($s);if($meta['timed_out']||!str_contains($raw,"\r\n\r\n")){echo 'CLIENT_FAILED';exit(3);}
[$head,$body]=explode("\r\n\r\n",$raw,2);$lines=explode("\r\n",$head);preg_match('~^HTTP/1\.[01] ([0-9]{3}) ~',$lines[0],$m);$headers=[];
foreach(array_slice($lines,1)as$line){[$key,$value]=explode(':',$line,2);$headers[strtolower($key)][]=trim($value);}
echo json_encode(['status'=>(int)$m[1],'headers'=>$headers,'body'=>$body],JSON_THROW_ON_ERROR);
'''


class NativeSearchNginxFpmTests(unittest.TestCase):
    @staticmethod
    def command(args, timeout=30):
        return subprocess.run(['docker', *args], capture_output=True, text=True, timeout=timeout)

    @classmethod
    def setUpClass(cls):
        cls.owned = []
        (ROOT / 'artifacts').mkdir(exist_ok=True)
        cls.temp = tempfile.TemporaryDirectory(prefix='.weact-cp247-', dir=ROOT / 'artifacts')
        cls.fixture_run = str(uuid.uuid4())
        directory = pathlib.Path(cls.temp.name)
        docroot = directory / 'html'
        docroot.mkdir(mode=0o755)
        (docroot / 'index.php').write_text('<?php echo "SYNTHETIC_WORDPRESS_FALLBACK";')
        (docroot / 'native-search').write_text('STATIC_TRAP_NOT_SEARCH')
        (docroot / 'synthetic.txt').write_text('SYNTHETIC_EXISTING_STATIC')
        original = (ROOT / 'docker/nginx/default.conf').read_text()
        # Only disposable listener/upstream ports change. No new Docker network
        # or published host port: both processes share the PHP network-none ns.
        config = directory / 'nginx.conf'
        config.write_text(original.replace('listen 80;', 'listen 8080;').replace('fastcgi_pass wordpress:9000;', 'fastcgi_pass 127.0.0.1:9000;'))
        try:
            r = cls.command(['run', '--detach', '--name', 'weact-cp247-' + cls.fixture_run + '-fpm', '--network', 'none', '--read-only', '--tmpfs', '/tmp:rw,size=8m',
                             '--label', 'weact.test=cp247', '--label', 'weact.test.run=' + cls.fixture_run,
                             '-v', str(docroot) + ':/var/www/html:ro',
                             '-v', str(ROOT / 'scripts') + ':/workspace/scripts:ro',
                             '-v', str(ROOT / 'wp-content/plugins/weact-core/src') + ':/opt/weact/plugins/weact-core/src:ro',
                             '--entrypoint', 'php-fpm', PHP, '--nodaemonize'])
            if r.returncode or not re.fullmatch(r'[a-f0-9]{64}\n?', r.stdout):
                raise RuntimeError('Synthetic FPM launch failed')
            cls.php = r.stdout.strip()
            cls.owned.append(cls.php)
            r = cls.command(['run', '--detach', '--name', 'weact-cp247-' + cls.fixture_run + '-nginx', '--network', 'container:' + cls.php, '--read-only',
                             '--tmpfs', '/var/cache/nginx:rw,size=8m', '--tmpfs', '/var/run:rw,size=1m',
                             '--label', 'weact.test=cp247', '--label', 'weact.test.run=' + cls.fixture_run,
                             '-v', str(config) + ':/etc/nginx/conf.d/default.conf:ro',
                             '-v', str(docroot) + ':/var/www/html:ro',
                             '--entrypoint', 'nginx', NGINX, '-g', 'daemon off;'])
            if r.returncode or not re.fullmatch(r'[a-f0-9]{64}\n?', r.stdout):
                raise RuntimeError('Synthetic nginx launch failed')
            cls.nginx = r.stdout.strip()
            cls.owned.append(cls.nginx)
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline:
                r = cls.command(['exec', cls.php, 'php', '-r', CLIENT, '--', 'GET', '/healthz'], timeout=10)
                if r.returncode == 0 and json.loads(r.stdout)['status'] == 200:
                    break
                time.sleep(0.1)
            else:
                raise RuntimeError('Synthetic HTTP readiness failed')
        except BaseException:
            cls.cleanup()
            raise

    @classmethod
    def cleanup(cls):
        # A failed Docker create can leave a container without returning its ID.
        # Discover only this already-known run's fixed ownership labels.
        found = cls.command(['ps', '-aq', '--filter', 'label=weact.test=cp247',
                             '--filter', 'label=weact.test.run=' + cls.fixture_run])
        if found.returncode:
            raise RuntimeError('Synthetic cleanup discovery failed')
        for container in found.stdout.splitlines():
            if not re.fullmatch(r'[a-f0-9]{12,64}', container):
                raise RuntimeError('Synthetic cleanup identity refused')
            actual = cls.command(['inspect', '--format', '{{.Id}}', container])
            if actual.returncode or not re.fullmatch(r'[a-f0-9]{64}\n?', actual.stdout):
                raise RuntimeError('Synthetic cleanup identity failed')
            if actual.stdout.strip() not in cls.owned:
                cls.owned.append(actual.stdout.strip())
        for container in reversed(cls.owned):
            r = cls.command(['inspect', '--format', '{{json .Config.Labels}}', container])
            if r.returncode == 0:
                labels = json.loads(r.stdout)
                if labels.get('weact.test') != 'cp247' or labels.get('weact.test.run') != cls.fixture_run:
                    raise RuntimeError('Synthetic cleanup ownership refused')
                r = cls.command(['rm', '--force', container])
                if r.returncode:
                    raise RuntimeError('Synthetic cleanup failed')
        cls.owned.clear()
        cls.temp.cleanup()

    @classmethod
    def tearDownClass(cls):
        cls.cleanup()

    def request(self, method, target):
        r = self.command(['exec', self.php, 'php', '-r', CLIENT, '--', method, target])
        self.assertEqual(r.returncode, 0, 'Synthetic HTTP request failed')
        result = json.loads(r.stdout)
        if result['headers'].get('transfer-encoding') == ['chunked']:
            remaining, chunks = result['body'], []
            while True:
                line, remaining = remaining.split('\r\n', 1)
                self.assertRegex(line, r'^[0-9a-fA-F]+$')
                size = int(line, 16)
                if size == 0:
                    self.assertEqual(remaining, '\r\n')
                    break
                chunks.append(remaining[:size])
                self.assertEqual(remaining[size:size + 2], '\r\n')
                remaining = remaining[size + 2:]
            result['body'] = ''.join(chunks)
        return result

    def private(self, result, status, head=False):
        self.assertEqual(result['status'], status)
        self.assertEqual(result['headers']['cache-control'], ['private, no-store'])
        self.assertEqual(result['headers']['x-content-type-options'], ['nosniff'])
        self.assertEqual(result['headers']['x-robots-tag'], ['noindex, nofollow, noarchive'])
        if head:
            self.assertEqual(result['body'], '')
            self.assertNotIn('content-type', result['headers'])
            self.assertNotIn('content-length', result['headers'])
        else:
            self.assertEqual(result['headers']['content-type'], ['application/json; charset=utf-8'])
            self.assertEqual(result['headers']['content-length'], [str(len(result['body'].encode()))])
            self.assertEqual(json.loads(result['body'])['data']['status'], status)
            self.assertNotRegex(result['body'], r'/workspace|/opt/|mysql:|SYNTHETIC|STATIC_TRAP|password')

    def test_01_exact_port_default_closed_ignores_static_file_and_headers(self):
        self.private(self.request('GET', '/native-search?q=%EA%B5%AC%EC%A1%B0&mode=results'), 503)

    def test_02_methods_and_original_raw_query(self):
        for method in ['POST', 'PUT', 'OPTIONS']:
            with self.subTest(method=method):
                result = self.request(method, '/native-search?q=%ff')
                self.private(result, 405)
                self.assertEqual(result['headers']['allow'], ['GET'])
        result = self.request('HEAD', '/native-search?q=a')
        self.private(result, 405, head=True)
        self.assertEqual(result['headers']['allow'], ['GET'])
        for target in ['/native-search', '/native-search?q=a&q=b', '/native-search?%71=a',
                       '/native-search?q=%ff', '/native-search?q=%', '/native-search?q=a%00b',
                       '/native-search?q=a&page=%31', '/native-search?q=a&path=/tmp',
                       '/native-search?q=' + 'a' * 4100]:
            with self.subTest(target=target[:80]):
                self.private(self.request('GET', target), 400)

    def test_03_nginx_normalization_cannot_invent_a_canonical_request(self):
        # nginx selects its normalized exact location, but SCRIPT reads original
        # REQUEST_URI and refuses raw aliases; no environment/source read occurs.
        for target in ['/%6eative-search?q=a', '/other/../native-search?q=a']:
            with self.subTest(target=target):
                self.private(self.request('GET', target), 404)

    def test_04_other_routes_keep_existing_fallback_static_health_upload_rules(self):
        for target in ['/', '/wp-json/weact/v1/search?q=a', '/native-search/', '/?view=stories']:
            with self.subTest(target=target):
                result = self.request('GET', target)
                self.assertEqual(result['status'], 200)
                self.assertEqual(result['body'], 'SYNTHETIC_WORDPRESS_FALLBACK')
        self.assertEqual(self.request('GET', '/synthetic.txt')['body'], 'SYNTHETIC_EXISTING_STATIC')
        self.assertEqual(self.request('GET', '/healthz')['status'], 200)
        self.assertEqual(self.request('GET', '/wp-content/uploads/private.jpg')['status'], 404)

    def test_05_fixed_configuration_has_no_request_selected_script_or_cache(self):
        config = (ROOT / 'docker/nginx/default.conf').read_text()
        block = config.split('location = /native-search {', 1)[1].split('\n    }', 1)[0]
        self.assertIn('fastcgi_pass wordpress:9000;', block)
        self.assertIn('fastcgi_param SCRIPT_FILENAME /workspace/scripts/search/native-search-http.php;', block)
        self.assertIn('fastcgi_param REQUEST_URI $request_uri;', block)
        self.assertIn('fastcgi_cache off;', block)
        self.assertNotIn('try_files', block)
        self.assertNotIn('$document_root', block)
        deployed = config.replace('fastcgi_pass wordpress:9000', 'fastcgi_pass weact-new-php:9000')
        self.assertNotIn('fastcgi_pass wordpress:9000', deployed)
        self.assertEqual(deployed.count('fastcgi_pass weact-new-php:9000'), 2)
