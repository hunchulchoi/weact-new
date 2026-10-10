<?php
declare(strict_types=1);
require __DIR__.'/next-cms-photo-body.php';
use Weact\CmsEditorBody as RestoreBody;
$meta[3][\Weact\CmsUpload::PENDING]=['state'=>'saved','actor'=>7,'expiresAt'=>1];
$post->post_content='<p>사진 제거 뒤 현재 본문</p>';
$wire=RestoreBody::prepare($figure,$post,'stories.rescue');$native=$wire['html'];
$prepared=RestoreBody::prepareRestore($native,$post,'stories.rescue',3);
check(is_array($prepared) && $prepared['html']===$native,'native historical bytes restored exactly');
check($prepared['pendingIds']===[] && $prepared['featuredId']===3 && count($prepared['photos'])===2,'body and featured references locked without pending promotion');
check(RestoreBody::verify($prepared,$post,'stories.rescue'),'historical saved proof verified without current reference');
$meta[3][\Weact\CmsUpload::PENDING]['actor']=8;check(!RestoreBody::verify($prepared,$post,'stories.rescue'),'historical proof changed during write refused');
$meta[3][\Weact\CmsUpload::PENDING]['state']='pending';check(RestoreBody::prepareRestore($native,$post,'stories.rescue',0) instanceof WP_Error,'historical pending photo cannot become saved');
$meta[3][\Weact\CmsUpload::PENDING]=['state'=>'saved','actor'=>7];$authorized=false;check(RestoreBody::prepareRestore($native,$post,'stories.rescue',0) instanceof WP_Error,'historical foreign/fenced proof refused');$authorized=true;
check(RestoreBody::prepareRestore('<p>이전 텍스트</p>',$post,'stories.rescue',0)['html']==='<p>이전 텍스트</p>','prose restore preserves exact bytes');
check(RestoreBody::prepareRestore('<figure><img src="https://untrusted.invalid"></figure>',$post,'stories.rescue',0) instanceof WP_Error,'legacy body remains protected');
echo 'Next CMS restore body '.$checks." total assertions passed\n";
