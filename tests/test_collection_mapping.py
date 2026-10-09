"""Offline TDD unit tests for WEACT collection preparation and field mapping."""
import json
import pathlib
import re
import unittest
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
PREPARED_PATH = ROOT / "collection" / "prepared-animals.json"
RECORDS_PATH = ROOT / "collection" / "records.jsonl"


class CollectionMappingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # We test both the module directly and the prepared output document
        try:
            from scripts.migration import prepare_collection
            cls.prepare_collection = prepare_collection
        except ImportError:
            cls.prepare_collection = None

    def setUp(self):
        if self.prepare_collection is None:
            self.fail("scripts.migration.prepare_collection module must be importable")
        if not PREPARED_PATH.is_file():
            self.fail(f"Expected prepared document at {PREPARED_PATH}")
        with open(PREPARED_PATH, "r", encoding="utf-8") as f:
            self.doc = json.load(f)
        self.records = self.doc.get("records", [])

    def test_canonical_records_count_and_deduplication(self):
        """Must dedupe canonical animals from boards 11/20/21/13 to exactly 155 expected."""
        self.assertEqual(len(self.records), 155, "Expected exactly 155 canonical animals")

        source_keys = [r["source_key"] for r in self.records]
        self.assertEqual(len(source_keys), len(set(source_keys)), "All source_keys must be unique")

        board_counts = {"11": 0, "20": 0, "13": 0, "21": 0}
        for r in self.records:
            m = re.match(r"^board:(11|20|21|13):(\d+)$", r["source_key"])
            self.assertIsNotNone(m, f"Invalid source_key format: {r['source_key']}")
            board_counts[m.group(1)] += 1

        # Board distributions matching public site harvest
        self.assertEqual(board_counts["11"], 43, "Board 11 (입양가능) must have 43 records")
        self.assertEqual(board_counts["20"], 29, "Board 20 (입양준비중) must have 29 records")
        self.assertEqual(board_counts["13"], 77, "Board 13 (입양완료) must have 77 records")
        self.assertEqual(board_counts["21"], 6, "Board 21 (명예의 전당) must have 6 records")

        # Non-animal empty shells (idx 193, 235) must be excluded
        self.assertNotIn("board:11:193", source_keys)
        self.assertNotIn("board:11:235", source_keys)

    def test_deterministic_identities(self):
        """Public IDs must be deterministic UUIDv5 and slugs must be source-board-id."""
        uuids = set()
        slugs = set()

        uuid5_pattern = re.compile(
            r"^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$"
        )
        slug_pattern = re.compile(r"^board-(11|20|21|13)-[1-9][0-9]*$")

        for r in self.records:
            animal = r["animal"]
            pid = animal["public_id"]
            slug = animal["slug"]

            self.assertRegex(pid, uuid5_pattern, f"Invalid UUIDv5 format: {pid}")
            self.assertRegex(slug, slug_pattern, f"Invalid slug pattern: {slug}")

            # Slug matches board and index from source_key
            expected_slug = r["source_key"].replace(":", "-")
            self.assertEqual(slug, expected_slug, f"Slug must match source identity: {slug}")

            uuids.add(pid)
            slugs.add(slug)

        self.assertEqual(len(uuids), 155, "All public IDs must be unique")
        self.assertEqual(len(slugs), 155, "All slugs must be unique")

    def test_board_state_axes_mapping(self):
        """Board state axes mapping contracts for 11, 20, 13, 21."""
        for r in self.records:
            animal = r["animal"]
            m = re.match(r"^board:(11|20|21|13):", r["source_key"])
            board = m.group(1)

            if board == "11":
                self.assertEqual(animal["adoption_status"], "available")
                if animal["application_status"] == "open":
                    self.assertIsNotNone(animal["adoption_application_url"])
                    self.assertTrue(animal["adoption_application_url"].startswith("https://"))
                else:
                    self.assertEqual(animal["application_status"], "closed")
                self.assertFalse(animal["is_hall_of_fame"])
            elif board == "20":
                self.assertEqual(animal["adoption_status"], "available")
                self.assertEqual(animal["application_status"], "closed")
                self.assertFalse(animal["is_hall_of_fame"])
            elif board == "13":
                self.assertEqual(animal["adoption_status"], "adopted")
                self.assertEqual(animal["application_status"], "closed")
                self.assertFalse(animal["is_hall_of_fame"])
            elif board == "21":
                self.assertEqual(animal["adoption_status"], "available", "Board 21 adoption available default")
                self.assertEqual(animal["application_status"], "closed", "Board 21 application closed default")
                self.assertTrue(animal["is_hall_of_fame"], "Board 21 must have is_hall_of_fame True")
                self.assertEqual(animal["protection_status"], "in_care", "Board 21 never infers death")

    def test_operational_defaults_and_narratives(self):
        """Protection in_care import default with warning, publication published, no invented text."""
        for r in self.records:
            animal = r["animal"]
            self.assertEqual(animal["protection_status"], "in_care", "Operational default in_care")
            self.assertEqual(animal["publication_status"], "published", "Expose requested facts")

            # Warning for missing source protection observation
            notes = r.get("mapping_notes", [])
            self.assertTrue(
                any("protection_status" in n.lower() or "보호상태" in n for n in notes),
                f"Expected protection warning note in {r['source_key']}"
            )

            # Never invent unknown narratives
            self.assertIsNone(animal.get("health_text"))
            self.assertIsNone(animal.get("personality_text"))
            self.assertIsNone(animal.get("care_notes"))
            self.assertIsNone(animal.get("rescue_background"))

    def test_species_mapping(self):
        """Explicit species rabbit/cat/goat; mixes/dog labels dog with mapping note."""
        species_counts = {"dog": 0, "cat": 0, "rabbit": 0, "goat": 0}

        for r in self.records:
            animal = r["animal"]
            sp = animal["species_code"]
            self.assertIn(sp, species_counts, f"Unsupported species {sp} in {r['source_key']}")
            species_counts[sp] += 1

            notes = r.get("mapping_notes", [])
            if sp == "dog":
                self.assertTrue(
                    any("dog" in n.lower() or "개" in n for n in notes),
                    f"Expected dog mapping note for {r['source_key']}"
                )
            elif sp in ("rabbit", "cat", "goat"):
                self.assertTrue(
                    any(sp in n.lower() for n in notes),
                    f"Expected {sp} mapping note for {r['source_key']}"
                )

        self.assertEqual(species_counts["rabbit"], 12, "Expected 12 rabbits")
        self.assertEqual(species_counts["cat"], 3, "Expected 3 cats")
        self.assertEqual(species_counts["goat"], 1, "Expected 1 goat")
        self.assertEqual(species_counts["dog"], 139, "Expected 139 dogs")

    def test_date_precision(self):
        """Date precision exact/month/year only valid components, unknown null."""
        for r in self.records:
            animal = r["animal"]
            b_date = animal.get("birth_date")
            prec = animal.get("birth_precision")

            self.assertIn(prec, ("exact", "month", "year", "unknown"))
            if prec == "exact":
                self.assertIsNotNone(b_date)
                self.assertRegex(b_date, r"^\d{4}-\d{2}-\d{2}$")
            elif prec == "month":
                self.assertIsNotNone(b_date)
                self.assertTrue(b_date.endswith("-01"))
            elif prec == "year":
                self.assertIsNotNone(b_date)
                self.assertTrue(b_date.endswith("-01-01"))
            elif prec == "unknown":
                self.assertIsNone(b_date, "Unknown birthday must have null birth_date")

    def test_gallery_adopt_photos_no_ui_icons(self):
        """Gallery URLs retain only /base/img/adopt/ photos without UI icons, unique per record."""
        ui_icon_patterns = [r"\.svg$", r"\.gif$", r"Burger", r"arrow", r"logo", r"icon_"]

        for r in self.records:
            urls = r.get("gallery_urls", [])
            self.assertIsInstance(urls, list)
            self.assertGreater(len(urls), 0, f"Animal {r['source_key']} should have photos")
            self.assertEqual(len(urls), len(set(urls)), f"Duplicate photos in {r['source_key']}")

            for u in urls:
                self.assertTrue(
                    u.startswith("https://weactkorea.org/base/img/adopt/"),
                    f"Invalid photo path: {u}"
                )
                for pattern in ui_icon_patterns:
                    self.assertIsNone(
                        re.search(pattern, u, re.I),
                        f"UI icon leaked into gallery: {u}"
                    )

    def test_retained_observations_and_structure(self):
        """Output records must retain observation, raw fields, source URL, date, notes."""
        required_keys = {"source_system", "source_key", "source_url", "animal", "observation", "gallery_urls", "mapping_notes"}

        for r in self.records:
            self.assertTrue(required_keys.issubset(set(r.keys())))
            obs = r["observation"]
            self.assertEqual(obs["source_system"], "weact_public")
            self.assertEqual(obs["source_key"], r["source_key"])
            self.assertEqual(obs["status"], "ok")
            self.assertEqual(obs["page_kind"], "animal")
            self.assertIn("fields", obs)
            self.assertIn("raw_name", obs["fields"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
