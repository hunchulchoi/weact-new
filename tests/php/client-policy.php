<?php
class WP_User{public array $roles;public int $ID;public function __construct($id,$roles=['weact_client']){$this->ID=$id;$this->roles=$roles;}}
class WP_Post{public int $ID=1,$post_parent=0,$post_author=1;public string $post_type='weact_story',$post_name='story',$post_status='draft';}
$users=[1=>new WP_User(1),2=>new WP_User(2),3=>new WP_User(3,['administrator'])];$meta=[];$postmeta=[];
function wp_get_current_user(){global$users;return$users[1];}
function get_userdata($id){global$users;return$users[$id]??false;}
function get_user_meta($id,$key,$single=true){global$meta;return$meta[$id][$key]??'';}
function get_post_meta($id,$key,$single=true){global$postmeta;return$postmeta[$id][$key]??'';}
function user_can($user,$cap){return in_array('administrator',$user->roles,true);}
function home_url($path='/'){return'https://weact.test/';}
function admin_url($path=''){return'https://weact.test/wp-admin/'.$path;}
function add_query_arg($key,$value,$url){return$url.'?'.$key.'='.urlencode($value);}
namespace_placeholder:
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientPolicy.php';
function check($ok,$message){if(!$ok)throw new RuntimeException($message);}
use Weact\ClientPolicy as P;
$raw=['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'create'=>true,'edit'=>true,'delete'=>false],'about'=>['view'=>true,'edit'=>true],'stories.press'=>['view'=>true,'edit'=>'true'],'evil'=>['view'=>true]],'accounts'=>['create'=>true,'delete'=>false],'donations'=>false];
$meta[1][P::META]=$raw;
check(P::allows('stories.rescue','edit'),'Own resource edit allowed');check(!P::allows('stories.press','edit'),'String boolean refused');check(!P::allows('stories.press','delete'),'Missing operation denies');check(!P::allows('evil','view'),'Unknown resource denied');check(!P::allows('stories.rescue','destroy'),'Unknown operation denied');check(!P::allows('adopt','view'),'Default resource denied');check(!P::allows('about','create') && !P::allows('about','delete'),'Fixed page create/delete N/A');
check(!P::allows('stories.rescue','edit',$users[2]),'Second client unset denies');check(P::allows('stories.press','delete',$users[3]),'Developer preserves full maintenance');
$normalized=P::normalize($raw);check(!isset($normalized['resources']['evil']),'Unknown keys discarded');check($normalized['accounts']['create']===true && !$normalized['donations'],'Account permission independent of donation');
$post=new WP_Post();$postmeta[1]['_weact_board_tab']='rescue';check(P::resourceForPost($post)==='stories.rescue','Exact board resource');check(P::canPost($post,'edit', $users[1]),'Own category object edit');$postmeta[1]['_weact_board_tab']='press';check(!P::canPost($post,'edit',$users[1]),'Object category cannot bypass');
$post->post_type='weact_page';$post->post_name='about';check(P::resourceForPost($post)==='about','Fixed page mapping');$post->post_name='fixture';$postmeta[1]['_weact_menu_resource']='about';check(P::resourceForPost($post)==='about','Developer mapped additional page');
$post->post_type='post';check(P::resourceForPost($post)===null,'Unmanaged post denied');
$meta[1][P::META]['resources']['stories.rescue']['edit']=false;check(!P::allows('stories.rescue','edit'),'Permission revocation applies immediately');
check(P::mappedCaps(['edit_posts'],'manage_options',1,[])===['do_not_allow'],'Client cannot escalate');check(P::mappedCaps(['edit_posts'],'manage_options',3,[])===['edit_posts'],'Full admin caps preserved');
echo "Client policy assertions passed\n";
