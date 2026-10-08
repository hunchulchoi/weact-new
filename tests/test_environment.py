"""WK158999-2 stage environment contract.

wordpress/nginx/wpcli only — local db/minio/minio-init removed.
wordpress talks to the stage MariaDB (weactnew_ prefix, scope weact-new)
and the existing private stage S3 bucket (key prefix weact-new/).
Read-only checks only: no remote writes, restarts, or deletions.
Secret values are never printed.
"""
import http.client
import json
import pathlib
import subprocess
import time
import unittest
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
ENV_RUNTIME = ROOT / ".env.runtime"
UP_SH = ROOT / "scripts" / "dev" / "up.sh"
COMPOSE = ["docker", "compose",
           "--env-file", str(ENV), "--env-file", str(ENV_RUNTIME),
           "-f", str(ROOT / "compose.yaml")]
LOCAL_BINDS = {"127.0.0.1", "::1", "localhost"}
STAGE_DB_HOST = "stage.devfor.link"
EXPECTED_SERVICES = {"wordpress", "nginx"}


def env_value(key):
    for path in (ENV_RUNTIME, ENV):
        if not path.exists():
            continue
        for line in path.read_text().splitlines():
            if line.startswith(key + "="):
                return line.split("=", 1)[1].strip()
    return None


def run(args, check=True, timeout=300, **kwargs):
    return subprocess.run(args, check=check, capture_output=True, text=True,
                          timeout=timeout, **kwargs)


def compose(*args, check=True):
    return run(COMPOSE + list(args), check=check)


def service_state():
    result = compose("ps", "--format", "json")
    try:
        entries = json.loads(result.stdout)
    except json.JSONDecodeError:
        entries = [json.loads(line) for line in result.stdout.splitlines()
                   if line.strip()]
    if isinstance(entries, dict):
        entries = [entries]
    return {e.get("Service") or e.get("Name"): e for e in entries}


def wait_healthy(services, timeout=120):
    deadline = time.time() + timeout
    while time.time() < deadline:
        states = service_state()
        if all("healthy" in (states.get(n, {}).get("Health")
                             or states.get(n, {}).get("Status") or "")
               for n in services):
            return
        time.sleep(2)
    raise RuntimeError("services not healthy: "
                       + json.dumps({k: v.get("Status") for k, v in
                                     service_state().items()}))


def request(path, host="127.0.0.1", port=80, scheme="http"):
    cls = http.client.HTTPSConnection if scheme == "https" else http.client.HTTPConnection
    conn = cls(host, port, timeout=15)
    conn.request("GET", path)
    try:
        resp = conn.getresponse()
        return resp.status, dict(resp.getheaders()), resp.read()
    finally:
        conn.close()


class StageEnvironmentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        result = run(["bash", str(UP_SH)], check=False, cwd=ROOT, timeout=900)
        if result.returncode != 0:
            raise RuntimeError(
                "scripts/dev/up.sh failed\nstdout:\n{}\nstderr:\n{}".format(
                    result.stdout[-4000:], result.stderr[-4000:]))
        wait_healthy(sorted(EXPECTED_SERVICES))
        cls.port = int(compose("port", "nginx", "80")
                       .stdout.strip().rsplit(":", 1)[1])

    def wp(self, *args, check=True):
        return compose("run", "--rm", "-T", "--no-deps", "wpcli",
                       *args, check=check)

    def test_01_only_app_services_no_local_datastores(self):
        states = service_state()
        running = set(states)
        self.assertEqual(running, EXPECTED_SERVICES,
                         "unexpected services: {}".format(sorted(running)))
        for name in EXPECTED_SERVICES:
            status = (states[name].get("Health") or states[name].get("Status") or "")
            self.assertIn("healthy", status, name)
        for forbidden in ("db", "minio", "minio-init"):
            self.assertNotIn(forbidden, running)
        published = []
        for entry in states.values():
            for pub in entry.get("Publishers") or []:
                if pub.get("PublishedPort"):
                    published.append((pub.get("URL"), pub.get("PublishedPort")))
        self.assertTrue(published)
        for host_ip, port in published:
            self.assertIn(host_ip, LOCAL_BINDS,
                          "non-loopback bind :{}".format(port))
        ps = run(["docker", "ps", "--format", "{{.Names}}"])
        for name in ps.stdout.split():
            if name.startswith("weact"):
                self.assertNotRegex(name, r"(db|minio)",
                                    "local datastore container running: weact-*")

    def test_02_nginx_serves_app_200(self):
        status, headers, _ = request("/", port=self.port)
        self.assertEqual(status, 200)
        self.assertIn("text/html", headers.get("Content-Type", ""))

    def test_03_db_host_is_stage_and_connectable(self):
        host = self.wp("eval", "echo DB_HOST;").stdout.strip()
        self.assertIn(STAGE_DB_HOST, host,
                      "WORDPRESS_DB_HOST is not the stage host")
        probe = self.wp("db", "query", "SELECT 1", check=False)
        self.assertEqual(probe.returncode, 0,
                         "stage DB connection failed")

    def test_04_existing_stage_bucket_anonymous_denied(self):
        endpoint = env_value("S3_ENDPOINT")
        bucket = env_value("S3_BUCKET")
        self.assertTrue(endpoint, "S3_ENDPOINT missing from .env")
        self.assertTrue(bucket, "S3_BUCKET missing from .env")
        url = urllib.parse.urlparse(
            endpoint if "://" in endpoint else "http://" + endpoint)
        port = url.port or (443 if url.scheme == "https" else 80)
        status, _, _ = request("/" + bucket, host=url.hostname, port=port,
                               scheme=url.scheme)
        self.assertEqual(status, 403,
                         "anonymous bucket access not denied (HTTP {})".format(status))

    def test_05_wp_env_prefix_and_data_scope(self):
        out = self.wp(
            "eval",
            "echo wp_get_environment_type().'|'.$GLOBALS['table_prefix']"
            ".'|'.getenv('WEACT_DATA_SCOPE');").stdout.strip()
        self.assertEqual(out, "staging|weactnew_|weact-new")

    def test_06_up_sh_is_idempotent(self):
        result = run(["bash", str(UP_SH)], check=False, cwd=ROOT, timeout=900)
        self.assertEqual(result.returncode, 0,
                         result.stdout[-2000:] + result.stderr[-2000:])
        wait_healthy(sorted(EXPECTED_SERVICES))
        status, _, _ = request("/", port=self.port)
        self.assertEqual(status, 200)

    def test_07_php_supports_twenty_mib_image_upload(self):
        result = compose('exec', '-T', 'wordpress', 'php', '-r',
                         'echo json_encode([ini_get("upload_max_filesize"),ini_get("post_max_size")]);')
        self.assertEqual(json.loads(result.stdout), ['20M', '22M'])


if __name__ == "__main__":
    unittest.main(verbosity=2)
