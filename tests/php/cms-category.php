<?php
declare(strict_types=1);
class WP_Post {public int $ID=1;public string $post_type='weact_story';}
$meta=[];function get_post_meta($id,$key,$single=true){global$meta;return$meta[$id][$key]??'';}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
function check($ok,$message){if(!$ok)throw new RuntimeException($message);}
use Weact\CmsCategory as C;
check(array_keys(C::TABS)===['rescue','animal_updates','press','notice','report'],'Original board taxonomy');
foreach([''=>'all','all'=>'all','story'=>'rescue','donations'=>'report']as$in=>$out)check(C::normalizeTab($in)===$out,'Canonical aliases');
foreach(array_keys(C::TABS)as$tab)check(C::normalizeTab($tab)===$tab,'Canonical tab unchanged');
try{C::normalizeTab('unknown');throw new RuntimeException('Unknown tab accepted');}catch(DomainException $expected){}
foreach([['act',16,'rescue','base'],['thehome',18,'animal_updates','base'],['press',19,'press','base'],['news',7,'notice','base'],['donateHistory',8,'report','default']]as[$name,$board,$tab,$base]){
 $u="https://weactkorea.org/$base/board/{$name}_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=$board";
 check(C::fromSource($u)===$tab,'Source board inference');
 check(C::fromSource(str_replace('com_board_basic=read_form&com_board_idx=1&com_board_id='.$board,'com_board_id='.$board.'&com_board_idx=1&com_board_basic=read_form',$u))===$tab,'Source query order inference');
 foreach([str_replace('https:','http:',$u),$u.'&tracking=1',str_replace('com_board_id='.$board,'com_board_id=99',$u),$u.'#x']as$bad)check(C::fromSource($bad)===null,'Invalid source classification');
 $meta[1]=['_weact_source_url'=>$u];check(C::category(new WP_Post())===$tab,'Legacy source classification');
 $meta[1]['_weact_cms_import_source_url']=$u;$meta[1]['_weact_source_url']='';check(C::category(new WP_Post())===$tab,'Immutable import source survives cleared public link');
 $meta[1]['_weact_board_tab']='notice';check(C::category(new WP_Post())==='notice','Editorial category overrides source');
}
$canonical='https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=19';
check(C::sourceIdentity($canonical)===['board'=>19,'idx'=>70,'url'=>$canonical],'Exact composite source identity');
check(C::sourceIdentity('https://weactkorea.org/base/board/press_read.php?com_board_id=19&com_board_idx=70&com_board_basic=read_form')===['board'=>19,'idx'=>70,'url'=>$canonical],'Canonical query identity independent of order');
foreach([$canonical.'&com_board_idx=1',str_replace('idx=70','idx=01',$canonical),str_replace('idx=70','idx='.str_repeat('9',50),$canonical)]as$bad)check(C::sourceIdentity($bad)===null,'Invalid composite source identity');
foreach(['story'=>'rescue','notice'=>'notice','report'=>'report',''=>'rescue']as$kind=>$tab){$meta[1]=['_weact_content_kind'=>$kind];check(C::category(new WP_Post())===$tab,'Legacy kind fallback');}
foreach(['rescue'=>'story','animal_updates'=>'story','press'=>'story','notice'=>'notice','report'=>'report']as$tab=>$kind)check(C::kind($tab)===$kind,'Compatible read model kind');
class FakeDb {public string $prefix='synthetic_';public string $last_error='';public string $query='';public $rows=['1','2','2'];function prepare($q,...$values){foreach($values as$v)$q=preg_replace('/%s/',"'".str_replace("'","''",$v)."'",$q,1);return$q;}function get_col($q){$this->query=$q;return$this->rows;}}
$wpdb=new FakeDb();check(C::matchingIds('press')===[1,2],'Only unique native IDs returned');
foreach(['synthetic_posts','synthetic_postmeta',"post_type='weact_story'",'_weact_board_tab','_weact_cms_import_source_url','_weact_source_url','_weact_content_kind','CASE','REGEXP']as$s)check(str_contains($wpdb->query,$s),'Missing category SQL fence');
$wpdb->rows=null;try{C::matchingIds('press');throw new RuntimeException('Failed SQL accepted');}catch(RuntimeException $expected){check($expected->getMessage()!=='Failed SQL accepted','SQL must fail');}
$wpdb->prefix='bad;';try{C::matchingIds('press');throw new RuntimeException('Bad prefix accepted');}catch(DomainException $expected){}
echo "CMS category assertions passed\n";
