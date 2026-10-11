import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'scripts/migration/prepare_legacy_public_read_models.py'
SPEC = importlib.util.spec_from_file_location('prepare_legacy_public_read_models', SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)

PAGE_ID = 'c1f25310-f478-4e61-9bc7-e3b120f153fd'
ANIMAL_ID = 'b1f25310-f478-4e61-9bc7-e3b120f153fd'
ASSET_ID = 'a1f25310-f478-4e61-9bc7-e3b120f153fd'
IMAGE_URL = 'https://weactkorea.org/base/img/adopt/Example_00.jpg'
SOURCE_KEY = 'weact-new/animals/originals/asset-v1.jpg'
VARIANT_320 = 'weact-new/animals/derivatives/asset-v1/card_320.webp'
VARIANT_640 = 'weact-new/animals/derivatives/asset-v1/card_640.webp'


def fixtures():
    pages = {'records': [{
        'slug': 'about', 'source_url': 'https://weactkorea.org/default/weact.php',
        'title': '위액트 소개', 'summary': '소개', 'body_html': '<p>소개</p>',
        'media_urls': [], 'observed_at': '2026-10-10T00:00:00Z',
    }]}
    animal = {
        'public_id': ANIMAL_ID, 'slug': 'example', 'name': '보리', 'species_code': 'dog',
        'sex': 'female', 'neuter_status': 'neutered', 'protection_status': 'in_care', 'breed_label': '믹스', 'size_label': None,
        'birth_date': None, 'birth_precision': 'unknown', 'age_observed_months': None,
        'weight_kg': None, 'adoption_status': 'available', 'application_status': 'open',
        'adoption_application_url': 'https://example.org/apply', 'foster_application_url': None,
        'adoption_changed_at': '2026-10-10T00:00:00Z', 'is_hall_of_fame': False,
        'health_text': None, 'personality_text': None, 'care_notes': None,
        'rescue_background': None, 'rescue_date': None, 'rescue_location': None,
        'rescue_project': None, 'videos': [], 'related_contents': [],
        'publication_status': 'published',
    }
    animals = {'records': [{
        'source_key': 'board:11:248', 'source_url': 'https://weactkorea.org/base/adopt/adoptable.php?com_board_basic=read_form&com_board_idx=248&com_board_id=11',
        'animal': animal, 'gallery_urls': [IMAGE_URL],
    }]}
    media = {
        'source_url': IMAGE_URL, 'source_media_id': 92, 'asset_id': ASSET_ID,
        'asset_version': 1, 'source_object_key': SOURCE_KEY,
        'object_key_320': VARIANT_320, 'object_key_640': VARIANT_640,
        'sha256_320': 'a' * 64, 'sha256_640': 'b' * 64,
        'width_320': 320, 'height_320': 200, 'width_640': 640, 'height_640': 400,
        'alt_text': '보리 사진', 'rights_status': 'authorized',
        'rights_evidence': 'permission-record:synthetic-1', 'publication_status': 'published',
    }
    identities = {'version': 1, 'pages': [{
        'slug': 'about', 'content_id': PAGE_ID, 'source_url': pages['records'][0]['source_url'],
        'source_title': pages['records'][0]['title'], 'publication_status': 'published',
        'published_at': '2026-10-01T00:00:00Z', 'modified_at': '2026-10-10T00:00:00Z',
        'document': {'type': 'doc', 'content': []}, 'omitted_media': 0, 'omitted_links': 0,
    }], 'animals': [{
        'source_key': 'board:11:248', 'source_animal_id': 248, 'public_id': ANIMAL_ID,
        'source_url': animals['records'][0]['source_url'], 'publication_status': 'published',
        'modified_at': '2026-10-10T00:00:00Z', 'adoption_changed_at': '2026-10-10T00:00:00Z',
        'videos': [], 'related_contents': [], 'media': [media],
    }]}
    return identities, pages, animals


