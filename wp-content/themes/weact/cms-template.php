<?php
declare(strict_types=1);
$cms=$config['cms']??null;$cmsStories=$config['cms_stories']??[];
?>
<div class="container cms-page">
<?php if(!empty($config['cms_preview'])): ?><p class="cms-preview-notice" role="status">미리보기 · 아직 공개하지 않은 변경 사항을 확인하고 있어요.</p><?php endif; ?>
<?php if($view==='missing'): ?>
<div class="page-title"><span class="eyebrow">WEACT</span><h1>페이지를 찾을 수 없어요.</h1></div><p>주소를 확인하거나 홈으로 돌아가 주세요.</p><a class="button" href="<?= $e($home) ?>">홈으로 돌아가기 ↗</a>
<?php elseif($cms): ?>
<header class="page-title"><span class="eyebrow">WE ACT, TOGETHER</span><h1><?= $e($cms['title']) ?></h1><?php if($cms['summary']!==''): ?><p><?= $e($cms['summary']) ?></p><?php endif; ?></header>
<div class="cms-body"><?= $cms['body_html'] ?></div>
<?php if(!empty($cms['source_reference'])): ?><p class="cms-source"><a class="text-link" href="<?= $e($cms['source_reference']['url']) ?>" target="_blank" rel="noopener noreferrer">위액트 공식 안내에서 확인하기 ↗</a></p><?php endif; ?>
<?php else: ?>
<header class="page-title"><span class="eyebrow">WEACT</span><h1><?= $view==='stories'?'우리의 활동':'안내를 준비하고 있어요.' ?></h1></header>
<?php endif; ?>
<?php if($view==='stories'): ?>
<section class="cms-stories" aria-labelledby="cms-stories-title"><div class="section-heading"><div><span class="eyebrow">STORIES & UPDATES</span><h2 id="cms-stories-title">구조 이후의 이야기</h2></div></div>
<nav class="cms-tabs" aria-label="소식 분류"><?php foreach([''=>'전체','story'=>'소식','notice'=>'공지','report'=>'활동 보고'] as$key=>$label): ?><a href="<?= $e($home) ?>?view=stories&amp;tab=<?= $e($key) ?>"<?= ($config['cms_kind']??'')===$key?' aria-current="page"':'' ?>><?= $e($label) ?></a><?php endforeach; ?></nav>
<?php if($cmsStories): ?><div class="news-list">
<?php foreach($cmsStories as$item): ?><article><a class="news-row" href="<?= $e($home) ?>?content=<?= $e($item['public_id']) ?>"><span class="news-meta"><?= $e(['story'=>'소식','notice'=>'공지','report'=>'활동 보고'][$item['kind']]??'소식') ?><br><?= $e(weact_detail_date($item['published_at'])) ?></span><div><h3><?= $e($item['title']) ?></h3><p><?= $e(mb_substr($item['summary'],0,240)) ?></p></div><span class="arrow" aria-hidden="true">↗</span></a></article><?php endforeach; ?>
</div><?php else: ?><p class="news-empty">새로운 활동 소식을 준비하고 있어요.</p><?php endif; ?>
<?php $page=(int)($config['cms_page']??1);$kind=$config['cms_kind']??''; if($page>1 || !empty($config['cms_has_next'])): ?><nav class="cms-pagination" aria-label="소식 페이지"><?php if($page>1): ?><a class="text-link" href="<?= $e($home) ?>?view=stories&amp;tab=<?= $e($kind) ?>&amp;page=<?= $page-1 ?>">← 이전</a><?php endif; ?><span><?= $page ?> 페이지</span><?php if(!empty($config['cms_has_next'])): ?><a class="text-link" href="<?= $e($home) ?>?view=stories&amp;tab=<?= $e($kind) ?>&amp;page=<?= $page+1 ?>">다음 →</a><?php endif; ?></nav><?php endif; ?>
</section>
<?php endif; ?>
</div>
