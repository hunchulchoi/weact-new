"""Operator tab layout changes with owned account and guarded option restoration."""
import json
import os
import pathlib
import subprocess
import unittest
import urllib.parse
import uuid
from playwright.sync_api import expect,sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
TABS={'rescue':'구조 소식','animal_updates':'구조 동물 소식','press':'언론 보도','notice':'공지사항','report':'활동 보고'}
LAYOUTS=['gallery','board','feed']

class CmsBoardBrowserTests(unittest.TestCase):
 def test_operator_selects_independent_tab_layouts(self):
  if os.getenv('WEACT_STAGE_TEST_ALLOW')!='1':self.skipTest('Stage layout writes require explicit opt-in')
  settings=dict(l.split('=',1) for l in (ROOT/'.env.runtime').read_text().splitlines() if '=' in l and not l.lstrip().startswith('#'))
  base='http://localhost:'+settings['WEBPORT'];run=str(uuid.uuid4())
  command=['docker','compose','--env-file','.env','--env-file','.env.runtime','run','--rm','-T','--no-deps','--user','33:33','-e','WEACT_STAGE_TEST_ALLOW=1','-e','WEACT_TEST_RUN_ID='+run]
  def fixture(mode,layouts=None):
   env=['-e','WEACT_TEST_MODE='+mode]
   if layouts is not None:env+=['-e','WEACT_TEST_BOARD_LAYOUTS='+json.dumps(layouts)]
   r=subprocess.run(command+env+['wpcli','eval-file','/workspace/tests/php/cms-stage-fixture.php'],cwd=ROOT,capture_output=True,text=True,timeout=120)
   if r.returncode:raise AssertionError('CMS board fixture '+mode+' failed; details withheld')
   return r.stdout
  phase='setup';rendered_views=0
  try:
   raw=fixture('setup-board');data=json.loads(next(l.split('=',1)[1] for l in raw.splitlines() if l.startswith('WEACT_CMS_FIXTURE_JSON=')))
   with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome',headless=True)
    operator=browser.new_context(viewport={'width':1440,'height':1000});public=browser.new_context(viewport={'width':1440,'height':1000})
    for context in (operator,public):context.route('**/*',lambda r:r.continue_() if urllib.parse.urlparse(r.request.url).hostname=='localhost' else r.abort())
    try:
     operator.request.get(base+'/wp-login.php');operator.request.post(base+'/wp-login.php',form={'log':data['user']['username'],'pwd':data['user']['password'],'testcookie':'1'})
     admin=operator.new_page();page=public.new_page();settings_url=base+'/wp-admin/edit.php?post_type=weact_story&page=weact-board-settings'
     admin.goto(settings_url,wait_until='domcontentloaded');expect(admin.locator('h1')).to_have_text('게시판 표시 설정')
     self.assertEqual(admin.locator('select[name^="layouts["]').count(),5)
     for key,label in TABS.items():
      expect(admin.locator('label[for="weact-layout-'+key+'"]').first).to_have_text(label)
      self.assertEqual(admin.locator('[name="layouts['+key+']"] option').evaluate_all('(options)=>options.map(option=>option.value)'),LAYOUTS)
     # Nonce and layout validation must reject requests before any write.
     bad_nonce=operator.request.post(base+'/wp-admin/admin-post.php',form={'action':'weact_board_layouts','_wpnonce':'invalid','layouts[all]':'gallery'})
     self.assertEqual(bad_nonce.status,403)
     baseline={key:admin.locator('[name="layouts['+key+']"]').input_value() for key in TABS}
     self.assertEqual(baseline,data['board_baseline'])
     self.assertEqual(data['board_tabs'],list(TABS))
     nonce=admin.locator('[name="_wpnonce"]').input_value()
     malformed={'action':'weact_board_layouts','_wpnonce':nonce}|{'layouts['+key+']':value for key,value in baseline.items()}
     malformed['layouts[rescue]']='unsupported';self.assertEqual(operator.request.post(base+'/wp-admin/admin-post.php',form=malformed).status,400)
     legacy={'action':'weact_board_layouts','_wpnonce':nonce,'layouts[all]':'board','layouts[story]':'feed','layouts[notice]':'board','layouts[report]':'board'}
     self.assertEqual(operator.request.post(base+'/wp-admin/admin-post.php',form=legacy).status,400)
     legacy_six={'action':'weact_board_layouts','_wpnonce':nonce,'layouts[all]':'board'}|{'layouts['+key+']':value for key,value in baseline.items()}
     self.assertEqual(operator.request.post(base+'/wp-admin/admin-post.php',form=legacy_six).status,400)
     for index,selected in enumerate(LAYOUTS):
      phase='saving '+selected
      desired={key:LAYOUTS[(index+offset)%3] for key,offset in zip(TABS,[2,2,0,1,1])};fixture('board-mark',desired)
      admin.goto(settings_url,wait_until='domcontentloaded')
      for key,value in desired.items():admin.locator('[name="layouts['+key+']"]').select_option(value)
      admin.get_by_role('button',name='표시 설정 저장').click();admin.wait_for_url('**updated=1')
      expect(admin.locator('.notice-success')).to_contain_text('저장했습니다')
      for key,value in desired.items():self.assertEqual(admin.locator('[name="layouts['+key+']"]').input_value(),value)
      phase='rendering '+selected
      for key,layout in desired.items():
       tab=key;count=data['category_counts'][key]
       for width in [375,1440]:
        page.set_viewport_size({'width':width,'height':1000});response=page.goto(base+'/?view=stories&tab='+tab,wait_until='domcontentloaded')
        self.assertEqual(response.status,200);rendered_views+=1
        self.assertEqual(page.locator('.cms-tabs a').count(),5)
        expect(page.locator('.cms-tabs [aria-current="page"]')).to_have_text(TABS[key])
        self.assertEqual(page.locator('.cms-stories .news-row').count(),count)
        if count:
         area=page.locator('.cms-stories .cms-'+layout);expect(area).to_be_visible()
         self.assertEqual(area.locator('.news-row').count(),count)
        else:
         expect(page.locator('.cms-stories .news-empty')).to_be_visible()
         area=page.locator('.cms-stories')
        self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'),'Layout mobile overflow')
        for image in area.locator('img').all():
         self.assertNotIn('_wpnonce',image.get_attribute('src'))
         image.scroll_into_view_if_needed();self.assertTrue(image.evaluate('async image=>{await image.decode();return image.naturalWidth>0}'))
      page.goto(base+'/?view=stories',wait_until='domcontentloaded');page.locator('.cms-stories').scroll_into_view_if_needed()
      for image in page.locator('.cms-stories img').all():
       image.scroll_into_view_if_needed();self.assertTrue(image.evaluate('async image=>{await image.decode();return image.naturalWidth>0}'))
      page.evaluate('document.activeElement.blur()')
      page.screenshot(path=str(ROOT/'artifacts'/('cms-layout-'+selected+'.png')),full_page=True)
     self.assertEqual(rendered_views,30,'Five tabs × three layouts × two widths')
    finally:operator.close();public.close();browser.close()
  except AssertionError:raise
  except Exception:raise AssertionError('CMS board browser failed during '+phase) from None
  finally:fixture('cleanup')

if __name__=='__main__':unittest.main(verbosity=2)
