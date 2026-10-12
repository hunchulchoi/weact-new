<?php
namespace Weact {final class Cms {public const PAGE_KEYS=['home','about'];} final class ClientPolicy {public static function isClient(){return false;}}}
namespace {
$posts=[];$options=[];$hooks=[];
function add_action($name,$callback,$priority=10,$args=1){$GLOBALS['hooks'][$name]=$callback;}
function get_posts($args){return $GLOBALS['posts'];}
function add_option($key,$value,$deprecated='',$autoload=false){if(isset($GLOBALS['options'][$key]))return false;$GLOBALS['options'][$key]=$value;return true;}
function delete_option($key){unset($GLOBALS['options'][$key]);}
function wp_insert_post($data,$error=false){$GLOBALS['posts'][]=(object)$data;return count($GLOBALS['posts']);}
function is_wp_error($value){return false;}
require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientHome.php';
\Weact\ClientHome::ensure();if(count($posts)!==1 || $posts[0]->post_name!=='home' || $posts[0]->post_status!=='publish')throw new \RuntimeException('Canonical home missing');
if($posts[0]->post_title!=="우리는 생명을\n끝까지 지킵니다." || !str_contains($posts[0]->post_excerpt,'구조의 순간'))throw new \RuntimeException('Existing home copy changed');
\Weact\ClientHome::ensure();if(count($posts)!==1)throw new \RuntimeException('Duplicate home');
$posts=[];\Weact\ClientHome::ensure();if(count($posts)!==0)throw new \RuntimeException('Deleted home resurrected');
echo "Canonical home assertions passed\n";
}
