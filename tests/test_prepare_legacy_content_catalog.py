import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'scripts/migration/prepare_legacy_content_catalog.py'
SPEC = importlib.util.spec_from_file_location('prepare_legacy_content_catalog', SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)

UUID = 'c1f25310-f478-4e61-9bc7-e3b120f153fd'
URL = 'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=19'
MEDIA_KEY = 'cms/originals/91/legacy-source.jpg'


def inputs():
    collection = {'records': [{
        'source_url': URL, 'title': '기사 제목', 'kind': 'story', 'summary': '요약',
        'body_html': '<p>본문</p>', 'published_at': None, 'media_urls': [],
    }]}
    identities = {'version': 1, 'records': [{
        'public_id': UUID, 'post_id': 812, 'source_url': URL, 'source_title': '기사 제목',
        'slug': 'article', 'source_status': 'publish', 'rights_status': 'authorized',
        'modified_at': '2026-10-08T22:21:20.314596+00:00',
        'media_references': [{
            'attachment_id': 91, 'uuid': 'b2607a80-41aa-4f00-a6f5-9d9dc864c972',
            'rights_status': 'self_created', 'original_key': MEDIA_KEY,
            'variants': {'card_320': 'cms/derivatives/91/card_320.webp'},
        }],
    }]}
    return identities, collection


