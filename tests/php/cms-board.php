<?php
declare(strict_types=1);
// WordPress API boundary stubs only: no bootstrap, DB, HTTP or Stage services.
final class BoardWpDie extends RuntimeException
{
    public function __construct(public int $status) { parent::__construct('Synthetic WordPress refusal'); }
}
$actions=[]; $menus=[]; $caps=[]; $events=[]; $options=[]; $reads=[]; $writes=[]; $redirects=[];
$nonceValid=true; $writeResult=true; $writePersists=true; $assertions=0;
function add_action(string $hook,$callback,int $priority=10,int $accepted=1): void
{ global $actions; $actions[$hook][]=[$callback,$priority,$accepted]; }
function add_submenu_page($parent,$title,$menu,$capability,$slug,$callback,...$rest)
{ global $menus; $menus[]=compact('parent','title','menu','capability','slug','callback'); return 'synthetic-board-screen'; }
function current_user_can(string $cap,...$args): bool
{ global $caps,$events; $events[]=['capability',$cap]; return $caps[$cap]??false; }
function get_option(string $name,$default=false)
{ global $options,$reads,$events; $reads[]=[$name,$default]; $events[]=['read',$name]; return $options[$name]??$default; }
function update_option(string $name,$value,$autoload=null): bool
{
    global $options,$writes,$events,$writeResult,$writePersists;
    $writes[]=[$name,$value,$autoload]; $events[]=['write',$name];
    if($writePersists)$options[$name]=$value;
    return $writeResult;
}
function check_admin_referer($action=-1,$query='_wpnonce')
{
    global $nonceValid,$events; $events[]=['nonce',$action];
    if(!$nonceValid || ($_POST[$query]??null)!=='synthetic-board-nonce')throw new BoardWpDie(403);
    return 1;
}
function wp_unslash($value)
{ global $events; $events[]=['unslash']; return is_array($value)?array_map('wp_unslash',$value):(is_string($value)?stripslashes($value):$value); }
function admin_url(string $path=''): string { return 'https://offline.invalid/wp-admin/'.$path; }
function wp_safe_redirect(string $location,int $status=302,$by='WordPress'): bool
{ global $redirects,$events; $redirects[]=[$location,$status]; $events[]=['redirect']; return true; }
function wp_die($message='',$title='',$args=[]): never
{ throw new BoardWpDie(is_array($args)?(int)($args['response']??500):(int)$args); }
function __(string $text,string $domain='default'): string { return $text; }
function esc_html__(string $text,string $domain='default'): string { return $text; }
function esc_html($text): string { return htmlspecialchars((string)$text,ENT_QUOTES,'UTF-8'); }
function esc_attr($text): string { return esc_html($text); }
function esc_url($text): string { return esc_html($text); }
function home_url(string $path=''): string { return 'https://offline.invalid'.$path; }
function add_query_arg(array $args,string $url): string { return $url.'?'.http_build_query($args); }
function wp_nonce_field($action): void { echo '<input name="_wpnonce" value="synthetic-board-nonce">'; }
function submit_button($label): void { echo '<button>'.esc_html($label).'</button>'; }
function check(bool $condition,string $message): void
{ global $assertions; ++$assertions; if(!$condition)throw new RuntimeException($message); }
function rejects($value): void
{
    $refused=false;
    try { \Weact\CmsBoard::sanitize($value); } catch(DomainException $expected) { $refused=true; }
    check($refused,'Invalid board settings must raise DomainException');
}
function resetSave(array $post,array $permissions=['edit_weact_contents'=>true]): void
{
    global $caps,$events,$reads,$writes,$redirects,$nonceValid,$writeResult,$writePersists;
    $_POST=$post; $caps=$permissions; $events=[]; $reads=[]; $writes=[]; $redirects=[];
    $nonceValid=true; $writeResult=true; $writePersists=true;
}
function refusedSave(int $status): void
{
    global $redirects;
    $actual=null;
    try { \Weact\CmsBoard::save(); } catch(BoardWpDie $expected) { $actual=$expected->status; }
    check($actual===$status,'Settings save must refuse with expected HTTP status');
    check($redirects===[],'Refused settings save must not redirect as success');
}

