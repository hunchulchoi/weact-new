import base64,json,pathlib,subprocess,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
IMAGE='wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
class ClientHomeTests(unittest.TestCase):
 def test_single_canonical_home_preserves_initial_design_copy(self):
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro',IMAGE,'/app/tests/php/client-home.php'],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr)
 def test_register_hooks_ensure_on_init_priority_40(self):
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro',IMAGE,'/app/tests/php/client-home-register.php'],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr)
  self.assertIn('register ok',r.stdout)
 def render_home(self,cms=None,hero_image=None,real_data=False):
  config={'view':'home','cms':cms,'hero_image':hero_image,'real_data':real_data}
  encoded=base64.b64encode(json.dumps(config,ensure_ascii=False).encode()).decode()
  r=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',f'{ROOT}:/app:ro','-w','/app',IMAGE,'/app/tests/php/client-home-theme.php',encoded],capture_output=True,text=True,timeout=30)
  self.assertEqual(r.returncode,0,r.stdout+r.stderr)
  return r.stdout
 def test_home_hero_copy_without_image_when_hero_absent(self):
  html=self.render_home()
  self.assertIn('id="hero-title"',html)
  self.assertRegex(html,r'우리는 생명을<br\s*/?>\s*끝까지 지킵니다\.')
  self.assertRegex(html,r'구조의 순간부터 새로운 가족을 만나는 날까지\.<br\s*/?>\s*모든 생명이')
  self.assertNotIn('home-cms-body',html)
  self.assertNotIn('hero-image',html)
  self.assertNotIn('hero-synthetic',html)
  self.assertNotIn('디자인 시안용 합성',html)
  self.assertNotIn('hero-credit',html)
  self.assertIn('logo_c.svg',html)
  self.assertIn('class="hero"',html)
 def test_home_hero_renders_approved_src_escaped(self):
  html=self.render_home(hero_image={
   'src':'/media/public/animal/hero.webp" onerror="alert(1)',
   'alt':'이름 <img src=x onerror=alert(1)>',
   'width':1600,'height':900,
  })
  self.assertIn('class="hero-image"',html)
  self.assertIn('src="/media/public/animal/hero.webp&quot; onerror=&quot;alert(1)"',html)
  self.assertIn('alt="이름 &lt;img src=x onerror=alert(1)&gt;"',html)
  self.assertIn('width="1600"',html)
  self.assertIn('height="900"',html)
  self.assertNotIn('onerror="alert(1)"',html)
  self.assertNotIn('<img src=x',html)
  self.assertNotIn('hero-synthetic',html)
 def test_home_hero_ignores_invalid_hero_image(self):
  for bad in [None,{},{'src':'','alt':'a','width':1,'height':1},
              {'src':'/ok.webp','alt':'a','width':'x','height':1},
              {'src':'/ok.webp','alt':1,'width':1,'height':1},
              'not-an-object']:
   html=self.render_home(hero_image=bad)
   self.assertNotIn('class="hero-image"',html,bad)
   self.assertNotIn('hero-synthetic',html)
 def test_home_hero_uses_escaped_cms_projection(self):
  html=self.render_home(cms={'title':'합성 홈\n제목 <b>x</b>','summary':'요약\n둘째줄','body_html':'<p class="safe">본문</p>'})
  self.assertRegex(html,r'합성 홈<br\s*/?>\s*제목 &lt;b&gt;x&lt;/b&gt;')
  self.assertRegex(html,r'요약<br\s*/?>\s*둘째줄')
  self.assertIn('class="home-cms-body container cms-body"',html)
  self.assertIn('<p class="safe">본문</p>',html)
  self.assertNotIn('<b>x</b>',html)
  self.assertNotIn('hero-image',html)
 def test_footer_real_data_omits_synthetic_image_credit(self):
  html=self.render_home(real_data=True)
  self.assertIn('공식 사이트 수집 자료 반영',html)
  self.assertNotIn('일부 이미지는 시안',html)
  self.assertNotIn('시안 이미지 사용',html)
 def test_theme_wires_home_cms_lookup(self):
  index=(ROOT/'wp-content/themes/weact/index.php').read_text()
  template=(ROOT/'wp-content/themes/weact/template.php').read_text()
  self.assertIn("'name'=>'home'",index)
  self.assertIn('nl2br($e($heroTitle),false)',template)
  self.assertIn('home-cms-body',template)
  self.assertIn("hero_image",template)
  self.assertNotIn('hero-synthetic',template)
  self.assertNotIn('디자인 시안용 합성',template)
  assets=ROOT/'wp-content/themes/weact/assets'
  self.assertFalse((assets/'hero-synthetic-v1.webp').exists())
  self.assertFalse((assets/'hero-synthetic-v1.png').exists())
