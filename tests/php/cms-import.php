<?php
declare(strict_types=1);
// Real pinned WordPress KSES, escaping, JSON and block parser; no WP bootstrap.
define('ABSPATH','/usr/src/wordpress/');define('WPINC','wp-includes');
require ABSPATH.WPINC.'/compat.php';
require ABSPATH.WPINC.'/utf8.php';
require ABSPATH.WPINC.'/plugin.php';
require ABSPATH.WPINC.'/functions.php';
require ABSPATH.WPINC.'/formatting.php';
require ABSPATH.WPINC.'/class-wp-token-map.php';
foreach(['html5-named-character-references.php','class-wp-html-attribute-token.php',
    'class-wp-html-span.php','class-wp-html-doctype-info.php','class-wp-html-text-replacement.php',
    'class-wp-html-decoder.php','class-wp-html-tag-processor.php']as$file){
    require ABSPATH.WPINC.'/html-api/'.$file;
}
require ABSPATH.WPINC.'/kses.php';
require ABSPATH.WPINC.'/class-wp-block-parser-block.php';
require ABSPATH.WPINC.'/class-wp-block-parser-frame.php';
require ABSPATH.WPINC.'/class-wp-block-parser.php';
require ABSPATH.WPINC.'/blocks.php';
add_filter('pre_option_blog_charset',static fn()=>'UTF-8');
final class NoDatabase {
    public array $calls=[];
    public function __call($name,$args){$this->calls[]=$name;throw new RuntimeException('Offline CMS import must not access a database');}
}
$wpdb=new NoDatabase();
require __DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsImport.php';
$assertions=0;
function check(bool $ok,string $message): void{global$assertions;++$assertions;if(!$ok)throw new RuntimeException($message);}
function rejected(callable $operation,string $message): void{
    try{$operation();}catch(DomainException $expected){check(true,$message);return;}
    throw new RuntimeException($message);
}
function record(): array{
    return ['title'=>'한글 제목','summary'=>'관찰 자료 요약','body_html'=>'<p>한글 &amp; <strong>안전한 본문</strong></p>',
        'source_url'=>'https://weactkorea.org/base/board/news.php?com_board_idx=1&com_board_id=7',
        'observed_at'=>'2026-10-09T04:51:23.123456Z','published_at'=>'2026-10-08T12:30:45+09:00','kind'=>'notice'];
}
$suite=$argv[1]??'all';
if($suite==='blocks' || $suite==='all'){
    $html='<h2>한글 제목</h2><p>문단 &amp; <strong>강조</strong></p><h3>소제목</h3>'
        .'<ul><li>첫째</li><li>둘째</li></ul><ol><li>순서 하나</li></ol>'
        .'<table><thead><tr><th>항목</th></tr></thead><tbody><tr><td>설명</td></tr></tbody></table>';
    $converted=Weact\CmsImport::blocks($html);$blocks=parse_blocks($converted);
    check(array_column($blocks,'blockName')===['core/heading','core/paragraph','core/heading','core/list','core/list','core/table'],'Import must produce supported editable native blocks');
    check($blocks[0]['attrs']['level']===2 && $blocks[2]['attrs']['level']===3,'Heading level changed');
    check(str_contains($blocks[0]['innerHTML'],'class="wp-block-heading"'),'Heading needs native save class');
    check(str_contains($blocks[1]['innerHTML'],'문단') && str_contains($blocks[1]['innerHTML'],'&amp;') && str_contains($blocks[1]['innerHTML'],'<strong>'),'Paragraph rich text/UTF8 escaping changed');
    check(count($blocks[3]['innerBlocks'])===2 && $blocks[3]['innerBlocks'][0]['blockName']==='core/list-item','List items must be native child blocks');
    check(($blocks[4]['attrs']['ordered']??false)===true && $blocks[4]['innerBlocks'][0]['blockName']==='core/list-item','Ordered list conversion changed');
    check(str_contains($blocks[5]['innerHTML'],'<figure class="wp-block-table">') && str_contains($blocks[5]['innerHTML'],'<tbody>'),'Table must retain native figure and row sections');
    check(($blocks[5]['attrs']['hasFixedLayout']??null)===false,'Imported table must match the native nonfixed save markup');
    $nested=parse_blocks(Weact\CmsImport::blocks('<ul><li>부모<ol><li>자식</li></ol></li></ul>'));
    $child=$nested[0]['innerBlocks'][0]['innerBlocks'][0]??null;
    check(is_array($child) && $child['blockName']==='core/list' && ($child['attrs']['ordered']??false)===true,'Nested lists must remain editable native child blocks');
    check(($child['innerBlocks'][0]['blockName']??null)==='core/list-item','Nested list item was flattened');
    $bareTable=parse_blocks(Weact\CmsImport::blocks('<table><tr><td>표 내용</td></tr></table>'))[0];
    check(str_contains($bareTable['innerHTML'],'<tbody>') && str_contains($bareTable['innerHTML'],'표 내용'),'Table without explicit tbody must become valid native table markup');
    foreach([2,3,4,5,6]as$level){
        $block=parse_blocks(Weact\CmsImport::blocks('<h'.$level.'>표제</h'.$level.'>'))[0];
        check($block['blockName']==='core/heading' && $block['attrs']['level']===$level,'Supported heading level lost');
    }
    $safe=Weact\CmsImport::blocks('<p onclick="alert(1)">안전 <a href="javascript:alert(1)">링크</a></p><script>alert(1)</script><iframe src="https://evil.test"></iframe><div>텍스트</div>');
    check(!str_contains($safe,'onclick=') && !str_contains($safe,'javascript:') && !str_contains($safe,'<script') && !str_contains($safe,'<iframe'),'Real WordPress KSES must remove executable HTML');
    foreach(parse_blocks($safe)as$block)check(in_array($block['blockName'],['core/paragraph','core/heading','core/list','core/table'],true),'Unsupported source HTML must not become arbitrary native blocks');
    check(Weact\CmsImport::blocks('')==='','Empty import body should remain empty');
}
if($suite==='records' || $suite==='all'){
    $valid=Weact\CmsImport::record(record(),false);
    check($valid['published_at']==='2026-10-08 03:30:45','Published offset timestamp must normalize to UTC');
    check(parse_blocks($valid['body_html'])[0]['blockName']==='core/paragraph','Record body must be converted to native blocks');
    check($valid['source_url']===record()['source_url'],'Source attribution URL changed');
    foreach(['2026-02-30T04:51:23Z','2026-13-09T04:51:23Z','2026-10-09T25:51:23Z',
        '2026-10-09T04:60:23Z','2026-10-09T04:51:60Z','2026-10-09T04:51:23+25:00',
        '2026-10-09Tgarbage','2026-10-09T04:51:23Zjunk','0000-10-09T04:51:23Z','2026-10-09']as$date){
        $r=record();$r['observed_at']=$date;
        rejected(fn()=>Weact\CmsImport::record($r,false),'Malformed or impossible observation timestamp accepted');
    }
    foreach(['2026-02-30T04:51:23Z','2026-13-09T04:51:23Z','2026-10-09T25:51:23Z',
        '2026-10-09T04:60:23Z','2026-10-09T04:51:60Z','2026-10-09T04:51:23+25:00',
        '2026-10-09T04:51:23Zjunk','0000-10-09T04:51:23Z','2026-10-09','not-date']as$date){
        $r=record();$r['published_at']=$date;
        rejected(fn()=>Weact\CmsImport::record($r,false),'Malformed or impossible publication timestamp accepted');
    }
    foreach(['2024-02-29T23:59:59Z','2026-10-09T04:51:23+09:00','2026-10-09T04:51:23.123456Z']as$date){
        $r=record();$r['observed_at']=$date;check(Weact\CmsImport::record($r,false)['observed_at']===$date,'Valid observed RFC3339 timestamp rejected');
    }
    foreach(['http://weactkorea.org/base/news.php','https://evil.test/','https://weactkorea.org.evil.test/',
        'https://user:password@weactkorea.org/base/news.php','https://weactkorea.org:443/base/news.php',
        'https://weactkorea.org/base/news.php#fragment','javascript:alert(1)','/relative/news.php']as$url){
        $r=record();$r['source_url']=$url;
        rejected(fn()=>Weact\CmsImport::record($r,false),'Unapproved source host/credentials/URL accepted');
    }
    foreach(['title','summary','body_html','source_url','observed_at']as$field){
        $r=record();unset($r[$field]);rejected(fn()=>Weact\CmsImport::record($r,false),'Missing source field accepted');
        $r=record();$r[$field]=null;rejected(fn()=>Weact\CmsImport::record($r,false),'Null source field accepted');
        $r=record();$r[$field]=123;rejected(fn()=>Weact\CmsImport::record($r,false),'Nonstring source field accepted');
    }
    foreach([['title',''],['title',str_repeat('한',256)],['summary',str_repeat('한',2001)],['body_html',str_repeat('x',60001)]]as[$field,$value]){
        $r=record();$r[$field]=$value;rejected(fn()=>Weact\CmsImport::record($r,false),'Out-of-range source field size accepted');
    }
    $r=record();$r['title']=str_repeat('한',255);$r['summary']=str_repeat('한',2000);$r['body_html']=str_repeat('x',60000);
    check(strlen(Weact\CmsImport::record($r,false)['title'])===765,'Field limits must count Korean titles as characters');
    foreach(['story','notice','report']as$kind){$r=record();$r['kind']=$kind;check(Weact\CmsImport::record($r,false)['kind']===$kind,'Supported content kind rejected');}
    foreach(['page','faq','unknown',null,123]as$kind){$r=record();$r['kind']=$kind;rejected(fn()=>Weact\CmsImport::record($r,false),'Unsupported story kind accepted');}
    foreach(['about','volunteer','donate','stories']as$slug){$r=record();$r['slug']=$slug;unset($r['kind']);check(Weact\CmsImport::record($r,true)['slug']===$slug,'Supported CMS page route rejected');}
    foreach(['home','unknown','../about','About',null,123]as$slug){$r=record();$r['slug']=$slug;rejected(fn()=>Weact\CmsImport::record($r,true),'Unsupported CMS page route accepted');}
    $r=record();unset($r['slug']);rejected(fn()=>Weact\CmsImport::record($r,true),'Missing page route accepted');
    $r=record();$r['published_at']=null;check(Weact\CmsImport::record($r,false)['published_at']===null,'Unknown publication date must remain null');
}
if($suite==='postbatch' || $suite==='all'){
    function batchRecord(int $index=1): array{
        $r=record();$r['collection_level']='verified_detail';$r['published_at']=null;
        $r['source_url']='https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx='.$index.'&com_board_id=7';
        $r['media_urls']=[['url'=>'https://weactkorea.org/base/component/board/board_7/u_image/'.$index.'/actual-photo_1.jpg','alt'=>'공식 사진 설명']];
        return $r;
    }
    function rejectBatch(array $payload,string $why): void{rejected(fn()=>Weact\CmsImport::postBatch($payload),$why);}
    $r=batchRecord();$valid=Weact\CmsImport::postBatch(['records'=>[$r]]);
    check(array_is_list($valid) && count($valid)===1,'postBatch must return validated records list');
    check($valid[0]['collection_level']==='verified_detail' && $valid[0]['published_at']===null,'Verified detail marker and unknown date must remain intact');
    check($valid[0]['media_urls']===$r['media_urls'],'Validated native media candidates changed');
    check(parse_blocks($valid[0]['body_html'])[0]['blockName']==='core/paragraph','postBatch must validate and normalize native content');
    $reordered=$r;$reordered['source_url']='https://weactkorea.org/base/board/news_read.php?com_board_id=7&com_board_idx=1&com_board_basic=read_form';
    check(Weact\CmsImport::postBatch(['records'=>[$reordered]])[0]['source_url']===$valid[0]['source_url'],'Source query ordering must canonicalize to identical identity');
    rejectBatch(['records'=>[$r,$reordered]],'Equivalent query identities must not be imported twice');
    rejectBatch(['records'=>[$r,$r]],'Duplicate source URLs accepted');
    $forty=[];for($i=1;$i<=40;$i++)$forty[]=batchRecord($i);
    check(count(Weact\CmsImport::postBatch(['records'=>$forty]))===40,'Forty-record boundary rejected');
    foreach([[],[$r],['pages'=>[$r]],['records'=>[]],['records'=>null],['records'=>'invalid'],['records'=>['named'=>$r]],
        ['records'=>[$r],'pages'=>[]],['records'=>[$r],'unexpected'=>true],['records'=>array_merge($forty,[batchRecord(41)])],['records'=>['invalid']],['records'=>[123]]]as$payload){
        rejectBatch($payload,'Invalid post-only envelope/count/record accepted');
    }
    foreach([null,'list_only','verified_summary',123,' verified_detail ']as$level){$bad=$r;$bad['collection_level']=$level;rejectBatch(['records'=>[$bad]],'Unverified collection level accepted');}
    $bad=$r;unset($bad['collection_level']);rejectBatch(['records'=>[$bad]],'Missing verified detail marker accepted');
    $quality=$r;$quality['content_quality']='source_linked_summary';check(Weact\CmsImport::postBatch(['records'=>[$quality]])[0]['content_quality']==='source_linked_summary','Explicit neutral summary marker rejected');
    $excerpt=$r;$excerpt['content_quality']='source_excerpt';check(Weact\CmsImport::postBatch(['records'=>[$excerpt]])[0]['content_quality']==='source_excerpt','Approved short source excerpt marker rejected');
    foreach([null,123,'list_only','source_full_article',' source_linked_summary ']as$value){$bad=$r;$bad['content_quality']=$value;rejectBatch(['records'=>[$bad]],'Unsupported content quality marker accepted');}
    foreach([
        ['/base/board/act_read.php',16,'story'],['/base/board/thehome_read.php',18,'story'],
        ['/base/board/news_read.php',7,'notice'],['/default/board/donateHistory_read.php',8,'report'],
        ['/base/board/press_read.php',19,'story']
    ]as[$path,$board,$kind]){
        $candidate=$r;$candidate['kind']=$kind;$candidate['source_url']='https://weactkorea.org'.$path.'?com_board_basic=read_form&com_board_idx=1&com_board_id='.$board;
        $candidate['media_urls'][0]['url']='https://weactkorea.org/base/component/board/board_'.$board.'/u_image/1/photo.webp';
        check(Weact\CmsImport::postBatch(['records'=>[$candidate]])[0]['kind']===$kind,'Approved source board and corresponding media rejected');
        $candidate['kind']=$kind==='notice'?'story':'notice';rejectBatch(['records'=>[$candidate]],'Source board and content kind mismatch accepted');
    }
    $press=$r;$press['kind']='story';$press['content_quality']='source_excerpt';
    $press['source_url']='https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=19';
    $press['media_urls']=[['url'=>'https://weactkorea.org/base/component/board/board_19/u_image/70/press-photo.png','alt'=>'검증된 보도 사진']];
    $approved=Weact\CmsImport::postBatch(['records'=>[$press]])[0];
    check($approved['source_url']===$press['source_url'],'Press canonical source identity changed');
    check($approved['media_urls']===$press['media_urls'],'Press owned media reference changed');
    check(!isset($approved['board_tab']) && !isset($approved['_weact_board_tab']),'Press must be inferable without category override');
    foreach([
        str_replace('com_board_id=19','com_board_id=16',$press['source_url']),
        str_replace('press_read.php','act_read.php',$press['source_url']),
        str_replace('https:','http:',$press['source_url']),
        str_replace('weactkorea.org','user:password@weactkorea.org',$press['source_url']),
        $press['source_url'].'&extra=1'
    ]as$url){$bad=$press;$bad['source_url']=$url;rejectBatch(['records'=>[$bad]],'Unsafe or mismatched press source accepted');}
    $bad=$press;$bad['media_urls'][0]['url']=str_replace('board_19','board_16',$bad['media_urls'][0]['url']);rejectBatch(['records'=>[$bad]],'Press source accepted other-board media');
    foreach([
        'http://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7',
        'https://evil.test/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7',
        'https://weactkorea.org.evil.test/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7',
        'https://user:password@weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7',
        'https://weactkorea.org:443/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7',
        'https://weactkorea.org/base/board/news.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7',
        'https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7',
        'https://weactkorea.org/default/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7#fragment',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7&tracking=1',
        'https://weactkorea.org/base/board/news_read.php?com_board_idx=1&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=list&com_board_idx=1&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=0&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=-1&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=01&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=07',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx[]=1&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_idx=2&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=7&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board%5Fidx=1&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=1%00&com_board_id=7',
        'https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx='.str_repeat('9',50).'&com_board_id=7'
    ]as$url){$bad=$r;$bad['source_url']=$url;rejectBatch(['records'=>[$bad]],'Invalid official board source identity accepted');}
    foreach(['jpg','jpeg','png','webp']as$ext){$candidate=$r;$candidate['media_urls'][0]['url']='https://weactkorea.org/base/component/board/board_7/u_image/1/photo.'.$ext;check(count(Weact\CmsImport::postBatch(['records'=>[$candidate]])[0]['media_urls'])===1,'Supported derivative source extension rejected');}
    $empty=$r;$empty['media_urls']=[];check(Weact\CmsImport::postBatch(['records'=>[$empty]])[0]['media_urls']===[],'Text-only detail must be importable');
    foreach([null,'invalid',['named'=>$r['media_urls'][0]],[123],[null],[['url'=>$r['media_urls'][0]['url']]],
        [['url'=>$r['media_urls'][0]['url'],'alt'=>null]],[['url'=>$r['media_urls'][0]['url'],'alt'=>123]],
        [['url'=>$r['media_urls'][0]['url'],'alt'=>'']],[['url'=>$r['media_urls'][0]['url'],'alt'=>'   ']],
        [['url'=>$r['media_urls'][0]['url'],'alt'=>str_repeat('한',1001)]]
    ]as$media){$bad=$r;$bad['media_urls']=$media;rejectBatch(['records'=>[$bad]],'Invalid media list/reference/alt accepted');}
    $candidate=$r;$candidate['media_urls'][0]['alt']=str_repeat('한',1000);check(mb_strlen(Weact\CmsImport::postBatch(['records'=>[$candidate]])[0]['media_urls'][0]['alt'])===1000,'Alt limit must count Unicode characters');
    $many=$r;$many['media_urls']=[];for($i=0;$i<100;$i++)$many['media_urls'][]=['url'=>'https://weactkorea.org/base/component/board/board_7/u_image/1/photo-'.$i.'.jpg','alt'=>'실제 사진'];
    check(count(Weact\CmsImport::postBatch(['records'=>[$many]])[0]['media_urls'])===100,'Bounded 100 media references rejected');$many['media_urls'][]=$r['media_urls'][0];rejectBatch(['records'=>[$many]],'Overbound media references accepted');
    foreach([
        'http://weactkorea.org/base/component/board/board_7/u_image/1/photo.jpg',
        'https://evil.test/base/component/board/board_7/u_image/1/photo.jpg',
        'https://user:password@weactkorea.org/base/component/board/board_7/u_image/1/photo.jpg',
        'https://weactkorea.org:443/base/component/board/board_7/u_image/1/photo.jpg',
        'https://weactkorea.org/base/component/board/board_7/u_image/1/photo.jpg?token=1',
        'https://weactkorea.org/base/component/board/board_7/u_image/1/photo.jpg#fragment',
        'https://weactkorea.org/base/component/board/board_16/u_image/1/photo.jpg',
        'https://weactkorea.org/base/component/board/board_7/u_image/2/photo.jpg',
        'https://weactkorea.org/base/component/board/board_07/u_image/1/photo.jpg',
        'https://weactkorea.org/base/component/board/board_7/u_image/01/photo.jpg',
        'https://weactkorea.org/base/component/board/board_7/u_image/1/photo.gif',
        'https://weactkorea.org/base/component/board/board_7/u_image/1/photo.svg',
        'https://weactkorea.org/base/component/board/board_7/u_image/1/photo.php',
        'https://weactkorea.org/base/img/component/board/board_7/download.gif',
        'https://weactkorea.org/default/component/board/board_7/u_image/1/photo.jpg',
        'https://weactkorea.org/base/component/board/board_7/u_image/1/../photo.jpg',
        'https://weactkorea.org/base/component/board/board_7/u_image/1/%2e%2e.jpg',
        'https://weactkorea.org/base/component/board/board_7/u_image/1/a%2Fb.jpg',
        'https://weactkorea.org/base/component/board/board_7/u_image/1/a%00.jpg'
    ]as$url){$bad=$r;$bad['media_urls'][0]['url']=$url;rejectBatch(['records'=>[$bad]],'Unsafe or unrelated board image reference accepted');}
    // Validate every row before a caller starts its native WP/media write loop.
    foreach(['title','observed_at','body_html','media_urls']as$field){$bad=batchRecord(2);$bad[$field]=null;rejectBatch(['records'=>[$r,$bad]],'Invalid tail row must reject entire batch');}
    check($wpdb->calls===[],'postBatch validation must not touch a database');
}
echo "CMS import $suite assertions passed: $assertions\n";