require __DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';
if(is_file(__DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php'))require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBoard.php';

$tabs=['rescue'=>'구조 소식','animal_updates'=>'구조 동물 소식','press'=>'언론 보도','notice'=>'공지사항','report'=>'활동 보고'];
$layouts=['gallery','board','feed'];
$defaults=['rescue'=>'gallery','animal_updates'=>'feed','press'=>'feed','notice'=>'board','report'=>'board'];
$custom=['rescue'=>'board','animal_updates'=>'feed','press'=>'board','notice'=>'gallery','report'=>'gallery'];
check(\Weact\CmsBoard::TABS===$tabs,'CMS tab keys and labels changed');
check(\Weact\CmsBoard::LAYOUTS===$layouts,'CMS layout enum changed');
check(\Weact\CmsBoard::DEFAULTS===$defaults,'Latest requested news/press/report defaults changed');

// Five visible tabs support every combination independently.
foreach($layouts as$rescue)foreach($layouts as$animal_updates)foreach($layouts as$press)foreach($layouts as$notice)foreach($layouts as$report){
    $input=compact('rescue','animal_updates','press','notice','report'); $before=$input;
    check(\Weact\CmsBoard::sanitize($input)===$input,'Valid layout combination was altered');
    check($input===$before,'Settings sanitizer mutated its caller');
}
$reversed=array_reverse($custom,true);
check(\Weact\CmsBoard::sanitize($reversed)===$custom,'Settings must normalize deterministic tab order');
foreach([null,false,true,0,1,'board',(object)$defaults,[],['all'=>'board'],array_values($defaults)]as$invalid)rejects($invalid);
foreach(array_keys($defaults)as$key){
    $missing=$defaults; unset($missing[$key]); rejects($missing);
    foreach(['','BOARD',' board','board ','grid','<script>','board\0',null,false,0,[],['feed'],(object)['layout'=>'feed']]as$value){
        $invalid=$defaults; $invalid[$key]=$value; rejects($invalid);
    }
}
foreach(['','unknown','_wpnonce','layout',0]as$key){ $invalid=$defaults; $invalid[$key]='board'; rejects($invalid); }
$invalid=$defaults; $invalid['_wpnonce']=['malformed']; rejects($invalid);

// Persisted corruption falls back as a complete map rather than retaining fragments.
$options=[]; $reads=[];
check(\Weact\CmsBoard::layouts()===$defaults,'Unset board settings must use per-tab defaults');
check(end($reads)[0]==='weact_board_layouts','Wrong settings option read');
$options['weact_board_layouts']=$custom;
check(\Weact\CmsBoard::layouts()===$custom,'Valid persisted layouts ignored');
foreach(array_keys($tabs)as$tab)check(\Weact\CmsBoard::layout($tab)===$custom[$tab],'Per-tab configured layout changed');
check(\Weact\CmsBoard::layout('')===$custom['rescue'],'Empty public layout must alias rescue');
check(\Weact\CmsBoard::layout('all')===$custom['rescue'],'Removed all layout must alias rescue');
check(\Weact\CmsBoard::layout('story')===$custom['rescue'],'Legacy story tab must alias rescue');
check(\Weact\CmsBoard::layout('donations')===$custom['report'],'Legacy donations tab must alias report');
foreach(['unknown','Story',' all','story ','0','<script>']as$tab){
    $refused=false;
    try { \Weact\CmsBoard::layout($tab); } catch(DomainException $expected) { $refused=true; }
    check($refused,'Unknown public layout tab must be rejected');
}
foreach([null,false,'gallery',17,[],['story'=>'feed'],array_replace($custom,['notice'=>'grid']),$custom+['unknown'=>'board']]as$corrupt){
    $options['weact_board_layouts']=$corrupt;
    check(\Weact\CmsBoard::layouts()===$defaults,'Corrupt persisted settings must restore all defaults');
}
check($writes===[],'Public settings read must not write or repair storage');

// Existing four-tab choices are read-only compatibility, never valid new saves.
foreach($layouts as$all)foreach($layouts as$story)foreach($layouts as$notice)foreach($layouts as$report){
    $legacy=compact('all','story','notice','report'); $options['weact_board_layouts']=$legacy;
    $migrated=['rescue'=>$story,'animal_updates'=>$story,'press'=>'feed','notice'=>$notice,'report'=>$report];
    check(\Weact\CmsBoard::layouts()===$migrated,'Legacy four-tab layout choices must map without losing selections');
    check($options['weact_board_layouts']===$legacy && $writes===[],'Legacy settings read must not mutate storage');
    rejects($legacy);
}
// Previous six-tab options remain readable, but never acceptable new saves.
foreach($layouts as$all){
    $legacySix=['all'=>$all]+$custom;$options['weact_board_layouts']=$legacySix;
    check(\Weact\CmsBoard::layouts()===$custom,'Legacy six-tab map must drop only all');
    check($options['weact_board_layouts']===$legacySix && $writes===[],'Legacy six-tab read must preserve storage');
    rejects($legacySix);
}
$legacySix=['all'=>'board']+$custom;
foreach([array_replace($legacySix,['press'=>'grid']),$legacySix+['unknown'=>'board']]as$corrupt){
    $options['weact_board_layouts']=$corrupt;
    check(\Weact\CmsBoard::layouts()===$defaults,'Malformed legacy six-tab map must restore complete defaults');
}
$legacy=['all'=>'feed','story'=>'board','notice'=>'gallery','report'=>'feed'];
foreach([$legacy+['unknown'=>'board'],array_diff_key($legacy,['story'=>true]),array_replace($legacy,['story'=>'grid']),
         array_replace($legacy,['report'=>['board']])]as$corrupt){
    $options['weact_board_layouts']=$corrupt;
    check(\Weact\CmsBoard::layouts()===$defaults,'Malformed legacy settings must restore complete current defaults');
}

foreach([[],['manage_options'=>true],['edit_posts'=>true]]as$permissions){
    $caps=$permissions; $events=[];
    check(\Weact\CmsBoard::canManage()===false,'Board management must require dedicated CMS authority');
    check(in_array(['capability','edit_weact_contents'],$events,true),'Board authority must delegate CMS permission');
}
$caps=['edit_weact_contents'=>true];
check(\Weact\CmsBoard::canManage()===true,'Authorized CMS operator cannot configure layouts');
\Weact\CmsBoard::register();
foreach(['admin_menu','admin_post_weact_board_layouts']as$hook){
    check(isset($actions[$hook]),'Required board admin hook missing');
    foreach($actions[$hook]as[$callback])check(is_callable($callback),'Board hook callback is not callable');
}
check(!isset($actions['admin_post_nopriv_weact_board_layouts']),'Anonymous settings save hook must not be registered');
foreach($actions['admin_menu']as[$callback])call_user_func($callback);
check(count($menus)===1,'Board settings must register one native CMS submenu');
check($menus[0]['parent']==='edit.php?post_type=weact_story','Board settings submenu belongs under native stories');
check($menus[0]['capability']==='edit_weact_contents','Submenu capability differs from CMS management');
check(is_callable($menus[0]['callback']),'Board settings screen callback unavailable');
$options['weact_board_layouts']=$custom; $_GET=[];
ob_start(); \Weact\CmsBoard::render(); $screen=ob_get_clean();
$document=new DOMDocument();$old=libxml_use_internal_errors(true);
$document->loadHTML('<?xml encoding="utf-8" ?>'.$screen);libxml_clear_errors();libxml_use_internal_errors($old);
$xpath=new DOMXPath($document);
check($xpath->query('//select')->length===5,'Settings screen must expose five independent tabs');
check($xpath->query('//select[@name="layouts[all]"]')->length===0,'Removed all tab must have no settings control');
foreach($tabs as$key=>$label){
    $select=$xpath->query('//select[@name="layouts['.$key.']"]')->item(0);
    check($select instanceof DOMElement,'Missing category layout control');
    $values=[];$selected=[];foreach($select->getElementsByTagName('option')as$option){
        $values[]=$option->getAttribute('value');if($option->hasAttribute('selected'))$selected[]=$option->getAttribute('value');
    }
    check($values===$layouts,'Each category must offer all three layouts');
    check($selected===[$custom[$key]],'Category select must show its independent saved value');
    check($xpath->query('//label[@for="weact-layout-'.$key.'"]')->item(0)->textContent===$label,'Category control label mismatch');
}

$post=['layouts'=>$custom,'_wpnonce'=>'synthetic-board-nonce'];
foreach([[],['manage_options'=>true],['edit_posts'=>true]]as$permissions){
    resetSave($post,$permissions); refusedSave(403);
    check($writes===[],'Unauthorized settings request wrote option');
    check(!in_array(['nonce','weact_board_layouts'],$events,true),'Permission must refuse before nonce handling');
}
foreach([null,[],['synthetic-board-nonce'],'wrong-nonce']as$nonce){
    resetSave(['layouts'=>$custom,'_wpnonce'=>$nonce]); refusedSave(403);
    check($writes===[],'Invalid settings nonce wrote option');
}
foreach([[],['layouts'=>null],['layouts'=>'board'],['layouts'=>['all'=>'board']],['layouts'=>$custom+['unknown'=>'feed']],['layouts'=>$legacy],['layouts'=>$legacySix]]as$invalid){
    resetSave($invalid+['_wpnonce'=>'synthetic-board-nonce']); refusedSave(400);
    check($writes===[],'Malformed settings request wrote option');
}
resetSave($post); $nonceValid=false; refusedSave(403);
check($writes===[],'Expired nonce must not write settings');

resetSave($post); $options=[];
\Weact\CmsBoard::save();
check(count($writes)===1 && $writes[0][0]==='weact_board_layouts' && $writes[0][1]===$custom,'Save must persist exactly normalized layout map');
check($redirects===[[admin_url('edit.php?post_type=weact_story&page=weact-board-settings&updated=1'),303]],'Save must redirect to native settings with 303');
$nonceIndex=array_search(['nonce','weact_board_layouts'],$events,true);
$writeIndex=array_search(['write','weact_board_layouts'],$events,true);
check($nonceIndex!==false && $writeIndex!==false && $nonceIndex<$writeIndex,'Nonce validation must precede settings write');
check(in_array(['unslash'],$events,true),'Save must unslash native WordPress request');
check(in_array(['read','weact_board_layouts'],array_slice($events,$writeIndex+1),true),'Save must confirm persisted settings after writing');

// WordPress false can be a successful no-op; readback is the persistence fence.
resetSave($post); $options=['weact_board_layouts'=>$custom]; $writeResult=false; $writePersists=false;
\Weact\CmsBoard::save();
check(count($redirects)===1 && $redirects[0][1]===303,'Unchanged settings update must succeed despite false return');
foreach([false,true]as$result){
    resetSave($post); $options=['weact_board_layouts'=>$defaults]; $writeResult=$result; $writePersists=false;
    refusedSave(500);
    check($options['weact_board_layouts']===$defaults,'Failed settings save altered persisted values');
    check(count($writes)===1,'Persistence failure must not retry unbounded writes');
}
echo 'CMS board assertions passed: '.$assertions."\n";
