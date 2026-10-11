"""CMS rendering contract; no live credentials or mutations."""
import pathlib
import json
import subprocess
import unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class CmsThemeTests(unittest.TestCase):
 def test_native_cms_pages_and_stories_are_connected(self):
  index=(ROOT/'wp-content/themes/weact/index.php').read_text()
  self.assertIn('Cms::page',index)
  self.assertIn('Cms::findStory',index)
  self.assertIn('Cms::publicStories',index)
  self.assertIn("'cms_preview'",index)
  template=(ROOT/'wp-content/themes/weact/template.php').read_text()
  self.assertIn('cms-template.php',template)
  self.assertNotIn("$pages=['about'",template)
 def test_blog_content_styles_include_responsive_gallery_and_tables(self):
  css=(ROOT/'wp-content/themes/weact/style.css').read_text()
  for marker in ['.cms-body','.wp-block-table','.wp-block-gallery','.cms-stories']:
   self.assertIn(marker,css)
 def test_stories_have_bounded_paging_and_category_navigation(self):
  index=(ROOT/'wp-content/themes/weact/index.php').read_text()
  template=(ROOT/'wp-content/themes/weact/cms-template.php').read_text()
  self.assertIn('Cms::publicStories(25,',index)
  self.assertIn("'cms_has_next'",index)
  self.assertIn('aria-label="소식 페이지"',template)
  self.assertIn('aria-label="소식 분류"',template)
 def test_deployment_builds_only_the_native_next_image(self):
  compose=(ROOT/'compose.deploy.yaml').read_text()
  dockerfile=(ROOT/'apps/cms/Dockerfile').read_text()
  self.assertIn('context: ./apps/cms',compose)
  self.assertIn('dockerfile: Dockerfile',compose)
  self.assertIn('COPY --from=builder --chown=node:node /app/.next/standalone ./',dockerfile)
  self.assertIn('CMD ["node", "server.js"]',dockerfile)
  self.assertNotIn('wordpress:',compose)
  self.assertNotIn('php-fpm',dockerfile)
 def test_tab_specific_gallery_board_and_feed_templates(self):
  index=(ROOT/'wp-content/themes/weact/index.php').read_text()
  template=(ROOT/'wp-content/themes/weact/cms-template.php').read_text()
  styles=(ROOT/'wp-content/themes/weact/style.css').read_text()
  self.assertIn('CmsBoard::layout',index)
  self.assertIn("'cms_layout'",index)
  self.assertIn('Cms::storyImage',index)
  self.assertIn('cms-story-layout.php',template)
  layouts=(ROOT/'wp-content/themes/weact/cms-story-layout.php').read_text()
  for layout in ['gallery','board','feed']:
   self.assertIn("$layout==='"+layout+"'",layouts)
   self.assertIn('.cms-'+layout,styles)
  self.assertIn('<table',layouts)
  self.assertIn('aria-label="소식 목록"',layouts)
 def test_feed_uses_compact_thumbnail_and_readable_copy(self):
  rendered=self.render_stories('feed')
  self.assertIn('class="cms-feed-copy"',rendered)
  styles=(ROOT/'wp-content/themes/weact/style.css').read_text()
  self.assertIn('grid-template-columns:240px minmax(0,1fr)',styles)
  self.assertIn('.cms-feed-image { height:180px;',styles)
  self.assertIn('.cms-feed-image { height:220px;',styles)
  self.assertIn('object-fit:contain',styles)
  self.assertIn('cms-feed-without-image',rendered)
 def test_activity_board_does_not_repeat_imported_page_body_below_listing(self):
  template=(ROOT/'wp-content/themes/weact/cms-template.php').read_text()
  self.assertNotIn('cms-board-intro',template)
  self.assertNotIn('위액트 활동 안내',template)
  self.assertIn("if($view!=='stories')",template)
 def test_uploads_have_no_static_original_bypass(self):
  nginx=(ROOT/'docker/nginx/default.conf').read_text()
  self.assertIn('location ^~ /wp-content/uploads/',nginx)
  self.assertIn('return 404;',nginx)
 def render_stories(self, layout='board', tab='animal_updates', image=None):
  fixture={'view':'stories','cms_tab':tab,'cms_layout':layout,'cms_page':2,'cms_has_next':True,
   'cms_stories':[{'public_id':'00000000-0000-4000-8000-000000000001','kind':'story','board_tab':'animal_updates',
   'title':'합성 동물 근황','summary':'검토용 소식 요약','published_at':None,'image':image}]}
  php=r'''namespace Weact { final class CmsCategory { public const TABS=['rescue'=>'구조 소식','animal_updates'=>'구조 동물 소식','press'=>'언론 보도','notice'=>'공지사항','report'=>'활동 보고']; public static function normalizeTab($tab){return $tab===''?'all':($tab==='story'?'rescue':$tab);} } } namespace { $config=json_decode(base64_decode($argv[1]),true);$view='stories';$home='/';$e=fn($v)=>htmlspecialchars((string)$v,ENT_QUOTES);function weact_detail_date($v){return $v?:'게시일 미상';}require '/app/wp-content/themes/weact/cms-template.php'; }'''
  import base64
  encoded=base64.b64encode(json.dumps(fixture,ensure_ascii=False).encode()).decode()
  result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro','-w','/app',
   'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a','-r',php,encoded],capture_output=True,text=True,timeout=30)
  self.assertEqual(result.returncode,0,result.stdout+result.stderr)
  return result.stdout
 def test_canonical_tabs_and_pagination_render(self):
  rendered=self.render_stories()
  for tab,label in [('rescue','구조 소식'),('animal_updates','구조 동물 소식'),('press','언론 보도'),('notice','공지사항'),('report','활동 보고')]:
   self.assertIn('?view=stories&amp;tab='+tab,rendered)
   self.assertIn('>'+label+'</a>',rendered)
  self.assertIn('tab=animal_updates" aria-current="page"',rendered)
  self.assertIn('tab=animal_updates&amp;page=1',rendered)
  self.assertIn('tab=animal_updates&amp;page=3',rendered)
  self.assertNotIn('tab=story',rendered)
  self.assertNotIn('tab=all',rendered)
  self.assertNotIn('>전체</a>',rendered)
 def test_category_labels_in_all_three_layouts(self):
  for layout in ['gallery','board','feed']:
   with self.subTest(layout=layout):
    rendered=self.render_stories(layout)
    self.assertIn('class="cms-'+layout+'"',rendered)
    label='<td class="cms-board-kind">구조 동물 소식</td>' if layout=='board' else '<span>구조 동물 소식</span>'
    self.assertIn(label,rendered)
    self.assertNotIn('cms-board-intro',rendered)
 def test_index_canonicalizes_category_before_query_and_layout(self):
  source=(ROOT/'wp-content/themes/weact/index.php').read_text()
  self.assertIn('CmsCategory::normalizeTab',source)
  self.assertIn("'cms_tab'",source)
  self.assertIn('CmsBoard::layout($cmsTab)',source)
  self.assertIn('Cms::publicStories(25,($cmsPage-1)*24,$cmsTab)',source)
  self.assertNotIn("['','story','notice','report']",source)
 def test_index_category_aliases_and_invalid_requests_execute_offline(self):
  php=r'''namespace Weact {
   final class CmsCategory {public const TABS=['rescue'=>'구조 소식','animal_updates'=>'구조 동물 소식','press'=>'언론 보도','notice'=>'공지사항','report'=>'활동 보고'];public static function normalizeTab($tab){return $tab===''?'all':($tab==='story'?'rescue':$tab);}}
   final class CmsBoard {public static function layout($tab){$GLOBALS['layoutTab']=$tab;return ['rescue'=>'gallery','animal_updates'=>'feed','press'=>'feed'][$tab]??'board';}}
   final class Cms {public static function publicStories($limit,$offset,$tab){$GLOBALS['query']=[$limit,$offset,$tab];return [['public_id'=>'synthetic']];}public static function projection($post,$body){return $post;}public static function storyImage($post,$variant){$GLOBALS['imageVariant']=$variant;return null;}}
  } namespace {
   function status_header($status){$GLOBALS['status']=$status;}
   $source=file_get_contents('/app/wp-content/themes/weact/index.php');$start=strpos($source,"    if(\$view==='stories'){");$end=strpos($source,"    if(\$view==='home'){",$start);if($start===false||$end===false)throw new \RuntimeException('Story branch missing');$branch=substr($source,$start,$end-$start);
   foreach([''=>'rescue','all'=>'rescue','story'=>'rescue','rescue'=>'rescue','animal_updates'=>'animal_updates','press'=>'press','notice'=>'notice','report'=>'report']as$input=>$expected){$_GET=['tab'=>$input,'page'=>'2'];$view='stories';$cmsTab='all';$cmsPage=1;$cmsLayout='board';$cmsStories=[];$GLOBALS['status']=200;eval($branch);if($cmsTab!==$expected||$GLOBALS['query']!==[25,24,$expected]||$GLOBALS['layoutTab']!==$expected||$view!=='stories')throw new \RuntimeException('Canonical query mismatch');if(in_array($expected,['rescue','animal_updates','press'],true) && $GLOBALS['imageVariant']!==($expected==='rescue'?'card_640':'detail_960'))throw new \RuntimeException('Feed must retain uncropped image variant');}
   foreach([['tab'=>'unknown'],['tab'=>['press']],['tab'=>'press','page'=>'0'],['tab'=>'press','page'=>'10001'],['tab'=>'press','page'=>['1']]]as$input){$_GET=$input;$view='stories';$GLOBALS['status']=200;unset($GLOBALS['query']);eval($branch);if($view!=='missing'||$GLOBALS['status']!==404||isset($GLOBALS['query']))throw new \RuntimeException('Invalid request queried stories');}
   echo 'Canonical index requests passed';
  }'''
  result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro','-w','/app',
   'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a','-r',php],capture_output=True,text=True,timeout=30)
  self.assertEqual(result.returncode,0,result.stdout+result.stderr)
  self.assertIn('Canonical index requests passed',result.stdout)
 def test_editor_canonical_category_and_compatible_kind(self):
  source=ROOT/'wp-content/plugins/weact-core/assets/cms-editor.js'
  node=r'''const fs=require('fs'),vm=require('vm'),assert=require('assert');const code=fs.readFileSync(process.argv[1],'utf8');function render(type,meta){let plugin,edited;const wp={plugins:{registerPlugin:(name,args)=>plugin=args},editPost:{PluginDocumentSettingPanel:'Panel'},element:{createElement:(type,props,...children)=>({type,props,children})},components:{SelectControl:'Select',TextControl:'Text'},data:{useSelect:fn=>fn(()=>({getCurrentPostType:()=>type,getEditedPostAttribute:()=>meta})),useDispatch:()=>({editPost:value=>edited=value})}};vm.runInNewContext(code,{window:{wp}});return {tree:plugin.render(),edit:()=>edited};}let state=render('weact_story',{_weact_board_tab:'animal_updates',_weact_content_kind:'story',_weact_source_url:'keep'});let select=state.tree.children.find(c=>c&&c.type==='Select');assert.deepStrictEqual(Array.from(select.props.options,o=>o.value),['rescue','animal_updates','press','notice','report']);assert.strictEqual(select.props.value,'animal_updates');for(const [tab,kind]of [['rescue','story'],['animal_updates','story'],['press','story'],['notice','notice'],['report','report']]){select.props.onChange(tab);assert.strictEqual(state.edit().meta._weact_board_tab,tab);assert.strictEqual(state.edit().meta._weact_content_kind,kind);assert.strictEqual(state.edit().meta._weact_source_url,'keep');}for(const [kind,expected]of [['story','rescue'],['notice','notice'],['report','report']]){state=render('weact_story',{_weact_content_kind:kind});assert.strictEqual(state.tree.children.find(c=>c&&c.type==='Select').props.value,expected);}assert.strictEqual(render('post',{}).tree,null);assert(!render('weact_page',{}).tree.children.some(c=>c&&c.type==='Select'));console.log('CMS editor category assertions passed');'''
  result=subprocess.run(['node','-e',node,str(source)],capture_output=True,text=True,timeout=15)
  self.assertEqual(result.returncode,0,result.stdout+result.stderr)
  self.assertIn('CMS editor category assertions passed',result.stdout)
if __name__=='__main__':unittest.main(verbosity=2)
