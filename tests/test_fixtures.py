"""Acceptance tests for synthetic fixtures (WK158999-4 / Cursor pane).

Does not touch .env, real DB, S3, or collection/ photos.
"""
from __future__ import annotations

import csv
import hashlib
import importlib.util
import json
import pathlib
import re
import subprocess
import sys
import unittest
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "fixtures"
GENERATE = ROOT / "scripts" / "fixtures" / "generate.py"
SEED_PHP = ROOT / "scripts" / "fixtures" / "seed.php"
SEED_MEDIA_PHP = ROOT / "scripts" / "fixtures" / "seed-media.php"
# WP-CLI image (PHP 8.2) — host may lack php; stub self-test needs no DB.
WPCLI_IMAGE = (
    "wordpress@sha256:b99fac444f68b8d41b23c6496c7c036082d86a2f6a2b669217d0987a06ef775f"
)
UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
)
SHA_RE = re.compile(r"^[0-9a-f]{64}$")
PNG_SIG = b"\x89PNG\r\n\x1a\n"

ANIMAL_SCHEMA_KEYS = {
    "public_id",
    "slug",
    "name",
    "species_code",
    "sex",
    "birth_date",
    "birth_precision",
    "age_observed_months",
    "age_observed_on",
    "weight_kg",
    "weight_measured_on",
    "protection_status",
    "adoption_status",
    "application_status",
    "publication_status",
    "is_hall_of_fame",
    "media_public_ids",
    "fixture_tab",
    "initial_active",
}

SEX = {"male", "female", "unknown"}
BIRTH_PRECISION = {"exact", "month", "year", "estimated", "unknown"}
PROTECTION = {"in_care", "deceased"}
ADOPTION = {"available", "adopted"}
APPLICATION = {"open", "under_review", "closed"}
PUBLICATION = {"draft", "published", "hidden", "archived"}
FIXTURE_TABS = {"available", "preparing", "adopted", "honorary"}

TAB_STATUS = {
    "available": ("available", "open"),
    "preparing": ("available", "under_review"),
    "adopted": ("adopted", "closed"),
    # synthetic choice only — do not infer real board adoption/protection
    "honorary": ("available", "closed"),
}