class LegacyPublicReadModelPreflightTests(unittest.TestCase):
 def test_emits_page_animal_media_batches_preserving_original_ids_urls_and_keys(self):
    identities, pages, animals = fixtures()
    batches, report = MODULE.prepare(identities, pages, animals)
    self.assertEqual(batches['version'], 1)
    page=batches['pages'][0]
    animal=batches['animals'][0]
    media=batches['animal_media'][0]
    self.assertEqual((page['contentId'],page['sourceUrl'],page['publicationStatus']),(PAGE_ID,pages['records'][0]['source_url'],'published'))
    self.assertEqual((animal['publicId'],animal['sourceAnimalId'],animal['sourceUrl']),(ANIMAL_ID,248,animals['records'][0]['source_url']))
    self.assertEqual(animal['protectionStatus'],'in_care')
    self.assertEqual((media['sourceObjectKey'],media['objectKey320'],media['objectKey640']),(SOURCE_KEY,VARIANT_320,VARIANT_640))
    self.assertEqual(report['status'],'ready')
    self.assertEqual(report['public_assets'],1)

 def test_requires_positive_publication_and_rights_evidence_for_every_public_asset(self):
    for field,value in [('rights_status','pending'),('rights_status','rejected'),('rights_evidence',''),('publication_status','hidden')]:
     identities,pages,animals=fixtures()
     identities['animals'][0]['media'][0][field]=value
     with self.subTest(field=field,value=value),self.assertRaises(MODULE.PreflightError): MODULE.prepare(identities,pages,animals)
    identities,pages,animals=fixtures()
    identities['animals'][0]['publication_status']='draft'
    with self.assertRaises(MODULE.PreflightError): MODULE.prepare(identities,pages,animals)

 def test_refuses_missing_duplicate_ambiguous_and_changed_identity_mappings(self):
    identities,pages,animals=fixtures()
    identities['animals'][0]['public_id']=''
    with self.assertRaises(MODULE.PreflightError): MODULE.prepare(identities,pages,animals)
    identities,pages,animals=fixtures()
    identities['pages'][0]['source_url'] += '?changed=1'
    with self.assertRaises(MODULE.PreflightError): MODULE.prepare(identities,pages,animals)
    identities,pages,animals=fixtures()
    identities['animals'][0]['media'].append(dict(identities['animals'][0]['media'][0]))
    with self.assertRaises(MODULE.PreflightError): MODULE.prepare(identities,pages,animals)
    identities,pages,animals=fixtures()
    animals['records'][0]['animal']['public_id']='c1f25310-f478-4e61-9bc7-e3b120f153fd'
    with self.assertRaises(MODULE.PreflightError): MODULE.prepare(identities,pages,animals)

 def test_reports_exact_unavailable_identity_and_asset_fields_when_map_is_missing(self):
    _,pages,animals=fixtures()
    error=MODULE.preflight(None,pages,animals)
    self.assertEqual(error.report['status'],'blocked')
    missing=error.report['missing_fields']
    for field in ['identity_map.pages.content_id','identity_map.pages.publication_status','identity_map.pages.document','identity_map.animals.source_animal_id','identity_map.animals.public_id','identity_map.animals.media.source_media_id','identity_map.animals.media.source_object_key','identity_map.animals.media.rights_evidence']:
     self.assertIn(field,missing)

 def test_reports_field_paths_for_incomplete_identity_map_records(self):
    identities,pages,animals=fixtures()
    del identities['pages'][0]['content_id']
    del identities['animals'][0]['media'][0]['source_object_key']
    error=MODULE.preflight(identities,pages,animals)
    self.assertIsInstance(error,MODULE.PreflightError)
    self.assertIn('identity_map.pages.content_id',error.report['missing_fields'])
    self.assertIn('identity_map.animals.media.source_object_key',error.report['missing_fields'])

 def test_cli_on_current_collections_fails_closed_and_prints_report_without_batch(self):
    with tempfile.TemporaryDirectory() as directory:
     path=pathlib.Path(directory)
     pages,animals=ROOT/'collection/cms-pages.json',ROOT/'collection/prepared-animals-enriched.json'
     result=subprocess.run([sys.executable,str(SCRIPT),'--pages',str(pages),'--animals',str(animals),'--identity-map',str(path/'missing-map.json')],capture_output=True,text=True)
     self.assertEqual(result.returncode,2)
     lines=result.stdout.splitlines()
     self.assertEqual(len(lines),1)
     report=json.loads(lines[0])
     self.assertEqual(report['status'],'blocked')
     self.assertIn('identity_map.animals.media.object_key_640',report['missing_fields'])


if __name__=='__main__':
 unittest.main()
