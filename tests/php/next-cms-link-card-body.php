<?php
declare(strict_types=1);
require __DIR__.'/next-cms-table-body.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorLinkCard.php';
use Weact\CmsEditorLinkCard as L;
use Weact\CmsEditorBody as B;
$start=$checks;
$wire=static fn(string $url,string $title,string $host)=>'<aside data-weact-link-card="1"><a href="'.B::escape($url).'"><strong>'.B::escape($title).'</strong><span>'.B::escape($host).'</span></a></aside>';
$title="구조 기록 &amp; 함께 ' 🐶";
$card=$wire('https://weact.org/rescue?from=editor&kind=story',$title,'weact.org');
$block=L::fromWire($card);
check(is_array($block),'exact static wire card accepted');
check($block['blockName']==='core/html' && $block['attrs']===['weactNextCms'=>1,'weactLinkCard'=>1] && $block['innerBlocks']===[],'exact native html marker identifies managed static card');
$native=serialize_block($block);
check(str_contains($native,'<aside class="weact-link-card"><a href="https://weact.org/rescue?from=editor&amp;kind=story" rel="noopener noreferrer">'),'native contains only canonical external href and static markup');
check(str_contains($native,B::escape($title)) && !str_contains($native,'data-weact-') && !str_contains($native,'/api/cms/'),'literal entity unicode preserved without transient editor markers');
check(wp_kses($native,'post')===$native,'actual pinned WordPress KSES preserves native card bytes');
check(L::supportedBlock($block) && B::supportedNative($native,$post),'managed canonical card reopens as editable');
$result=B::prepare('<p>앞</p>'.$card.'<p>뒤</p>',$post,'stories.rescue');
check(is_array($result) && $result['html']==='<p>앞</p>'.$native.'<p>뒤</p>','wire card serializes while surrounding prose stays exact');
check($result['photos']===[] && $result['pendingIds']===[] && $result['featuredId']===null,'static card produces no upload/media effects');
check(B::prepareRestore($result['html'],$post,'stories.rescue',0)['html']===$result['html'],'managed revision restores exact native card without media authorization');
check(B::supportedNative(B::prepare($figure.$table.$card,$post,'stories.rescue')['html'],$post),'photo table and card coexist');
foreach(["https://weact.org/path'",'https://weact.org/?q=`{}^']as$url){
    $escaped=B::prepare($wire($url,'주소 검증','weact.org'),$post,'stories.rescue');
    check(is_array($escaped) && wp_kses($escaped['html'],'post')===$escaped['html'],'browser canonical URL and attribute apostrophe KSES fixed point');
}
check(L::normalize("https://weact.org/?q='",'주소')['url']==='https://weact.org/?q=%27','HTTPS special query apostrophe encoding matches browser');
check(L::normalize('https://weact.org/path^`{}','주소')['url']==='https://weact.org/path%5E%60%7B%7D','path encoding matches browser');
foreach([
    'https://youtu.be/abcdefghijk?feature=shared',
    'https://youtube.com/watch?v=abcdefghijk&feature=shared',
    'https://www.youtube.com/shorts/abcdefghijk',
    'https://m.youtube.com/embed/abcdefghijk?tracking=1',
]as$url){
    $value=L::normalize($url,'영상 소식');
    check($value===['url'=>'https://www.youtube.com/watch?v=abcdefghijk','title'=>'영상 소식','host'=>'www.youtube.com'],'supported YouTube route canonicalizes to static watch link');
}
$yt=$wire('https://www.youtube.com/watch?v=abcdefghijk','영상 소식','www.youtube.com');
check(is_array(B::prepare($yt,$post,'stories.rescue')),'canonical YouTube card accepted with no player');
check(B::prepare($wire('https://youtu.be/abcdefghijk','영상 소식','youtu.be'),$post,'stories.rescue') instanceof WP_Error,'uncanonical submitted YouTube route is rejected rather than silently rewritten');
foreach([
    'http://weact.org/', '//weact.org/', '/rescue', 'javascript:alert(1)', 'data:text/html,x',
    'https://user:pass@weact.org/', 'https://weact.org:443/', 'https://weact.org:8443/',
    'https://weact.org/#fragment', "https://weact.org/\npath", 'https://weact.org\\@evil.org/',
    'https://127.0.0.1/', 'https://2130706433/', 'https://0x7f000001/', 'https://127.1/', 'https://[::1]/',
    'https://localhost/', 'https://a.local/', 'https://a.internal/', 'https://a.test/', 'https://a.invalid/', 'https://a.example/',
    'https://weact.org./', 'https://-bad.org/', 'https://bad-.org/', 'https://a..org/', 'https://123.456/',
    'https://youtube.com/watch', 'https://youtube.com/watch?v=short', 'https://youtube.com/watch?v=abcdefghijk&v=ABCDEFGHIJK',
    'https://youtube.com/channel/abcdefghijk', 'https://youtu.be/abcdefghijk/more',
    'https://www.youtube.com/shorts/abcdefghijk/more',
]as$url)check(L::normalize($url,'안전한 제목')===null,'unsafe or unsupported URL rejected: '.str_replace("\n",'LF',$url));
foreach(['',str_repeat('가',301),str_repeat('🐶',151),"잘못\0제목","줄\n바꿈",'<strong>제목</strong>','[gallery]',mb_chr(0x80),"bad\xff"]as$bad)
    check(L::normalize('https://weact.org/',$bad)===null,'plain title bounds and decoded controls enforced');
