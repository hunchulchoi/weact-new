"""CMS rendering contract; no live credentials or mutations."""
import pathlib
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
 def test_deployment_includes_reviewed_cms_seed(self):
  ignore=(ROOT/'.dockerignore').read_text().splitlines()
  self.assertNotIn('collection',ignore)
  self.assertIn('!collection/cms-pages.json',ignore)
  self.assertIn('!collection/cms-posts.json',ignore)
  for name in ['Dockerfile','docker/wpcli/Dockerfile']:
   source=(ROOT/name).read_text()
   self.assertIn('COPY collection/cms-pages.json collection/cms-posts.json /workspace/collection/',source)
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
 def test_activity_board_does_not_repeat_imported_page_body_below_listing(self):
  template=(ROOT/'wp-content/themes/weact/cms-template.php').read_text()
  self.assertNotIn('cms-board-intro',template)
  self.assertNotIn('위액트 활동 안내',template)
  self.assertIn("if($view!=='stories')",template)
 def test_uploads_have_no_static_original_bypass(self):
  nginx=(ROOT/'docker/nginx/default.conf').read_text()
  self.assertIn('location ^~ /wp-content/uploads/',nginx)
  self.assertIn('return 404;',nginx)
if __name__=='__main__':unittest.main(verbosity=2)
