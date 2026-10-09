<?php
declare(strict_types=1);
$layout=$config['cms_layout']??'board';
$categoryLabel=static function(array $item):string {
    $tab=$item['board_tab']??\Weact\CmsCategory::normalizeTab($item['kind']??'story');
    return \Weact\CmsCategory::TABS[$tab]??\Weact\CmsCategory::TABS['rescue'];
};
$storyUrl=static fn($item)=>$home.'?content='.rawurlencode($item['public_id']);
?>
<?php if($layout==='gallery'): ?>
<div class="cms-gallery" aria-label="소식 목록">
<?php foreach($cmsStories as$item): $image=$item['image']??null; ?>
<article class="cms-gallery-card"><a class="news-row" href="<?= $e($storyUrl($item)) ?>">
<div class="cms-gallery-image"><?php if($image): ?><img src="<?= $e($image['url']) ?>" srcset="<?= $e($image['srcset']) ?>" sizes="(max-width:600px) 92vw, (max-width:1050px) 45vw, 30vw" width="<?= $e($image['width']) ?>" height="<?= $e($image['height']) ?>" alt="<?= $e($image['alt']?:$item['title']) ?>" loading="lazy" decoding="async"><?php else: ?><span>WE ACT,<br>TOGETHER.</span><?php endif; ?></div>
<div class="cms-gallery-copy"><p class="cms-list-meta"><span><?= $e($categoryLabel($item)) ?></span><time><?= $e(weact_detail_date($item['published_at'])) ?></time></p><h3><?= $e($item['title']) ?></h3><p class="cms-list-summary"><?= $e(mb_substr($item['summary'],0,240)) ?></p><span class="cms-read-more">이야기 읽기 <span aria-hidden="true">↗</span></span></div>
</a></article><?php endforeach; ?>
</div>
<?php elseif($layout==='board'): ?>
<div class="cms-board" aria-label="소식 목록"><table><caption>활동 소식 게시판</caption><thead><tr><th scope="col" class="cms-board-number">번호</th><th scope="col">제목</th><th scope="col" class="cms-board-kind">분류</th><th scope="col" class="cms-board-date">게시일</th></tr></thead><tbody>
<?php foreach($cmsStories as$index=>$item): ?><tr><td class="cms-board-number"><?= ((int)($config['cms_page']??1)-1)*24+$index+1 ?></td><td><a class="news-row" href="<?= $e($storyUrl($item)) ?>"><?= $e($item['title']) ?><span class="cms-board-arrow" aria-hidden="true">↗</span></a></td><td class="cms-board-kind"><?= $e($categoryLabel($item)) ?></td><td class="cms-board-date"><time><?= $e(weact_detail_date($item['published_at'])) ?></time></td></tr><?php endforeach; ?>
</tbody></table></div>
<?php elseif($layout==='feed'): ?>
<div class="cms-feed" aria-label="소식 목록">
<?php foreach($cmsStories as$item): $image=$item['image']??null; ?><article class="cms-feed-item"><a class="news-row<?= $image?'':' cms-feed-without-image' ?>" href="<?= $e($storyUrl($item)) ?>">
<?php if($image): ?><div class="cms-feed-image"><img src="<?= $e($image['url']) ?>" srcset="<?= $e($image['srcset']) ?>" sizes="(max-width:760px) 92vw, 240px" width="<?= $e($image['width']) ?>" height="<?= $e($image['height']) ?>" alt="<?= $e($image['alt']?:$item['title']) ?>" loading="lazy" decoding="async"></div><?php endif; ?>
<div class="cms-feed-copy"><header><p class="cms-list-meta"><span><?= $e($categoryLabel($item)) ?></span><time><?= $e(weact_detail_date($item['published_at'])) ?></time></p><h3><?= $e($item['title']) ?></h3></header>
<p class="cms-list-summary"><?= $e(mb_substr($item['summary'],0,500)) ?></p><span class="cms-read-more">자세히 보기 <span aria-hidden="true">↗</span></span></div>
</a></article><?php endforeach; ?>
</div>
<?php endif; ?>
