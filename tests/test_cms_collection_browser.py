"""Read-only verification of imported source material and native editable blocks."""
import json
import os
import pathlib
import unittest
import urllib.parse
from unittest import mock
from playwright.sync_api import expect, sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]

def _find_source_posts(request,base,records,post_type):
 """Find the bounded seed by exact provenance, independently of newer posts."""
 selected={}
 for record in records:
  matches={};number=1;total_pages=1
  while number<=total_pages:
   query=urllib.parse.urlencode({'per_page':100,'search':record['title'],'page':number})
   response=request.get(base+'/wp-json/wp/v2/'+post_type+'?'+query)
   if response.status!=200:raise AssertionError('Seed source search was unavailable')
   candidates=response.json()
   if not isinstance(candidates,list):raise AssertionError('Seed source search returned invalid data')
   if number==1:
    try:total_pages=max(1,int(response.headers.get('x-wp-totalpages','1')))
    except (TypeError,ValueError):raise AssertionError('Seed source search returned invalid pagination') from None
    if total_pages>100:raise AssertionError('Seed source search exceeded its bounded scope')
   for post in candidates:
    if post.get('meta',{}).get('_weact_source_url')==record['source_url']:
     matches[post['id']]=post
   number+=1
  if len(matches)!=1:raise AssertionError('Seed source identity must resolve exactly one public document')
  identity,post=next(iter(matches.items()))
  if identity in selected and selected[identity]['meta']['_weact_source_url']!=record['source_url']:
   raise AssertionError('Different seed sources resolved the same native document')
  selected[identity]=post
 return list(selected.values())

class CmsCollectionLookupTests(unittest.TestCase):
 def test_title_search_matches_exact_source_among_additional_articles(self):
  source='https://weactkorea.org/base/board/act_read.php?com_board_idx=420&com_board_id=16'
  record={'title':'합성 제목 & 인용','source_url':source}
  intended={'id':17,'meta':{'_weact_source_url':source}}
  response=mock.Mock(status=200,headers={'x-wp-totalpages':'1'})
  response.json.return_value=[{'id':99,'meta':{'_weact_source_url':source+'0'}},intended]
  request=mock.Mock();request.get.return_value=response
  self.assertEqual(_find_source_posts(request,'http://localhost:8080',[record],'weact-stories'),[intended])
  query=urllib.parse.parse_qs(urllib.parse.urlsplit(request.get.call_args.args[0]).query)
  self.assertEqual(query['search'],[record['title']])
  self.assertEqual(query['per_page'],['100'])

 def test_source_lookup_follows_search_paging_and_deduplicates_same_post(self):
  record={'title':'합성 제목','source_url':'https://weactkorea.org/source'}
  intended={'id':17,'meta':{'_weact_source_url':record['source_url']}}
  first=mock.Mock(status=200,headers={'x-wp-totalpages':'2'});first.json.return_value=[{'id':99,'meta':{}}]
  second=mock.Mock(status=200,headers={'x-wp-totalpages':'2'});second.json.return_value=[intended,intended]
  request=mock.Mock();request.get.side_effect=[first,second]
  self.assertEqual(_find_source_posts(request,'http://localhost:8080',[record],'weact-stories'),[intended])
  query=urllib.parse.parse_qs(urllib.parse.urlsplit(request.get.call_args.args[0]).query)
  self.assertEqual(query['page'],['2'])

 def test_missing_or_ambiguous_source_identity_and_http_failure_refuse(self):
  record={'title':'합성 제목','source_url':'https://weactkorea.org/source'}
  for status,posts in [(200,[]),(503,[]),(200,[{'id':17,'meta':{'_weact_source_url':record['source_url']}},
                                           {'id':18,'meta':{'_weact_source_url':record['source_url']}}])]:
   response=mock.Mock(status=status,headers={'x-wp-totalpages':'1'});response.json.return_value=posts
   request=mock.Mock();request.get.return_value=response
   with self.subTest(status=status,posts=len(posts)),self.assertRaises(AssertionError):
    _find_source_posts(request,'http://localhost:8080',[record],'weact-stories')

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
      if record['slug']=='stories':
       self.assertEqual(page.locator('.cms-board-intro').count(),0)
       self.assertNotIn('게시판 분류',page.locator('main').inner_text())
      else:self.assertGreater(page.locator('.cms-body').inner_text().__len__(),80)
      self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'),'CMS mobile content overflows')
      for image in page.locator('.cms-body img').all():
       image.scroll_into_view_if_needed()
       self.assertTrue(image.evaluate('async image => { await image.decode(); return image.naturalWidth > 0; }'))
     phase='source articles'
     posts=_find_source_posts(public.request,base,records,'weact-stories')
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
     for kind,count in [('rescue',3),('animal_updates',2),('notice',2),('report',2)]:
      self.assertEqual(page.goto(base+'/?view=stories&tab='+kind,wait_until='domcontentloaded').status,200)
      self.assertGreaterEqual(page.locator('.cms-stories .news-row').count(),count)
      self.assertLessEqual(page.locator('.cms-stories .news-row').count(),24)
     inventory=public.request.get(base+'/wp-json/wp/v2/weact-stories?per_page=1&_fields=id')
     self.assertEqual(inventory.status,200)
     story_total=int(inventory.headers['x-wp-total'])
     self.assertGreaterEqual(story_total,len(records))
     self.assertEqual(public.request.get(base+'/?view=stories&page=2').status,200 if story_total>24 else 404)
     self.assertEqual(public.request.get(base+'/?view=stories&page=0').status,404)
     phase='native editor'
     operator.request.get(base+'/wp-login.php')
     operator.request.post(base+'/wp-login.php',form={'log':settings['WP_ADMIN_USER'],'pwd':settings['WP_ADMIN_PASSWORD'],'testcookie':'1'})
     editor=operator.new_page()
     editor.on('dialog',lambda d:d.dismiss())
     docs=_find_source_posts(public.request,base,pages,'weact-pages')+posts
     self.assertEqual(len(docs),len(pages)+len(records))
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