def _load(path: pathlib.Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _sha256(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _load_generator():
    spec = importlib.util.spec_from_file_location("weact_fixture_generate", GENERATE)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


class BirthCanonicalizeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.gen = _load_generator()

    def test_month_uses_first_of_month(self):
        self.assertEqual(
            self.gen.canonicalize_birth_date("2019-02-15", "month"),
            "2019-02-01",
        )

    def test_year_uses_january_first(self):
        self.assertEqual(
            self.gen.canonicalize_birth_date("2019-07-15", "year"),
            "2019-01-01",
        )

    def test_exact_and_estimated_keep_day(self):
        self.assertEqual(
            self.gen.canonicalize_birth_date("2019-02-15", "exact"),
            "2019-02-15",
        )
        self.assertEqual(
            self.gen.canonicalize_birth_date("2019-02-15", "estimated"),
            "2019-02-15",
        )

    def test_unknown_requires_null_date(self):
        self.assertIsNone(self.gen.canonicalize_birth_date(None, "unknown"))
        with self.assertRaises(ValueError):
            self.gen.canonicalize_birth_date("2019-02-15", "unknown")


class FixtureAcceptanceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.animals_path = FIXTURES / "animals.json"
        cls.manifest_path = FIXTURES / "manifest.json"
        cls.baseline_path = FIXTURES / "baseline.json"
        cls.edge_path = FIXTURES / "edge-cases.json"
        cls.images_dir = FIXTURES / "images"
        cls.sample_json = FIXTURES / "samples" / "migration-sample.json"
        cls.sample_csv = FIXTURES / "samples" / "migration-sample.csv"
        cls.sample_urls = FIXTURES / "samples" / "migration-urls.txt"
        cls.mapping_path = FIXTURES / "schema-mapping.json"

    def test_required_paths_exist(self):
        for path in (
            self.animals_path,
            self.manifest_path,
            self.baseline_path,
            self.edge_path,
            self.sample_json,
            self.sample_csv,
            self.sample_urls,
            self.mapping_path,
            GENERATE,
        ):
            self.assertTrue(path.is_file(), f"missing {path.relative_to(ROOT)}")
        self.assertTrue(self.images_dir.is_dir(), "missing fixtures/images/")

    def test_animals_tab_structure_not_publication_split(self):
        data = _load(self.animals_path)
        self.assertEqual(data.get("fixture_origin"), "synthetic")
        self.assertEqual(data.get("schema_version"), "1.0")
        animals = data["animals"]
        self.assertEqual(len(animals), 155)

        counts = data["counts"]
        self.assertEqual(counts["initial_active"], 43)
        self.assertEqual(counts["inactive"], 112)
        self.assertNotIn("published", counts)
        self.assertNotIn("non_published", counts)

        active = [a for a in animals if a["initial_active"] is True]
        inactive = [a for a in animals if a["initial_active"] is False]
        self.assertEqual(len(active), 43)
        self.assertEqual(len(inactive), 112)
        self.assertTrue(all(a["fixture_tab"] == "available" for a in active))
        self.assertTrue(all(a["fixture_tab"] != "available" for a in inactive))

        tabs = {a["fixture_tab"] for a in animals}
        self.assertEqual(tabs, FIXTURE_TABS)
        by_tab = counts.get("by_tab") or {}
        self.assertEqual(by_tab.get("honorary"), 37)

        public_ids = [a["public_id"] for a in animals]
        slugs = [a["slug"] for a in animals]
        self.assertEqual(len(public_ids), len(set(public_ids)))
        self.assertEqual(len(slugs), len(set(slugs)))

        honorary = [a for a in animals if a["fixture_tab"] == "honorary"]
        non_honorary = [a for a in animals if a["fixture_tab"] != "honorary"]
        self.assertEqual(len(honorary), 37)
        self.assertEqual(len(non_honorary), 118)
        self.assertTrue(all(a["is_hall_of_fame"] is True for a in honorary))
        self.assertTrue(all(a["is_hall_of_fame"] is False for a in non_honorary))

        for animal in animals:
            missing = ANIMAL_SCHEMA_KEYS - set(animal)
            self.assertFalse(missing, f"missing keys on {animal.get('public_id')}: {missing}")
            self.assertRegex(animal["public_id"], UUID_RE)
            self.assertIn(animal["sex"], SEX)
            self.assertIn(animal["birth_precision"], BIRTH_PRECISION)
            self.assertIn(animal["fixture_tab"], FIXTURE_TABS)
            self.assertIsInstance(animal["is_hall_of_fame"], bool)
            # general fixtures stay public+in_care; hide/death only in edge-cases
            self.assertEqual(animal["publication_status"], "published")
            self.assertEqual(animal["protection_status"], "in_care")
            expected_adopt, expected_app = TAB_STATUS[animal["fixture_tab"]]
            self.assertEqual(animal["adoption_status"], expected_adopt)
            self.assertEqual(animal["application_status"], expected_app)
            self.assertEqual(
                animal["is_hall_of_fame"],
                animal["fixture_tab"] == "honorary",
            )
            self.assertIn(animal["adoption_status"], ADOPTION)
            self.assertIn(animal["application_status"], APPLICATION)
            self.assertIn(animal["publication_status"], PUBLICATION)
            self.assertIn(animal["protection_status"], PROTECTION)

            if animal["birth_date"] is None:
                self.assertEqual(animal["birth_precision"], "unknown")
            else:
                self.assertNotEqual(animal["birth_precision"], "unknown")
                prec = animal["birth_precision"]
                day = animal["birth_date"].split("-")[2]
                if prec == "month":
                    self.assertEqual(day, "01", animal["birth_date"])
                if prec == "year":
                    self.assertTrue(animal["birth_date"].endswith("-01-01"), animal["birth_date"])
            age_m, age_on = animal["age_observed_months"], animal["age_observed_on"]
            self.assertEqual((age_m is None), (age_on is None))
            if animal["weight_kg"] is not None:
                self.assertGreater(float(animal["weight_kg"]), 0)

        claim = json.dumps(data, ensure_ascii=False)
        self.assertNotIn("실제 개체수", claim)
        self.assertNotIn("전체 개체", claim)

    def test_images_and_manifest_rights(self):
        manifest = _load(self.manifest_path)
        self.assertEqual(manifest.get("schema_version"), "1.0")
        self.assertEqual(manifest.get("fixture_origin"), "synthetic")
        self.assertIn("generation_origin", manifest)
        images = manifest["images"]
        self.assertEqual(len(images), 139)

        counts = manifest["counts"]
        self.assertEqual(counts["animals"], 155)
        self.assertEqual(counts["images"], 139)
        self.assertEqual(counts["initial_active"], 43)
        self.assertEqual(counts["inactive"], 112)
        self.assertNotIn("published", counts)
        self.assertNotIn("non_published", counts)
        self.assertEqual(set(manifest["fixture_tabs"]), FIXTURE_TABS)

        png_files = sorted(self.images_dir.glob("*.png"))
        self.assertEqual(len(png_files), 139)

        hashes = []
        public_ids = []
        for entry in images:
            self.assertRegex(entry["public_id"], UUID_RE)
            self.assertRegex(entry["sha256"], SHA_RE)
            self.assertEqual(entry["rights_status"], "self_created")
            self.assertTrue(entry.get("generation_origin"))
            path = self.images_dir / entry["filename"]
            self.assertTrue(path.is_file(), entry["filename"])
            raw = path.read_bytes()
            self.assertTrue(raw.startswith(PNG_SIG), entry["filename"])
            self.assertEqual(_sha256(path), entry["sha256"], entry["filename"])
            hashes.append(entry["sha256"])
            public_ids.append(entry["public_id"])

        self.assertEqual(len(hashes), len(set(hashes)))
        self.assertEqual(len(public_ids), len(set(public_ids)))

        animals = _load(self.animals_path)["animals"]
        known = set(public_ids)
        for animal in animals:
            for mid in animal["media_public_ids"]:
                self.assertIn(mid, known)

    def test_baseline_is_historical_tab_dom_counts(self):
        baseline = _load(self.baseline_path)
        self.assertEqual(baseline.get("kind"), "historical_observation")
        self.assertNotEqual(baseline.get("fixture_origin"), "synthetic")
        sizes = baseline["observed_page_sizes_mb"]
        self.assertAlmostEqual(sizes["main"], 1.35, places=2)
        self.assertAlmostEqual(sizes["list"], 14.36, places=2)
        self.assertAlmostEqual(sizes["detail_pucci"], 0.80, places=2)
        self.assertAlmostEqual(sizes["detail_dante"], 2.69, places=2)
        structure = baseline["observed_structure"]
        self.assertEqual(structure["unique_images"], 139)
        self.assertEqual(structure["tags_or_cards"], 155)
        self.assertEqual(structure["selected_tab_cards"], 43)
        self.assertEqual(structure["other_tab_cards"], 112)
        self.assertNotIn("shown", structure)
        self.assertNotIn("hidden", structure)
        self.assertTrue(baseline.get("disclaimer"))
        text = json.dumps(baseline, ensure_ascii=False).lower()
        self.assertIn("historical", text)
        self.assertIn("tab", text)
        # may mention publication_status only to deny that misreading
        self.assertIn("not publication_status", text)
        self.assertNotIn('fixture_origin": "synthetic', json.dumps(baseline))

    def test_edge_cases_cover_error_death_hidden_unknown(self):
        edges = _load(self.edge_path)
        self.assertEqual(edges.get("fixture_origin"), "synthetic")
        cases = edges["cases"]
        kinds = {c["kind"] for c in cases}
        for required in ("error", "deceased", "hidden", "unknown_dates", "unknown_weight"):
            self.assertIn(required, kinds)
        for case in cases:
            animal = case["animal"]
            if case["kind"] == "deceased":
                self.assertEqual(animal["protection_status"], "deceased")
                self.assertNotEqual(animal["publication_status"], "published")
            if case["kind"] == "hidden":
                self.assertEqual(animal["publication_status"], "hidden")
            if case["kind"] == "unknown_dates":
                self.assertIsNone(animal["birth_date"])
                self.assertEqual(animal["birth_precision"], "unknown")
                self.assertIsNone(animal["age_observed_months"])
            if case["kind"] == "unknown_weight":
                self.assertIsNone(animal["weight_kg"])
                self.assertIsNone(animal["weight_measured_on"])
            if case["kind"] == "error":
                self.assertTrue(case.get("issues"))
            # birth canonicalize also on edge animals when date present
            if animal.get("birth_date") and animal.get("birth_precision") == "month":
                self.assertTrue(animal["birth_date"].endswith("-01"))
            if animal.get("birth_date") and animal.get("birth_precision") == "year":
                self.assertTrue(animal["birth_date"].endswith("-01-01"))

    def test_migration_samples_size_and_units(self):
        sample = _load(self.sample_json)
        records = sample["records"]
        self.assertGreaterEqual(len(records), 20)
        self.assertLessEqual(len(records), 30)
        for record in records:
            self.assertEqual(record["schema_version"], "1.0")
            self.assertTrue(record["source_url"].startswith("https://"))
            weight = record["fields"].get("weight_label")
            if weight and record["mapped"].get("weight_kg") is not None:
                self.assertIn("kg", weight.lower())
                self.assertGreater(float(record["mapped"]["weight_kg"]), 0)

        with self.sample_csv.open(encoding="utf-8", newline="") as f:
            rows = list(csv.DictReader(f))
        self.assertGreaterEqual(len(rows), 20)
        self.assertLessEqual(len(rows), 30)
        self.assertIn("public_id", rows[0])
        self.assertIn("source_url", rows[0])

        urls = [line.strip() for line in self.sample_urls.read_text(encoding="utf-8").splitlines()
                if line.strip() and not line.strip().startswith("#")]
        self.assertGreaterEqual(len(urls), 20)
        self.assertLessEqual(len(urls), 30)
        for url in urls:
            self.assertTrue(url.startswith("https://"))

        mapping = _load(self.mapping_path)
        self.assertIn("animals", mapping)
        self.assertIn("media_assets", mapping)
        self.assertEqual(mapping["units"]["weight"], "kg")
        self.assertIn("fixture_tab", mapping["synthetic_meta"])
        self.assertIn("initial_active", mapping["synthetic_meta"])
        self.assertIn("is_hall_of_fame", mapping["animals"])
        manifest = _load(self.manifest_path)
        self.assertEqual(manifest.get("schema_version"), "1.0")
        self.assertEqual(manifest.get("domain_schema_compat"), "1.5")
        self.assertEqual(manifest.get("counts", {}).get("honorary"), 37)

    def test_seed_rerun_identical_bytes_no_dupes(self):
        before = {}
        for path in sorted(FIXTURES.rglob("*")):
            if path.is_file():
                before[path.relative_to(FIXTURES).as_posix()] = path.read_bytes()

        result = subprocess.run(
            ["python3", str(GENERATE)],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr or result.stdout)

        after = {}
        for path in sorted(FIXTURES.rglob("*")):
            if path.is_file():
                after[path.relative_to(FIXTURES).as_posix()] = path.read_bytes()

        self.assertEqual(set(before), set(after))
        for key in before:
            self.assertEqual(before[key], after[key], f"bytes changed: {key}")

        animals = json.loads(after["animals.json"])["animals"]
        ids = [a["public_id"] for a in animals]
        self.assertEqual(len(ids), len(set(ids)))
        expected_first = str(uuid.uuid5(uuid.UUID("6ba7b810-9dad-11d1-80b4-00c04fd430c8"),
                                        "weact-synthetic-animal-000"))
        self.assertEqual(animals[0]["public_id"], expected_first)


def _run_php_script(script: pathlib.Path, *args: str, env: dict | None = None) -> subprocess.CompletedProcess:
    """Run a fixtures PHP script via digest-pinned WP-CLI image (no compose/DB)."""
    cmd = [
        "docker",
        "run",
        "--rm",
        "-v",
        f"{ROOT}:/workspace:ro",
        "-w",
        "/workspace",
        "-e",
        "WEACT_ROOT=/workspace",
    ]
    for key, value in (env or {}).items():
        cmd.extend(["-e", f"{key}={value}"])
    cmd.extend([WPCLI_IMAGE, "php", f"/workspace/{script.relative_to(ROOT).as_posix()}", *args])
    return subprocess.run(cmd, capture_output=True, text=True, check=False)


def _run_seed_php(*args: str, env: dict | None = None) -> subprocess.CompletedProcess:
    return _run_php_script(SEED_PHP, *args, env=env)


class FixtureSeedPhpTests(unittest.TestCase):
    """Local seed.php gates + stub Repository (no real DB / collection / media)."""

    def test_seed_php_exists(self):
        self.assertTrue(SEED_PHP.is_file(), "missing scripts/fixtures/seed.php")
        text = SEED_PHP.read_text(encoding="utf-8")
        # wp eval-file wraps the file; declare(strict_types=1) fatals
        self.assertNotRegex(
            text,
            r"(?m)^\s*declare\s*\(\s*strict_types\s*=\s*1\s*\)\s*;",
            "seed.php must not use declare(strict_types=1) for wp eval-file",
        )

    def test_seed_selftest_create_rerun_and_gates(self):
        result = _run_seed_php("--self-test")
        self.assertEqual(
            result.returncode,
            0,
            (result.stderr or result.stdout or "seed --self-test failed")[-2000:],
        )
        out = result.stdout
        self.assertIn("SELFTEST_PASSED", out)
        self.assertIn("created=155", out)
        self.assertIn("skipped=155", out)
        self.assertIn("verified=155", out)
        self.assertIn("DRAFT_RECOVERED", out)
        # stage gates (pure PHP stub; no local/stage DB)
        self.assertIn("GATE_REJECT_PRODUCTION", out)
        self.assertIn("GATE_REJECT_LOCAL", out)
        self.assertIn("GATE_REJECT_DEMO0", out)
        self.assertIn("GATE_REJECT_SCOPE_MISSING", out)
        self.assertIn("GATE_REJECT_ALLOW_MISSING", out)
        self.assertIn("GATE_REJECT_ALLOW_OFF", out)
        self.assertIn("GATE_ACCEPT_STAGING", out)
        self.assertIn("GATE_REJECT_BAD_PREFIX", out)
        self.assertIn("GATE_ACCEPT_WP_PREFIX", out)
        self.assertIn("NO_FIXTURE_TAB_META", out)
        self.assertIn("NO_MEDIA_SEED", out)
        self.assertIn("REASON_synthetic-fixture-seed", out)
        self.assertIn("CREATE_DRAFT_AVAILABLE_CLOSED_IN_CARE", out)
        self.assertIn("HALL_OF_FAME_OK", out)
        self.assertIn("hall_of_fame_true=37", out)
        self.assertIn("hall_of_fame_false=118", out)
        self.assertIn("NO_STRICT_TYPES_DECLARE", out)
        self.assertNotIn("mysqli_connect", out)
        self.assertNotIn("PDO(", out)
        # never echo secrets
        self.assertNotRegex(out, r"(?i)(password|secret|access_key)\s*=")


class FixtureSeedMediaPhpTests(unittest.TestCase):
    """seed-media.php: 139 synthetic PNGs → Media API (stub + live gates)."""

    def test_seed_media_php_exists_without_strict_types(self):
        self.assertTrue(SEED_MEDIA_PHP.is_file(), "missing scripts/fixtures/seed-media.php")
        text = SEED_MEDIA_PHP.read_text(encoding="utf-8")
        self.assertNotRegex(
            text,
            r"(?m)^\s*declare\s*\(\s*strict_types\s*=\s*1\s*\)\s*;",
            "seed-media.php must not use declare(strict_types=1) for wp eval-file",
        )

    def test_seed_media_selftest_sample_then_plan(self):
        result = _run_php_script(SEED_MEDIA_PHP, "--self-test")
        self.assertEqual(
            result.returncode,
            0,
            (result.stderr or result.stdout or "seed-media --self-test failed")[-3000:],
        )
        out = result.stdout
        self.assertIn("SELFTEST_PASSED", out)
        self.assertIn("PLAN_LINKS=139", out)
        self.assertIn("PLAN_FALLBACK=16", out)
        self.assertIn("SAMPLE_OK", out)
        self.assertIn("IDEMPOTENT_GALLERY_SKIP", out)
        self.assertIn("NO_FOREIGN_OVERWRITE", out)
        self.assertIn("GATE_REJECT_PRODUCTION", out)
        self.assertIn("GATE_REJECT_LOCAL", out)
        self.assertIn("GATE_REJECT_DEMO0", out)
        self.assertIn("GATE_REJECT_SCOPE_MISSING", out)
        self.assertIn("GATE_REJECT_ALLOW_MISSING", out)
        self.assertIn("GATE_REJECT_ALLOW_OFF", out)
        self.assertIn("GATE_ACCEPT_STAGING", out)
        self.assertIn("GATE_REJECT_BAD_PREFIX", out)
        self.assertIn("GATE_ACCEPT_WP_PREFIX", out)
        self.assertIn("NO_COLLECTION_BYTES", out)
        self.assertIn("RETRYKEY_MANIFEST_UUID", out)
        self.assertIn("ACTOR_synthetic-fixture-media-v1", out)
        self.assertIn("RIGHTS_self_created", out)
        self.assertNotRegex(out, r"(?i)(password|secret|access_key)\s*=")


if __name__ == "__main__":
    unittest.main()
