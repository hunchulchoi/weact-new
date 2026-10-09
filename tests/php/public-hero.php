<?php
namespace Weact {final class Policy {public static function publicTabWhere(string $tab,string $alias='a'):string{return "$alias.publication_status='published' AND $alias.protection_status='in_care' AND $alias.deleted_at IS NULL AND $alias.is_hall_of_fame=0 AND $alias.adoption_status='available' AND $alias.application_status='open'";}}}
namespace {
define('ARRAY_A','ARRAY_A');function rest_url($path){return'https://weact.test/wp-json/'.$path;}
class Db {public string $prefix='weactnew_',$last_error='';public string $sql='';public $row=null;public function get_row($sql,$mode){$this->sql=$sql;return$this->row;}}
require __DIR__.'/../../wp-content/plugins/weact-core/src/PublicHero.php';
$db=new Db();if(\Weact\PublicHero::image($db)!==null)throw new RuntimeException('Unavailable image must have no synthetic fallback');
$db->row=['owner'=>'00000000-0000-4000-8000-000000000001','revision'=>2,'asset'=>'00000000-0000-4000-8000-000000000002','asset_version'=>1,'sha256'=>str_repeat('a',64),'variant'=>'detail_1600','width_px'=>1600,'height_px'=>1000,'name'=>'온유','alt_text'=>''];
$hero=\Weact\PublicHero::image($db);if(!$hero || !str_contains($hero['src'],'/media/animal/') || str_contains($hero['src'],'original') || $hero['width']!==1600)throw new RuntimeException('Only digest fenced derivative used');
foreach(["m.rights_status='authorized'","source_system='weact_public'",'mapping_status=\'mapped\'','m.deleted_at IS NULL',"a.application_status='open'"]as$fence)if(!str_contains($db->sql,$fence))throw new RuntimeException('Missing real-source fence');
$db->row['sha256']='invalid';if(\Weact\PublicHero::image($db)!==null)throw new RuntimeException('Invalid image digest accepted');
$db->row=null;$db->last_error='database details';if(\Weact\PublicHero::image($db)!==null)throw new RuntimeException('DB error fallback');
function is_user_logged_in(){return false;}function current_user_can($cap){return false;}
$config=['view'=>'home','asset_url'=>'/assets','asset_versions'=>['style.css'=>'1','assets/site.js'=>'1'],'home_url'=>'/','api_url'=>'/api','animal'=>null,'news'=>[],'real_data'=>true];
ob_start();require __DIR__.'/../../wp-content/themes/weact/template.php';$html=ob_get_clean();
if(str_contains($html,'hero-synthetic')||str_contains($html,'합성')||str_contains($html,'class="hero-image"'))throw new RuntimeException('Missing real image must have no synthetic fallback');
$config['hero_image']=$hero;$config['hero_image']['alt']='" onerror="alert(1)';
ob_start();require __DIR__.'/../../wp-content/themes/weact/template.php';$html=ob_get_clean();
if(!str_contains($html,'class="hero-image"')||!str_contains($html,'/media/animal/')||str_contains($html,'alt="" onerror='))throw new RuntimeException('Real hero delivery/escaping failed');
echo "Real public hero and theme assertions passed\n";
}
