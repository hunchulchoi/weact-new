"""WK158999-2: reproducible local WordPress + MariaDB + Nginx + MinIO stack.

Driven end-to-end through scripts/dev/up.sh. Secrets live only in the
Git-ignored .env.local; this file never prints credential values.
"""
import http.client
import json
import pathlib
import secrets as pysecrets
import subprocess
import time
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENV_FILE = ROOT / ".env.local"
UP_SH = ROOT / "scripts" / "dev" / "up.sh"
COMPOSE = ["docker", "compose", "--env-file", str(ENV_FILE),
           "-f", str(ROOT / "compose.yaml")]
LOCAL_BINDS = {"127.0.0.1", "::1", "localhost"}


def service_port(service, container_port):
    out = compose("port", service, str(container_port)).stdout.strip()
    return int(out.rsplit(":", 1)[1])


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
        ok = True
        for name in services:
            entry = states.get(name, {})
            status = entry.get("Health") or entry.get("Status") or ""
            if "healthy" not in status:
                ok = False
        if ok:
            return
        time.sleep(2)
    raise RuntimeError("Services did not become healthy: "
                       + json.dumps(service_state(), default=str))


def http_status(method, path, port, body=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
    conn.request(method, path, body=body)
    try:
        return conn.getresponse().status
    finally:
        conn.close()


def http_body(path, port):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
    conn.request("GET", path)
    try:
        response = conn.getresponse()
        return response.status, response.read().decode("utf-8", "replace")
    finally:
        conn.close()


class EnvironmentTests(unittest.TestCase):
    """Assumes scripts/dev/up.sh performs full bring-up + install."""

    @classmethod
    def setUpClass(cls):
        result = run(["bash", str(UP_SH)], check=False, cwd=ROOT, timeout=900)
        if result.returncode != 0:
            raise RuntimeError(
                "scripts/dev/up.sh failed\nstdout:\n{}\nstderr:\n{}".format(
                    result.stdout[-4000:], result.stderr[-4000:]))
        wait_healthy(["db", "wordpress", "nginx", "minio"])
        cls.http_port = service_port("nginx", 80)
        cls.s3_port = service_port("minio", 9000)

    # -- helpers ------------------------------------------------------------

    def mc(self, script, check=True):
        """Run mc inside the minio-init image; creds arrive via MC_HOST_weact."""
        return compose("run", "--rm", "-T", "--no-deps",
                       "--entrypoint", "sh", "minio-init",
                       "-c", "set -eu; " + script, check=check)

    def wp(self, *args, check=True):
        return compose("run", "--rm", "-T", "--no-deps",
                       "wpcli", *args, check=check)

    # -- tests --------------------------------------------------------------

    def test_01_only_loopback_ports_published(self):
        states = service_state()
        expected = {"db", "wordpress", "nginx", "minio"}
        self.assertTrue(expected <= set(states),
                        "missing services: " + json.dumps(states, default=str))
        for name in expected:
            entry = states[name]
            status = entry.get("Health") or entry.get("Status") or ""
            self.assertIn("healthy", status,
                          "{} not healthy: {}".format(name, status))
        published = []
        for entry in states.values():
            for pub in entry.get("Publishers") or []:
                if pub.get("PublishedPort"):
                    published.append((pub.get("URL"), pub.get("PublishedPort")))
        self.assertTrue(published, "no ports published at all")
        for host_ip, port in published:
            self.assertIn(host_ip, LOCAL_BINDS,
                          "non-loopback bind {}:{}".format(host_ip, port))

    def test_02_wordpress_served_via_nginx(self):
        status, body = http_body("/", self.http_port)
        self.assertEqual(status, 200, body[:200])
        status, body = http_body("/wp-json/", self.http_port)
        self.assertEqual(status, 200)
        payload = json.loads(body)
        self.assertIn("wp/v2", payload.get("namespaces", []))

    def test_02b_workspace_mount_and_plugin_contract_env(self):
        self.assertEqual(
            compose("exec", "-T", "wordpress", "test", "-f",
                    "/workspace/db/schema.sql").returncode, 0)
        env = compose("exec", "-T", "wordpress", "printenv",
                      "WEACT_SCHEMA_PATH").stdout.strip()
        self.assertEqual(env, "/workspace/db/schema.sql")
        cli = compose("run", "--rm", "-T", "--no-deps", "wpcli",
                      "eval", "echo getenv('WEACT_SCHEMA_PATH');")
        self.assertIn("/workspace/db/schema.sql", cli.stdout)
        port = compose("run", "--rm", "-T", "--no-deps", "wpcli",
                       "eval", "echo getenv('WEACT_HTTP_PORT');")
        self.assertRegex(port.stdout.strip(), r"^\d+$")

    def test_03_buckets_exist_and_deny_anonymous(self):
        listed = self.mc('mc ls weact/')
        for bucket in ("$S3_BUCKET_STAGING", "$S3_BUCKET_ORIGINALS",
                       "$S3_BUCKET_DERIVATIVES"):
            self.mc('mc ls "weact/{}" >/dev/null'.format(bucket))
            policy = self.mc('mc anonymous get "weact/{}"'.format(bucket))
            self.assertRegex(policy.stdout, r"(none|private)",
                             "bucket {} is not private".format(bucket))
        self.assertIn("weact-", listed.stdout)

    def test_04_anonymous_http_requests_denied(self):
        for bucket in ("weact-staging", "weact-originals", "weact-derivatives"):
            self.assertEqual(http_status("GET", "/" + bucket, self.s3_port), 403)
            self.assertEqual(http_status("PUT", "/" + bucket + "/anon.txt",
                                         self.s3_port, body=b"x"), 403)

    def test_05_storage_put_get_delete(self):
        nonce = "envtest-" + pysecrets.token_hex(8)
        script = (
            'obj="app/${{S3_BUCKET_ORIGINALS}}/env-test/{n}.txt"; '
            'printf %s "{n}" | mc pipe "$obj"; '
            'got="$(mc cat "$obj")"; [ "$got" = "{n}" ]; '
            'mc rm "$obj" >/dev/null; '
            'if mc stat "$obj" >/dev/null 2>&1; then exit 1; fi'
        ).format(n=nonce)
        self.mc(script)

    def test_06_data_survives_restart(self):
        marker = "persist-" + pysecrets.token_hex(8)
        self.mc('printf %s "{m}" | mc pipe '
                '"app/${{S3_BUCKET_ORIGINALS}}/env-test/{m}.txt"'
                .format(m=marker))
        self.wp("option", "update", "weact_env_probe", marker)
        compose("restart", "db", "minio")
        wait_healthy(["db", "minio"])
        try:
            got = self.mc('mc cat "app/${{S3_BUCKET_ORIGINALS}}/env-test/{m}.txt"'
                          .format(m=marker))
            self.assertEqual(got.stdout.strip(), marker)
            db_marker = self.wp("option", "get", "weact_env_probe")
            self.assertEqual(db_marker.stdout.strip(), marker)
        finally:
            self.mc('mc rm "app/${{S3_BUCKET_ORIGINALS}}/env-test/{m}.txt"'
                    .format(m=marker), check=False)
            self.wp("option", "delete", "weact_env_probe", check=False)

    def test_07_up_sh_is_idempotent(self):
        result = run(["bash", str(UP_SH)], check=False, cwd=ROOT, timeout=900)
        self.assertEqual(result.returncode, 0,
                         result.stdout[-2000:] + result.stderr[-2000:])
        wait_healthy(["db", "wordpress", "nginx", "minio"])
        status, _ = http_body("/wp-json/", self.http_port)
        self.assertEqual(status, 200)


if __name__ == "__main__":
    unittest.main(verbosity=2)
