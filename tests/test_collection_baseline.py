import json
import pathlib
import tempfile
import unittest
from scripts.migration.make_fixture_baseline import digest, prepare
class CollectionBaselineTests(unittest.TestCase):
    def test_opaque_guard_covers_every_field_and_gallery_order(self):
        row={'id':'1','public_id':'example','name':'Private name','weight_kg':'15.400','version':'2'}
        photos=[{'animal_id':'1','asset_id':'3','position':'1','alt_text':'Second'}, {'animal_id':'1','asset_id':'2','position':'0','alt_text':'First'}]
        backup={'scope':'weact-new','tables':{'animals':[row],'animal_media':photos}}
        with tempfile.TemporaryDirectory() as tmp:
            path=pathlib.Path(tmp)/'backup.json';path.write_text(json.dumps(backup))
            result=prepare(path)
            self.assertNotIn('Private name',json.dumps(result))
            self.assertEqual(result['animals'][0]['row_sha256'],digest(row))
            self.assertEqual(result['animals'][0]['gallery_sha256'],digest(list(reversed(photos))))
            changed=dict(row,weight_kg='16.000')
            self.assertNotEqual(digest(row),digest(changed))
            backup['scope']='foreign';path.write_text(json.dumps(backup))
            with self.assertRaises(ValueError):prepare(path)
if __name__=='__main__':unittest.main(verbosity=2)
