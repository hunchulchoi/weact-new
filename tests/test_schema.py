"""Execute the candidate DDL in an isolated, disposable MariaDB container."""
import pathlib
import subprocess
import time
import unittest
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "mariadb@sha256:70cc072b29b4a89ae07abb2d4da2c64678a7f2dfe092751bb51c87d67dc1338b"


class SchemaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.container = "weact-ddl-" + uuid.uuid4().hex[:10]
        subprocess.run(["docker", "run", "-d", "--name", cls.container,
                        "--network", "none", "--tmpfs", "/var/lib/mysql:rw",
                        "-e", "MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1", IMAGE],
                       check=True, capture_output=True, text=True)
        cls.addClassCleanup(lambda: subprocess.run(
            ["docker", "rm", "-f", cls.container], capture_output=True))
        for _ in range(60):
            result = cls.query("SELECT 1", database=False)
            if result.returncode == 0:
                break
            time.sleep(0.5)
        else:
            raise RuntimeError("Isolated MariaDB did not become ready")
        cls.ddl = (ROOT / "db/schema.sql").read_text()

    @classmethod
    def query(cls, sql, database=True):
        command = ["docker", "exec", "-i", cls.container, "mariadb", "-uroot", "-h127.0.0.1",
                   "--batch", "--skip-column-names", "--default-character-set=utf8mb4"]
        if database:
            command.append("weact_design_test")
        return subprocess.run(command, input="SET time_zone='+00:00';\n" + sql,
                              text=True, capture_output=True)

    def ok(self, sql):
        result = self.query(sql)
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout.strip()

    def rejected(self, sql, error):
        result = self.query(sql)
        self.assertNotEqual(result.returncode, 0, "Invalid write was accepted")
        self.assertIn(error, result.stderr)

    def setUp(self):
        result = self.query("DROP DATABASE IF EXISTS weact_design_test; "
                            "CREATE DATABASE weact_design_test CHARACTER SET utf8mb4 "
                            "COLLATE utf8mb4_unicode_ci;", database=False)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.ok(self.ddl)
        self.ok("INSERT INTO species(code,label_ko) VALUES ('dog','개'); "
                "INSERT INTO animals(public_id,slug,name,species_id) "
                "VALUES ('animal-one','one','테스트',1);")

    def test_species_extensible_and_unknown_values_nullable(self):
        self.ok("INSERT INTO species(code,label_ko) VALUES ('goat','염소'); "
                "INSERT INTO animals(public_id,slug,name,species_id) "
                "VALUES ('animal-two','two','새 종류',2);")
        self.assertEqual(self.ok("SELECT COUNT(*) FROM animals WHERE weight_kg IS NULL "
                                 "AND birth_date IS NULL"), "2")

    def test_state_axes_and_deceased_publication_guard(self):
        self.ok("UPDATE animals SET publication_status='published', "
                "adoption_status='adopted', application_status='closed' WHERE id=1")
        self.rejected("UPDATE animals SET protection_status='deceased' WHERE id=1",
                      "CONSTRAINT")
        self.ok("UPDATE animals SET protection_status='deceased', "
                "publication_status='hidden' WHERE id=1")

    def test_invalid_state_weight_and_birth_precision(self):
        self.rejected("UPDATE animals SET adoption_status='in_review' WHERE id=1", "CONSTRAINT")
        self.rejected("UPDATE animals SET weight_kg=-1 WHERE id=1", "CONSTRAINT")
        self.rejected("UPDATE animals SET birth_precision='exact' WHERE id=1", "CONSTRAINT")
        self.ok("UPDATE animals SET birth_date='2020-01-01', birth_precision='year' WHERE id=1")

    def test_foreign_keys_and_unique_public_identifiers(self):
        self.rejected("UPDATE animals SET species_id=999 WHERE id=1", "foreign key")
        self.rejected("INSERT INTO animals(public_id,slug,name,species_id) "
                      "VALUES ('animal-one','other','중복',1)", "Duplicate entry")

    def create_asset(self):
        self.ok("INSERT INTO media_assets(public_id,original_key,original_sha256,mime_type, "
                "byte_size,width_px,height_px,rights_status) VALUES "
                "('asset-one','originals/asset-one/v1/source.jpg',REPEAT('a',64), "
                "'image/jpeg',1000,100,100,'pending');")

    def test_no_unknown_rights_or_originals_published_as_derivatives(self):
        self.create_asset()
        self.rejected("UPDATE media_assets SET rights_status='copied' WHERE id=1", "CONSTRAINT")
        self.rejected("INSERT INTO media_variants(asset_id,variant,version,object_key, "
                      "mime_type,byte_size,width_px,height_px,sha256) VALUES "
                      "(1,'original',1,'public/source.jpg','image/jpeg',1000,100,100,REPEAT('a',64))",
                      "CONSTRAINT")

    def test_variant_retry_and_gallery_order_unique(self):
        self.create_asset()
        insert = ("INSERT INTO media_variants(asset_id,variant,version,object_key,mime_type,"
                  "byte_size,width_px,height_px,sha256) VALUES "
                  "(1,'card_320',1,'derivatives/asset-one/v1/card_320.webp',"
                  "'image/webp',500,100,100,REPEAT('b',64))")
        self.ok(insert)
        self.rejected(insert, "Duplicate entry")
        self.ok("INSERT INTO animal_media(animal_id,asset_id,position,alt_text) "
                "VALUES (1,1,0,'테스트 개체')")
        self.rejected("INSERT INTO animal_media(animal_id,asset_id,position) VALUES (1,1,1)",
                      "Duplicate entry")
        self.rejected("DELETE FROM media_assets WHERE id=1", "foreign key")

    def test_upload_staging_and_processing_idempotency(self):
        self.create_asset()
        self.ok("INSERT INTO upload_sessions(public_id,staging_key,expected_bytes,expected_mime,"
                "expires_at,idempotency_key) VALUES ('upload-one','staging/upload-one/input',"
                "1000,'image/jpeg','2030-01-01','request-one')")
        self.rejected("UPDATE upload_sessions SET expected_bytes=0 WHERE id=1", "CONSTRAINT")
        self.ok("INSERT INTO media_jobs(asset_id,asset_version,pipeline_version,idempotency_key) "
                "VALUES (1,1,'webp-v1','asset-one-v1-webp-v1')")
        self.rejected("INSERT INTO media_jobs(asset_id,asset_version,pipeline_version,"
                      "idempotency_key) VALUES (1,1,'webp-v1','different-key')", "Duplicate entry")

    def test_source_identity_and_redirect_query_preserved(self):
        self.ok("INSERT INTO source_records(source_system,source_key,source_url,observed_at,"
                "entity_kind,animal_id) VALUES ('weact_public','board:11:596',"
                "'https://weactkorea.org/base/adopt/adoptable.php?com_board_id=11&com_board_idx=596',"
                "'2026-10-08','animal',1)")
        self.rejected("INSERT INTO source_records(source_system,source_key,source_url,observed_at,"
                      "entity_kind) VALUES ('weact_public','board:11:596','https://weactkorea.org/',"
                      "'2026-10-08','animal')", "Duplicate entry")
        self.ok("INSERT INTO redirects(source_host,source_path,source_query,target_path,http_status) "
                "VALUES ('weactkorea.org','/base/adopt/adoptable.php',"
                "'com_board_id=11&com_board_idx=596','/animals/one',301)")
        self.rejected("UPDATE redirects SET target_path='https://evil.example/'", "CONSTRAINT")

    def test_optimistic_version_and_state_history(self):
        self.assertEqual(self.ok("UPDATE animals SET version=version+1,adoption_status='adopted' "
                                 "WHERE id=1 AND version=1; SELECT ROW_COUNT();"), "1")
        self.assertEqual(self.ok("UPDATE animals SET name='stale' WHERE id=1 AND version=1; "
                                 "SELECT ROW_COUNT();"), "0")
        self.ok("INSERT INTO animal_state_events(animal_id,axis,old_value,new_value,actor_ref,"
                "reason,occurred_at) VALUES (1,'adoption','available','adopted',"
                "'local-admin','합성 테스트','2026-10-08 12:00:00')")
        self.rejected("UPDATE animal_state_events SET axis='whatever'", "CONSTRAINT")


if __name__ == '__main__':
    unittest.main(verbosity=2)
