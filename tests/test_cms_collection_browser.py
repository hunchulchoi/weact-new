"""Read-only verification of imported source material and native editable blocks."""
import json
import os
import pathlib
import unittest
import urllib.parse
from playwright.sync_api import expect, sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]

class CmsCollectionBrowserTests(unittest.TestCase):
 def test_imported_pages_articles_images_and_editor(self):
  if os.getenv('WEACT_CMS_COLLECTION_TEST_ALLOW')!='1':
   self.skipTest('CMS collection browser verification requires explicit opt-in')
  settings=dict(line.split('=',1) for line in (ROOT/'.env.runtime').read_text().splitlines() if '=' in line and not line.lstrip().startswith('#'))
  base='http://localhost:'+settings['WEBPORT']
  pages=json.loads((ROOT/'collection/cms-pages.json').read_text())['records']
  records=json.loads((ROOT/'collection/cms-posts.json').read_text())['records']
  phase='public pages'
  try:
   with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome',headless=True)
    public=browser.new_context(viewport={'width':375,'height':900})
    operator=browser.new_context(viewport={'width':1440,'height':1000})
    for context in (public,operator):
     context.route('**/*',lambda route:route.continue_() if urllib.parse.urlparse(route.request.url).hostname=='localhost' else route.abort())
    try:
     page=public.new_page()
     for record in pages:
      response=page.goto(base+'/?view='+record['slug'],wait_until='domcontentloaded')
      self.assertEqual(response.status,200)
      expect(page.locator('h1')).to_have_text(record['title'])
      self.assertGreater(page.locator('.cms-body').inner_text().__len__(),80)
      self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'),'CMS mobile content overflows')
      for image in page.locator('.cms-body img').all():
       image.scroll_into_view_if_needed()
       self.assertTrue(image.evaluate('async image => { await image.decode(); return image.naturalWidth > 0; }'))
     phase='source articles'
     posts=public.request.get(base+'/wp-json/wp/v2/weact-stories?per_page=100').json()
     self.assertEqual(len(posts),len(records))
     total_images=0
     for post in posts:
      uuid_url=post['link']
      response=page.goto(uuid_url,wait_until='domcontentloaded')
      self.assertEqual(response.status,200)
      self.assertEqual(page.locator('.content-page h1').inner_text(),post['title']['rendered'])
      self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
      for image in page.locator('.content-body img').all():
       self.assertIn('/cms-media/',image.get_attribute('src'))
       image.scroll_into_view_if_needed()
       self.assertTrue(image.evaluate('async image => { await image.decode(); return image.naturalWidth > 0; }'))
       total_images+=1
     self.assertGreaterEqual(total_images,17)
     phase='categories'
     for kind,count in [('story',5),('notice',2),('report',2)]:
      self.assertEqual(page.goto(base+'/?view=stories&tab='+kind,wait_until='domcontentloaded').status,200)
      self.assertEqual(page.locator('.cms-stories .news-row').count(),count)
     self.assertEqual(public.request.get(base+'/?view=stories&page=2').status,404)
     self.assertEqual(public.request.get(base+'/?view=stories&page=0').status,404)
     phase='native editor'
     operator.request.get(base+'/wp-login.php')
     operator.request.post(base+'/wp-login.php',form={'log':settings['WP_ADMIN_USER'],'pwd':settings['WP_ADMIN_PASSWORD'],'testcookie':'1'})
     editor=operator.new_page()
     editor.on('dialog',lambda d:d.dismiss())
     docs=public.request.get(base+'/wp-json/wp/v2/weact-pages?per_page=100').json()+posts
     for post in docs:
      editor.goto(base+'/wp-admin/post.php?post='+str(post['id'])+'&action=edit',wait_until='domcontentloaded')
      editor.wait_for_function("() => window.wp && wp.data && wp.data.select('core/block-editor') && wp.data.select('core/block-editor').getBlocks().length > 0")
      invalid=editor.evaluate("() => {const walk=blocks=>blocks.flatMap(b=>[...(b.isValid===false?[b.name]:[]),...walk(b.innerBlocks||[])]);return walk(wp.data.select('core/block-editor').getBlocks());}")
      self.assertEqual(invalid,[],'Imported blocks must remain editable: '+post['slug'])
     (ROOT/'artifacts/cms-collection-proof.json').write_text(json.dumps({'pages':len(pages),'stories':len(posts),'article_image_references':total_images,'editor_documents_valid':len(docs),'mobile_width':375},indent=2))
    finally:
     operator.close();public.close();browser.close()
  except AssertionError:raise
  except Exception:raise AssertionError('CMS collection browser verification failed during '+phase) from None

if __name__=='__main__':unittest.main(verbosity=2)
