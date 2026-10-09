"""Offline mapper edge cases; never rewrite the staged collection snapshot."""
import hashlib
import json
from pathlib import Path
import re
import unittest

from scripts.migration import prepare_collection as mapper


ROOT = Path(__file__).resolve().parents[1]
FROZEN_SHA256 = "30fc066ae3cb3cfe0420c5349588029a71111bf024629bbfee7298bdfd33cd25"


class CollectionMappingEdgesTests(unittest.TestCase):
    def test_invalid_explicit_month_does_not_fall_back_to_year(self):
        for label in ("2024년 13월 01일", "2024년 00월 01일", "2024년 13월", "2024년 00월"):
            with self.subTest(label=label):
                notes = []
                self.assertEqual(mapper.parse_birth_date(label, notes), (None, "unknown"))
                self.assertTrue(any("Invalid calendar date" in note for note in notes))

    def test_negative_neuter_label_precedes_completed_substring(self):
        self.assertEqual(mapper.parse_neuter_status("미완료"), "intact")
        self.assertEqual(mapper.parse_neuter_status("중성화 미완료"), "intact")
        self.assertEqual(mapper.parse_neuter_status("완료"), "neutered")

    def test_birth_cutoff_is_fixed_to_collection_date(self):
        self.assertEqual(mapper.MAX_OBSERVED_DATE.isoformat(), "2026-10-09")
        for label, expected in (
            ("2026년 10월 09일", ("2026-10-09", "exact")),
            ("2026년 10월 10일", (None, "unknown")),
            ("2026년 11월", (None, "unknown")),
            ("2027년", (None, "unknown")),
            ("2024년", ("2024-01-01", "year")),
            ("2024년 02월 30일", (None, "unknown")),
        ):
            with self.subTest(label=label):
                self.assertEqual(mapper.parse_birth_date(label), expected)

    def test_three_explicit_species_weight_labels(self):
        for weight_label, expected in (("토끼", "rabbit"), ("소형묘(2.7kg)", "cat"), ("염소", "goat")):
            with self.subTest(weight_label=weight_label):
                species, breed, notes = mapper.map_species_and_breed(None, weight_label)
                self.assertEqual(species, expected)
                self.assertIsNone(breed)
                self.assertTrue(any(expected in note for note in notes))

    def test_explicit_canine_weight_supports_dog_without_invented_breed(self):
        for weight_label in ("소형견(4kg)", "중형견 (17kg)", "대형견(25kg)", "성장중인 강아지(1kg)"):
            with self.subTest(weight_label=weight_label):
                species, breed, notes = mapper.map_species_and_breed(None, weight_label)
                self.assertEqual((species, breed), ("dog", None))
                self.assertTrue(any("dog" in note for note in notes))

    def test_unsupported_biological_labels_are_not_dog_breeds(self):
        for label in ("햄스터", "말", "거북이", "기니피그", "알 수 없는 종"):
            with self.subTest(label=label):
                species, breed, notes = mapper.map_species_and_breed(label, "2kg")
                self.assertEqual((species, breed), ("unknown", None))
                self.assertTrue(any(label in note and "unknown" in note for note in notes))

    def test_frozen_155_records_match_in_memory_without_snapshot_write(self):
        frozen_path = ROOT / "collection" / "prepared-animals.json"
        before = frozen_path.read_bytes()
        self.assertEqual(hashlib.sha256(before).hexdigest(), FROZEN_SHA256)
        frozen = json.loads(before)
        self.assertEqual(len(frozen["records"]), 155)
        # Use the exact captured observations, preserving IDs, notes and all fields.
        calculated = [mapper.prepare_animal_record(record["observation"]) for record in frozen["records"]]
        self.assertEqual(calculated, frozen["records"])
        # Independently read the current source stream and build the complete
        # document in memory. Do not invoke the mapper's file-writing entry point.
        canonical = {}
        for line in (ROOT / "collection" / "records.jsonl").read_text().splitlines():
            if not line.strip():
                continue
            observation = json.loads(line)
            name = (observation.get("fields") or {}).get("raw_name")
            key = observation.get("source_key", "")
            if (observation.get("page_kind") == "animal" and isinstance(name, str) and name.strip()
                    and re.fullmatch(r"board:(11|20|21|13):[1-9][0-9]*", key)):
                canonical.setdefault(key, observation)
        ordered = sorted(canonical.values(), key=lambda record: tuple(map(int, record["source_key"].split(":")[1:])))
        document = {
            "schema_version": "1.0", "fixture_origin": "collected",
            "generated_at": max(record["fetched_at"] for record in ordered),
            "total_records": len(ordered),
            "records": [mapper.prepare_animal_record(record) for record in ordered],
        }
        self.assertEqual(document, frozen)
        serialized = (json.dumps(document, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
        self.assertEqual(serialized, before)
        self.assertEqual(frozen_path.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
