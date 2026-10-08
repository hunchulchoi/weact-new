<?php
declare(strict_types=1);
$root = __DIR__.'/../../wp-content/themes/weact';
$config = ['view'=>'home','asset_url'=>'/theme/assets','home_url'=>'/','api_url'=>'/api/animals',
           'is_demo'=>true,'animal'=>null,'intro'=>null];
ob_start();
require $root.'/template.php';
$html = ob_get_clean();
foreach (['lang="ko"','href="#main"','<h1','합성 이미지','입양하기','후원하기'] as $text) {
    if (!str_contains($html,$text)) { throw new RuntimeException('Missing home UI: '.$text); }
}
$config['view']='adopt';
ob_start(); require $root.'/template.php'; $html=ob_get_clean();
foreach (['id="animal-filters"','id="animal-results"','aria-live="polite"','name="q"','name="species"','name="sex"','id="load-more"'] as $text) {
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
echo "theme interaction assertions passed\n";
