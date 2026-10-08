"""Execute DDL in uniquely prefixed stage tables; never start a local database."""
import pathlib
import re
import unittest
import uuid
from stage_helpers import StageDatabase

ROOT = pathlib.Path(__file__).resolve().parents[1]


class SchemaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.connection = StageDatabase(ROOT)
        cls.ddl = (ROOT / "db/schema.sql").read_text()
        cls.tables = re.findall(r'CREATE TABLE ([a-z_]+)', cls.ddl)

    @classmethod
    def query(cls, sql):
        table_names = '|'.join(sorted(cls.tables, key=len, reverse=True))
        sql = re.sub(r'\b(CREATE TABLE|REFERENCES|INSERT INTO|UPDATE|FROM|JOIN|ALTER TABLE|DROP TABLE)\s+(' + table_names + r')\b',
                     lambda m: m[1] + ' ' + cls.prefix + m[2], sql, flags=re.I)
        sql = re.sub(r'\bCONSTRAINT ([a-z_]+)', lambda m: 'CONSTRAINT ' + cls.prefix + m[1], sql)
        return cls.connection.query(sql)

    def ok(self, sql):
        result = self.query(sql)
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout.strip()

    def rejected(self, sql, error):
        result = self.query(sql)
        self.assertNotEqual(result.returncode, 0, "Invalid write was accepted")
        self.assertIn(error, result.stderr)

    def setUp(self):
        type(self).prefix = "weactnew_test_" + uuid.uuid4().hex[:10] + "_"
        prefix = self.prefix
        cleanup = '\n'.join('DROP TABLE IF EXISTS ' + prefix + table + ';' for table in reversed(self.tables))
        self.addCleanup(lambda: self.assertEqual(self.connection.query(cleanup).returncode, 0, 'Own test table cleanup failed'))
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

    def test_honorary_category_is_boolean_and_independent(self):
        self.assertEqual(self.ok("SELECT is_hall_of_fame FROM animals WHERE id=1"), "0")
        self.ok("UPDATE animals SET is_hall_of_fame=1 WHERE id=1")
        self.assertEqual(self.ok("SELECT CONCAT(adoption_status,':',protection_status) FROM animals WHERE id=1"), "available:in_care")
        self.rejected("UPDATE animals SET is_hall_of_fame=2 WHERE id=1", "CONSTRAINT")
        self.rejected("UPDATE animals SET is_hall_of_fame=NULL WHERE id=1", "cannot be null")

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
        self.rejected("UPDATE upload_sessions SET owner_animal_id=999 WHERE id=1", "foreign key")
        self.ok("UPDATE upload_sessions SET owner_animal_id=1,linked_at='2026-10-09 00:00:00' WHERE id=1")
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