check(L::normalize('https://weact.org/',str_repeat('🐶',150))!==null,'title bound uses UTF16 exactly');
check(L::normalize('https://weact.org/',"  구조 소식  ")['title']==='구조 소식','input title trims but persisted wire requires normalized title');
check(L::normalize('https://weact.org/'.str_repeat('a',2048),'긴 URL')===null,'URL byte limit enforced');
foreach([
    str_replace('data-weact-link-card="1"','data-weact-link-card="2"',$card),
    str_replace('<aside ','<aside style="color:red" ',$card),
    str_replace('<a href=','<a target="_blank" href=',$card),
    str_replace('<a href=','<a href="https://evil.org/" href=',$card),
    str_replace('<strong>','<strong class="title">',$card),
    str_replace('<span>weact.org</span>','<span>evil.org</span>',$card),
    str_replace('<span>weact.org</span>','<span><em>weact.org</em></span>',$card),
    str_replace('</strong>','<br></strong>',$card),
    str_replace('</strong>','<!-- hidden --></strong>',$card),
    str_replace('</a>','<img src="https://tracker.org/x"></a>',$card),
    str_replace('</span>','</span><iframe src="https://weact.org/"></iframe>',$card),
    str_replace(B::escape($title),'&#91;gallery&#93;',$card),
    str_replace(B::escape($title),'&#13;',$card),
    str_replace(B::escape($title),'&NotEqualTilde;',$card),
    $wire('https://weact.org/',' leading title','weact.org'),
    '<p>'.$card.'</p>', '<blockquote>'.$card.'</blockquote>', '<ul><li>'.$card.'</li></ul>', '<strong>'.$card.'</strong>', $card.'<p>닫히지 않은 문단',
]as$index=>$bad)check(B::prepare($bad,$post,'stories.rescue') instanceof WP_Error,'malformed static card/topology remains protected '.$index);
foreach([
    str_replace('"weactLinkCard":1','"weactLinkCard":2',$native),
    str_replace('"weactLinkCard":1','"weactLinkCard":1,"weactLinkCard":1',$native),
    str_replace('"weactNextCms":1','"weactNextCms":1,"other":1',$native),
    str_replace('class="weact-link-card"','class="weact-link-card extra"',$native),
    str_replace(' rel="noopener noreferrer"','',$native),
    str_replace('noopener noreferrer','nofollow',$native),
    str_replace('<span>weact.org</span>','<span>evil.org</span>',$native),
    str_replace('<!-- wp:html {"weactNextCms":1,"weactLinkCard":1} -->','<!-- wp:html -->',$native),
]as$bad)check(!B::supportedNative($bad,$post),'uncanonical or legacy native html block is read-only');
check(!B::supportedNative('<aside class="weact-link-card"><a href="https://weact.org/"><strong>레거시</strong><span>weact.org</span></a></aside>',$post),'unmarked legacy card remains read-only');
foreach(['<p>'.$native.'</p>','<blockquote>'.$native.'</blockquote>','<ul><li>'.$native.'</li></ul>',$native.'<p>닫히지 않은 문단']as$bad)
    check(!B::supportedNative($bad,$post),'native card cannot cross open freeform block boundaries');
check(str_contains(file_get_contents(__DIR__.'/../../wp-content/plugins/weact-core/weact-core.php'),"'CmsEditorLinkCard'"),'native helper is loaded by plugin bootstrap');
check(is_array(B::prepare(str_repeat($card,100),$post,'stories.rescue')),'100 static cards are allowed');
check(B::prepare(str_repeat($card,101),$post,'stories.rescue') instanceof WP_Error,'101 static cards are refused');
check(!B::supportedNative(str_repeat($native,101),$post),'native source enforces same document card cap');
echo 'Next CMS link card body '.($checks-$start)." assertions passed\n";
