<?php
declare(strict_types=1);
$search=$config['search']??null;$query=$config['search_query']??'';$error=$config['search_error']??'';$page=$config['search_page']??1;
$highlight=static function(string $text)use($search,$e): string{return class_exists('Weact\\SearchText')?\Weact\SearchText::highlight($text,$search['terms']??[]):$e($text);};
$pageUrl=static fn(int $n):string=>$home.'?'.http_build_query(['view'=>'search','q'=>$query,'page'=>$n],'','&',PHP_QUERY_RFC3986);
?>
<section class="cms-search-page container" aria-labelledby="search-title"><div class="page-title"><span class="eyebrow">WEACT STORIES</span><h1 id="search-title">검색 결과</h1>
<?php if($query!==''): ?><p>“<?= $e($query) ?>” · 소식과 위액트 안내에서 찾았습니다.</p><?php else: ?><p>헤더에 검색어를 입력해 소식과 활동을 찾아보세요.</p><?php endif; ?></div>
<?php if($error!==''): ?><p role="status"><?= $e($error) ?></p>
<?php elseif($search!==null && !$search['items']): ?><p role="status">검색 결과가 없습니다. 다른 검색어로 찾아보세요.</p>
<?php elseif($search!==null): ?><div class="cms-search-results"><?php foreach($search['items'] as $item): ?><article class="cms-search-card"><a href="<?= $e($item['url']) ?>"><p class="search-result-meta"><?= $e($item['label']) ?></p><h2 class="search-result-title"><?= $highlight($item['title']) ?></h2><p class="search-result-excerpt"><?= $highlight($item['excerpt']) ?></p></a></article><?php endforeach; ?></div><nav class="cms-search-pagination" aria-label="검색 결과 페이지"><?php if($page>1): ?><a href="<?= $e($pageUrl($page-1)) ?>">← 이전</a><?php endif; ?><span><?= $e($page) ?> 페이지</span><?php if($search['has_more']): ?><a href="<?= $e($pageUrl($page+1)) ?>">다음 →</a><?php endif; ?></nav>
<?php endif; ?></section>
