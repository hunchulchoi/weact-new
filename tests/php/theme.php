<?php
declare(strict_types=1);
// This standalone render represents an anonymous public visitor; WordPress
// provides these native functions when the actual theme runs.
function is_user_logged_in(): bool { return false; }
function current_user_can(string $capability,...$args): bool { return false; }
$root = __DIR__.'/../../wp-content/themes/weact';
$config = ['view'=>'home','asset_url'=>'/theme/assets','home_url'=>'/','api_url'=>'/api/animals',
           'is_demo'=>true,'animal'=>null,'intro'=>null,
           'hero_image'=>['src'=>'/theme/assets/test-hero.webp','alt'=>'합성 이미지','width'=>1200,'height'=>800]];
ob_start();
require $root.'/template.php';
$html = ob_get_clean();
foreach (['lang="ko"','href="#main"','<h1','합성 이미지','입양하기','후원하기'] as $text) {
    if (!str_contains($html,$text)) { throw new RuntimeException('Missing home UI: '.$text); }
}
foreach (['class="hero-image"','src="/theme/assets/test-hero.webp"','width="1200" height="800"'] as $text) {
    if (!str_contains($html,$text)) { throw new RuntimeException('Missing configured hero image: '.$text); }
}
$config['view']='adopt';
ob_start(); require $root.'/template.php'; $html=ob_get_clean();
foreach (['id="animal-filters"','id="animal-results"','aria-live="polite"','name="q"','name="species"','name="sex"','id="load-more"','data-tab="honorary"','id="filter-reset"'] as $text) {
    if (!str_contains($html,$text)) { throw new RuntimeException('Missing adopt interaction: '.$text); }
}
$config['view']='detail';
$config['animal']=['public_id'=>'test','name'=>'<script>alert(1)</script>','species_code'=>'dog',
    'sex'=>'unknown','weight_kg'=>null,'adoption_status'=>'adopted','can_apply'=>false,'can_foster'=>false,
    'personality_text'=>'합성 성격','care_notes'=>null,'health_text'=>null,'rescue_background'=>null,'gallery'=>[]];
ob_start(); require $root.'/template.php'; $html=ob_get_clean();
if (str_contains($html,'<script>alert(1)</script>') || str_contains($html,'id="apply-adoption"')) {
    throw new RuntimeException('Unescaped title or inappropriate application button');
}
if (!str_contains($html,'가족을 만났어요') || !str_contains($html,'정보 확인 중')) {
    throw new RuntimeException('Detail badge/unknown values missing');
}
$config['animal']['is_hall_of_fame']=true;
$config['animal']['adoption_status']='available';
ob_start();require $root.'/template.php';$html=ob_get_clean();
if(!str_contains($html,'명예의 전당') || str_contains($html,'가족을 만났어요'))throw new RuntimeException('Honorary badge must not infer adoption');
$config['home_url']='https://site.example/';
$config['animal']['gallery']=[['url'=>'https://site.example/media/card.webp','width'=>640,'height'=>480,
    'detail_url'=>'https://site.example/media/detail.webp','detail_width'=>1200,'detail_height'=>900,
    'detail_srcset'=>'https://site.example/media/960.webp 960w, https://site.example/media/detail.webp 1200w','alt'=>'<safe>']];
ob_start();require $root.'/template.php';$html=ob_get_clean();
foreach(['rel="canonical"','https://site.example/?animal=test','property="og:url"','property="og:image"',
         'property="og:image:width" content="1200"','property="og:image:height" content="900"',
         'property="og:image:alt" content="&lt;safe&gt;"','width="1200" height="900"','srcset="https://site.example/media/960.webp 960w'] as $text){
    if(!str_contains($html,$text))throw new RuntimeException('Missing detail metadata: '.$text);
}
$config['animal']['neuter_status']='neutered';$config['animal']['breed_label']='합성 품종';$config['animal']['size_label']='소형';
$config['animal']['rescue_date']='2024-03-02';$config['animal']['rescue_location']='합성 장소';$config['animal']['rescue_project']='합성 프로젝트';
$config['animal']['adoption_changed_at']='2026-10-08 13:00:00';
$config['animal']['videos']=[['url'=>'https://www.youtube.com/watch?v=Abc_123-XyZ','label'=>'합성 영상','provider'=>'YouTube','embed_url'=>'https://www.youtube-nocookie.com/embed/Abc_123-XyZ']];
ob_start();require $root.'/template.php';$html=ob_get_clean();
foreach(['중성화','품종','체격','구조일','합성 장소','합성 프로젝트','입양 상태 변경','data-video=','aria-expanded="false"'] as$text){if(!str_contains($html,$text))throw new RuntimeException('Missing detail field/video affordance '.$text);}
if(str_contains($html,'<iframe') || str_contains($html,'cdn.jsdelivr.net'))throw new RuntimeException('External resources before user choice');
$detailAnimal=$config['animal'];
$config['view']='missing';$config['animal']=null;
ob_start();require $root.'/template.php';$html=ob_get_clean();
if(str_contains($html,'property="og:image"') || str_contains($html,'rel="canonical"'))throw new RuntimeException('Missing page must not leak detail metadata');
$config['view']='content';$config['content']=['public_id'=>'story-test','kind'=>'story','title'=>'합성 <em>제목</em>',
    'summary'=>'합성 요약','body_text'=>'안전한 <script>본문</script>','published_at'=>'2026-10-09 00:00:00'];
ob_start();require $root.'/template.php';$html=ob_get_clean();
if(!str_contains($html,'content-body') || !str_contains($html,'?content=story-test') || str_contains($html,'<script>본문</script>') || str_contains($html,'<em>제목</em>'))throw new RuntimeException('Safe public content page required');
$config['view']='home';$config['news']=[$config['content']];
ob_start();require $root.'/template.php';$html=ob_get_clean();
if(!str_contains($html,'latest-news') || !str_contains($html,'?content=story-test'))throw new RuntimeException('Latest news required');
$config['view']='detail';$config['content']=null;$config['animal']=$detailAnimal;
$config['animal']['source_reference']=['url'=>'https://weactkorea.org/base/adopt/adoptable.php?com_board_id=11&amp;com_board_idx=596','observed_at'=>'2026-10-08 13:46:00'];
ob_start();require $root.'/template.php';$html=ob_get_clean();
if(!str_contains($html,'정보 반영일') || !str_contains($html,'위액트 원문에서 더 알아보기') || str_contains($html,'입양 상태 변경일'))throw new RuntimeException('Import timeline must not look like observed adoption date');
echo "theme interaction assertions passed\n";
