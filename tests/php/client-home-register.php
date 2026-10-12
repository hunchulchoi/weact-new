<?php
declare(strict_types=1);
$hooks=[];
function add_action($hook,$cb,$priority=10){global $hooks;$hooks[]=[$hook,$cb,$priority];}
function add_option(...$a){return true;}
function delete_option(...$a){}
function get_posts(...$a){return [];}
function wp_insert_post(...$a){return 1;}
function is_wp_error($v){return false;}
require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientHome.php';
Weact\ClientHome::register();
if(count($hooks)!==1 || $hooks[0][0]!=='init' || $hooks[0][2]!==40)throw new RuntimeException('init40 missing');
if($hooks[0][1]!==[Weact\ClientHome::class,'ensure'])throw new RuntimeException('ensure callback missing');
echo "register ok\n";