class LegacyContentCatalogPreflightTests(unittest.TestCase):
 def test_joins_by_board_idx_preserving_uuid_urls_dates_and_media_keys(self):
    identities, collection = inputs()
    batch, report = MODULE.prepare(identities, collection)
    item = batch['records'][0]
    self.assertEqual(batch['version'],1)
    self.assertEqual(item, {
        'publicId': UUID, 'sourcePostId': 812, 'sourceUrl': URL, 'slug': 'article',
        'kind': 'story', 'category': 'press', 'sourceStatus': 'publish',
        'publicationStatus': 'published', 'publishedAt': None,
        'modifiedAt': '2026-10-08T22:21:20.314596+00:00', 'title': '기사 제목',
        'summary': '요약', 'bodyHtml': '<p>본문</p>',
        'mediaReferences': identities['records'][0]['media_references'],
    })
    self.assertEqual(item['publicId'].encode(),UUID.encode())
    self.assertEqual(item['mediaReferences'][0]['original_key'].encode(),MEDIA_KEY.encode())
    self.assertEqual(report,{'type':'validation_report','collection_records': 1, 'identity_records': 1, 'mapped_records': 1, 'native_draft_records':0, 'categories': {'press': 1}})


 def test_refuses_invalid_or_unapproved_identity_fields(self):
  patches=[
   {'public_id': 'wp:812'}, {'post_id': 0}, {'source_url': URL + '&extra=1'},
   {'source_title': '다른 제목'}, {'source_status': 'unknown'}, {'rights_status': 'pending'},
   {'media_references': [{'rights_status': 'unknown', 'original_key': MEDIA_KEY}]},
   {'media_references': [{'rights_status': 'authorized', 'original_key': ''}]},
  ]
  for patch in patches:
    identities, collection = inputs()
    identities['records'][0].update(patch)
    with self.subTest(patch=patch),self.assertRaises(ValueError): MODULE.prepare(identities, collection)


 def test_preserves_unapproved_media_references_without_granting_article_or_media_publication(self):
    identities, collection = inputs()
    identities['records'][0]['media_references'] = [
        {'rights_status': 'pending', 'original_key': MEDIA_KEY},
        {'rights_status': 'rejected', 'original_key': 'cms/originals/92/legacy-source.jpg'},
    ]
    batch, _report = MODULE.prepare(identities, collection)
    item = batch['records'][0]
    self.assertEqual(item['publicationStatus'], 'published')
    self.assertEqual(item['mediaReferences'], identities['records'][0]['media_references'])


 def test_refuses_duplicate_missing_ambiguous_or_unmapped_records(self):
    identities, collection = inputs()
    identities['records'].append(dict(identities['records'][0], public_id='d1f25310-f478-4e61-9bc7-e3b120f153fd'))
    with self.assertRaises(ValueError): MODULE.prepare(identities, collection)
    identities, collection = inputs()
    other_url=URL.replace('idx=70','idx=71')
    identities['records'].append({**identities['records'][0],'post_id':813,'source_url':other_url,'public_id':UUID})
    collection['records'].append({**collection['records'][0],'source_url':other_url,'title':'다른 기사'})
    identities['records'][1]['source_title']='다른 기사'
    with self.assertRaises(ValueError): MODULE.prepare(identities, collection)
    identities, collection = inputs()
    collection['records'].append(dict(collection['records'][0]))
    with self.assertRaises(ValueError): MODULE.prepare(identities, collection)
    identities, collection = inputs()
    identities['records'][0]['source_url'] = URL.replace('idx=70', 'idx=71')
    with self.assertRaises(ValueError): MODULE.prepare(identities, collection)
    identities, collection = inputs()
    identities['records'].append({**identities['records'][0], 'public_id': 'd1f25310-f478-4e61-9bc7-e3b120f153fd', 'post_id': 813, 'source_url': URL.replace('idx=70', 'idx=71'), 'source_title': '다른 글'})
    with self.assertRaises(ValueError): MODULE.prepare(identities, collection)
    identities, collection = inputs()
    collection['records'].append({**collection['records'][0], 'source_url': URL.replace('idx=70', 'idx=71')})
    with self.assertRaises(ValueError): MODULE.prepare(identities, collection)


 def test_prepares_unmapped_collection_record_with_a_stable_native_uuid_and_draft_status(self):
    identities, collection=inputs()
    native_url=URL.replace('idx=70','idx=71')
    collection['records'].append({
        **collection['records'][0], 'source_url':native_url, 'title':'신규 수집 글',
        'observed_at':'2026-10-08T22:21:20.314679+00:00', 'media_urls':[
            {'url':'https://weactkorea.org/base/component/board/board_19/u_image/71/photo.jpg','alt':'사진'},
            {'url':'https://weactkorea.org/base/img/component/board/board_16/output_default_img.gif','alt':'기본 이미지'},
        ],
    })
    batch, report=MODULE.prepare(identities,collection)
    item=batch['records'][1]
    self.assertEqual(item['publicId'],MODULE.native_content_public_id(native_url))
    self.assertNotEqual(item['publicId'],UUID)
    self.assertIsNone(item['sourcePostId'])
    self.assertEqual(item['sourceUrl'],native_url)
    self.assertEqual(item['slug'],'board-19-71')
    self.assertEqual(item['sourceStatus'],'draft')
    self.assertEqual(item['publicationStatus'],'draft')
    self.assertEqual(item['modifiedAt'],'2026-10-08T22:21:20.314679+00:00')
    self.assertEqual(item['mediaReferences'],[{'source_url':'https://weactkorea.org/base/component/board/board_19/u_image/71/photo.jpg','alt_text':'사진','rights_status':'pending'}])
    self.assertEqual(report['native_draft_records'],1)


 def test_unmapped_collection_record_requires_a_trusted_observation_timestamp(self):
    identities, collection=inputs()
    collection['records'].append({**collection['records'][0], 'source_url':URL.replace('idx=70','idx=71')})
    with self.assertRaises(ValueError): MODULE.prepare(identities,collection)


 def test_unmapped_collection_rejects_untrusted_or_malformed_media_urls(self):
    identities, collection=inputs()
    collection['records'].append({
        **collection['records'][0], 'source_url':URL.replace('idx=70','idx=71'),
        'observed_at':'2026-10-08T22:21:20.314679+00:00',
        'media_urls':[{'url':'https://evil.example/photo.jpg','alt':'사진'}],
    })
    with self.assertRaises(ValueError): MODULE.prepare(identities,collection)


 def test_cli_writes_report_and_exact_import_batch_as_two_json_lines(self):
    identities, collection = inputs()
    with tempfile.TemporaryDirectory() as directory:
     tmp_path=pathlib.Path(directory)
     identity_path, collection_path = tmp_path / 'identities.json', tmp_path / 'collection.json'
     identity_path.write_text(json.dumps(identities), encoding='utf-8')
     collection_path.write_text(json.dumps(collection), encoding='utf-8')
     result = subprocess.run([sys.executable, str(SCRIPT), '--identities', str(identity_path), '--collection', str(collection_path)], capture_output=True, text=True)
     self.assertEqual(result.returncode,0,result.stderr)
     lines = result.stdout.splitlines()
     self.assertEqual(len(lines),2)
     report, batch = map(json.loads, lines)
     self.assertEqual(report['type'],'validation_report')
     self.assertEqual(report['mapped_records'],1)
     self.assertEqual(set(batch),{'version','records'})
     self.assertEqual(batch['version'],1)
     self.assertEqual(batch['records'][0]['publicId'],UUID)


 def test_audit_reports_unmatched_collection_records_and_title_drift_without_import_payload(self):
    identities, collection = inputs()
    other_url=URL.replace('idx=70','idx=71')
    identities['records'][0]['source_title']='기존 제목'
    collection['records'][0]['title']='수정된 제목'
    collection['records'].append({**collection['records'][0],'source_url':other_url,'title':'새 수집 글'})
    report=MODULE.audit(identities,collection)
    self.assertEqual(report,{
        'type':'mapping_audit','identity_records':1,'collection_records':2,
        'matched_records':1,'exact_title_matches':0,'title_drift_records':1,
        'identity_without_collection':[],
        'collection_without_identity':[{'board':'19','idx':'71'}],
    })


 def test_audit_accepts_a_minimal_source_url_and_title_snapshot(self):
    _identities, collection=inputs()
    source_snapshot={'version':1,'records':[{'source_url':URL,'source_title':'기사 제목'}]}
    report=MODULE.audit(source_snapshot,collection)
    self.assertEqual(report['matched_records'],1)
    self.assertEqual(report['exact_title_matches'],1)


 def test_cli_audit_emits_one_report_line_and_never_emits_import_batch(self):
    identities, collection = inputs()
    collection['records'].append({**collection['records'][0], 'source_url':URL.replace('idx=70','idx=71')})
    with tempfile.TemporaryDirectory() as directory:
     tmp_path=pathlib.Path(directory)
     identity_path, collection_path = tmp_path / 'identities.json', tmp_path / 'collection.json'
     identity_path.write_text(json.dumps(identities), encoding='utf-8')
     collection_path.write_text(json.dumps(collection), encoding='utf-8')
     result=subprocess.run([sys.executable,str(SCRIPT),'--audit','--identities',str(identity_path),'--collection',str(collection_path)],capture_output=True,text=True)
     self.assertEqual(result.returncode,0,result.stderr)
     lines=result.stdout.splitlines()
     self.assertEqual(len(lines),1)
     report=json.loads(lines[0])
     self.assertEqual(report['type'],'mapping_audit')
     self.assertEqual(report['collection_without_identity'],[{'board':'19','idx':'71'}])
     self.assertNotIn('records',report)


if __name__=='__main__':
 unittest.main()
