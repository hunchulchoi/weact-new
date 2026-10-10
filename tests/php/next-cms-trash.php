<?php
declare(strict_types=1);
namespace {
class WP_Post {public int $ID=10,$post_author=7;public string $post_type='weact_story',$post_status='draft',$post_password='',$post_name='cms-original',$post_date='2026-10-10 09:00:00',$post_date_gmt='2026-10-10 00:00:00';}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]) {}}
$actor=7;$enabled=true;$allowed=true;$meta=['_weact_public_id'=>'b1421946-9047-4c01-b648-994433365967','_weact_next_cms_fixture_run'=>'a1421946-9047-4c01-b648-994433365967'];
$grant=['version'=>1,'run'=>$meta['_weact_next_cms_fixture_run'],'resources'=>['stories.rescue'],'actions'=>['trash','untrash'],'expiresAt'=>time()+300];
function get_current_user_id(){return $GLOBALS['actor'];}function get_post_meta($id,$key,$single=true){$v=$GLOBALS['meta'][$key]??null;return $single?($v??''):($v===null?[]:[$v]);}function get_user_meta($id,$key,$single=true){return $GLOBALS['grant'];}
function wp_slash($v){return $v;}
$checks=0;function check($value,$label){$GLOBALS['checks']++;if(!$value)throw new \RuntimeException($label);}
}
namespace Weact {class CmsCategory {static function category($p){return 'rescue';}}class CmsMutation {static function enabled(){return $GLOBALS['enabled'];}static function error($c,$s){return new \WP_Error($c,'',['status'=>$s]);}}class CmsBridge {static function deletionPermission($p){return $GLOBALS['allowed']?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}}}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsTrash.php';
use Weact\CmsTrash as T;
$post=new WP_Post();$good=$grant;$input=['id'=>'wp:10','resource'=>'stories.rescue','version'=>'sha256:'.str_repeat('a',64),'mutationId'=>'c1421946-9047-4c01-b648-994433365967'];
check(T::input($input)===$input,'exact four field normalized contract');
foreach(['id'=>['wp:01','wp:0','wp:9007199254740992',10], 'resource'=>['about','stories.intro','stories.bad'], 'version'=>['sha256:A',''], 'mutationId'=>['x','c1421946-9047-1c01-b648-994433365967']]as$key=>$bad)foreach($bad as$value){$i=$input;$i[$key]=$value;check(T::input($i)->data['status']===400,'strict '.$key);}
foreach(array_keys($input)as$key){$i=$input;unset($i[$key]);check(T::input($i)->data['status']===400,'missing '.$key);} $i=$input;$i['title']='client body';check(T::input($i)->data['status']===400,'unknown payload rejected');
check(T::authorize($post,'trash')===$good,'separate server authority');check(T::flags($post)===['trash'=>true,'untrash'=>false],'draft flags');
check(T::target($post,'trash')===['status'=>'trash','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt],'trash dates preserved');
check(T::target($post,'untrash')->data['status']===422,'not yet trash');
$post->post_status='publish';check(T::flags($post)===['trash'=>true,'untrash'=>false],'published delete separate');
$meta[T::STATE]=['version'=>1,'status'=>'publish','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt];$post->post_status='trash';
check(T::authorize($post,'trash')===$good,'receipt replay authority valid after state transition');
check(T::target($post,'untrash')===['status'=>'draft','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt],'published undo becomes draft');check(T::flags($post)===['trash'=>false,'untrash'=>true],'trash flags');
check(T::target($post,'trash')->data['status']===422,'repeat new operation refuses');
$state=$meta[T::STATE];foreach(['version'=>2,'status'=>'future','date'=>'changed','extra'=>true]as$key=>$value){$meta[T::STATE]=$state;$meta[T::STATE][$key]=$value;check(T::target($post,'untrash')->data['status']===422,'invalid retained state');}$meta[T::STATE]=$state;
foreach(['version'=>2,'run'=>'d1421946-9047-4c01-b648-994433365967','resources'=>['stories.press'],'actions'=>['trash','trash'],'expiresAt'=>time()-1,'extra'=>true]as$key=>$value){$grant=$good;$grant[$key]=$value;check(T::authorize($post,'untrash')->data['status']===403,'invalid grant '.$key);}$grant=$good;
$grant['actions']=['trash'];check(T::authorize($post,'untrash')->data['status']===403,'trash never implies undo');$grant=$good;
$actor=8;check(T::authorize($post,'trash')->data['status']===403,'owner actor only');$actor=7;$allowed=false;check(T::authorize($post,'trash')->data['status']===403,'personal deletion permission');$allowed=true;
$enabled=false;check(T::flags($post)===['trash'=>false,'untrash'=>false],'disabled masks flags');$enabled=true;
foreach(['post_type'=>'weact_page','post_status'=>'future','post_password'=>'secret']as$key=>$value){$bad=clone$post;$bad->$key=$value;check(T::authorize($bad,'trash')->data['status']===403,'protected owner');}
$filter=T::slugFilter($post,['status'=>'trash']);$data=['post_type'=>'weact_story','post_status'=>'trash','post_name'=>'cms-original__trashed'];
check($filter($data,[],['ID'=>10],true)['post_name']==='cms-original','scoped native filter preserves canonical slug');
check($filter($data,[],['ID'=>11],true)===$data,'unrelated owner slug untouched');check($filter($data,[],['ID'=>10],false)===$data,'no unrelated creation override');
$data['post_status']='publish';check($filter($data,[],['ID'=>10],true)===$data,'unexpected state not overridden');
$meta['_wp_trash_meta_time']=time();check(T::target($post,'untrash')->data['status']===422,'native purge metadata rejects controlled undo');unset($meta['_wp_trash_meta_time']);
echo 'Next CMS trash '.$checks." assertions passed\n";
}
