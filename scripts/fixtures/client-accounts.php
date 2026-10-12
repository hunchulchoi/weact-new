<?php
declare(strict_types=1);
// Explicit owned stage fixture only. stdout credentials must be captured, never logged.
global $wpdb;
$run=getenv('WEACT_TEST_RUN_ID');$mode=getenv('WEACT_TEST_MODE')?:'setup';
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1'
    || getenv('WEACT_CLIENT_ACCOUNTS_TEST_ALLOW')!=='1' || getenv('WEACT_DATA_SCOPE')!=='weact-new'
    || $wpdb->prefix!=='weactnew_' || !is_string($run)
    || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D',$run)
    || !class_exists(\Weact\ClientAccounts::class))throw new RuntimeException('Explicit client accounts stage scope required');
$tag='client-accounts-'.str_replace('-','',$run);$key='weact_fixture_'.$tag;
$lock='weact-fixture-'.substr(hash('sha256',$run),0,32);
if((string)$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s,5)',$lock))!=='1')throw new RuntimeException('Owned fixture lock unavailable');
try{
    $admins=get_users(['role'=>'administrator','number'=>100,'orderby'=>'ID','order'=>'ASC']);$administrator=null;
    foreach($admins as$u)if(\Weact\ClientPolicy::isDeveloper($u) && get_user_meta($u->ID,'_weact_client_disabled',true)!=='1'
        && !str_starts_with($u->user_login,'client-')){$administrator=$u;break;}
    if(!$administrator)throw new RuntimeException('Existing developer unavailable');
    wp_set_current_user($administrator->ID); // Existing account is only the trusted CLI actor; never changed.
    $policy=static function(bool $create=false,bool $delete=false):array{
        return \Weact\ClientPolicy::normalize(['version'=>1,'resources'=>['stories.rescue'=>['view'=>true]],
            'accounts'=>compact('create','delete'),'donations'=>false]);
    };
    $policies=['create'=>$policy(true),'delete'=>$policy(false,true),'both'=>$policy(true,true),'neither'=>$policy()];
    $snapshot=static function(array $owned=[]):array{
        $out=[];foreach(get_users(['number'=>1001,'orderby'=>'ID','order'=>'ASC'])as$u){
            if(in_array((int)$u->ID,$owned,true))continue;
            $out[(string)$u->ID]=hash('sha256',serialize([$u->user_login,$u->roles,
                metadata_exists('user',$u->ID,\Weact\ClientPolicy::META),get_user_meta($u->ID,\Weact\ClientPolicy::META,true),
                get_user_meta($u->ID,'_weact_client_disabled',true)]));
        }if(count($out)>1000)throw new RuntimeException('Fixture account bound exceeded');return$out;
    };
    $save=static function(array $s)use($key):void{update_option($key,$s,false);if(get_option($key)!==$s)throw new RuntimeException('Owned fixture journal write failed');};
    $load=static function()use($key,$run,$tag):array{
        $s=get_option($key);if(!is_array($s) || ($s['run_id']??null)!==$run || ($s['tag']??null)!==$tag)throw new RuntimeException('Owned fixture journal unavailable');
        foreach($s['users']as$name=>$id){$u=get_userdata($id);
            if(!$u || $u->user_login!==$tag.'-'.$name || $u->user_email!==$tag.'-'.$name.'@demo.invalid'
                || $u->display_name!==$tag.' '.$name || get_user_meta($id,'_weact_client_fixture_run',true)!==$run)
                throw new RuntimeException('Owned fixture user mismatch');
        }return$s;
    };
    $assertions=0;
    $check=static function(bool $ok,string $label)use(&$assertions):void{if(!$ok)throw new RuntimeException('Owned account assertion: '.$label);$assertions++;};
    $payload=[];$raw=getenv('WEACT_TEST_PAYLOAD');
    if($raw!==false){$payload=json_decode($raw,true);if(!is_array($payload))throw new RuntimeException('Owned fixture payload invalid');}
    // Scoped to exact UUID fixture recipients; no real invitation or external SMTP.
    $mailFilter=static function($pre,$mail)use($tag){
        $to=$mail['to']??[];if(is_string($to))$to=array_map('trim',explode(',',$to));
        if(is_array($to) && count($to)===1 && is_string($to[0])
            && preg_match('/^'.preg_quote($tag,'/').'-[a-z-]+@demo\.invalid$/D',$to[0]))return false;
        return$pre;
    };
    add_filter('pre_wp_mail',$mailFilter,PHP_INT_MAX,2);
    $request=static function(int $actor,string $method,string $route,array $body=[],bool $nonce=true):\WP_REST_Response{
        clean_user_cache($actor);wp_cache_delete($actor,'user_meta');wp_set_current_user($actor);
        $r=new \WP_REST_Request($method,str_starts_with($route,'/')?$route:'/weact/v1/manage/'.$route);
        $r->set_header('X-WP-Nonce',$nonce?wp_create_nonce('wp_rest'):'invalid');
        if($method!=='GET'){$r->set_header('Content-Type','application/json');$r->set_body(wp_json_encode($body));}
        return rest_do_request($r);
    };
    $password=static function(string $name)use($payload):string{
        $p=$payload['passwords'][$name]??null;if(!is_string($p) || strlen($p)<16 || strlen($p)>256)throw new RuntimeException('Owned credential unavailable');return$p;
    };
    if($mode==='setup'){
        if(get_option($key,false)!==false)throw new RuntimeException('Owned fixture duplicate run');
        $s=['run_id'=>$run,'tag'=>$tag,'users'=>[],'posts'=>[],'external'=>$snapshot()];$save($s);$credentials=[];
        foreach(['developer','create','delete','both','neither']as$name){
            $login=$tag.'-'.$name;if(username_exists($login) || email_exists($login.'@demo.invalid'))throw new RuntimeException('Owned fixture identity collision');
            $p=wp_generate_password(32,true,true);$id=wp_insert_user(['user_login'=>$login,'user_pass'=>$p,'user_email'=>$login.'@demo.invalid',
                'display_name'=>$tag.' '.$name,'role'=>$name==='developer'?'administrator':'weact_client',
                'meta_input'=>['_weact_client_fixture_run'=>$run]]);
            if(is_wp_error($id))throw new RuntimeException('Owned fixture user creation failed');
            $s['users'][$name]=(int)$id;$save($s);
            if($name!=='developer'){update_user_meta($id,\Weact\ClientPolicy::META,$policies[$name]);
                $check(\Weact\ClientPolicy::policy(get_userdata($id))===$policies[$name],'setup policy');}
            $credentials[$name]=['id'=>(int)$id,'username'=>$login,'password'=>$p];
        }
        $id=wp_insert_post(['post_type'=>'weact_story','post_status'=>'draft','post_author'=>$s['users']['neither'],
            'post_name'=>$tag.'-story','post_title'=>$tag.' story','post_content'=>'<!-- wp:paragraph --><p>계정 검증용 합성 구조 소식입니다.</p><!-- /wp:paragraph -->',
            'meta_input'=>['_weact_client_fixture_run'=>$run,'_weact_fixture_tag'=>$tag,'_weact_board_tab'=>'rescue','_weact_content_kind'=>'story']],true);
        if(is_wp_error($id))throw new RuntimeException('Owned fixture story creation failed');
        $s['posts']['story']=['id'=>(int)$id,'public_id'=>get_post_meta($id,'_weact_public_id',true),'author'=>$s['users']['neither']];$save($s);
        $target=$s['users']['neither'];\WP_Session_Tokens::get_instance($target)->create(time()+3600);
        $application=\WP_Application_Passwords::create_new_application_password($target,['name'=>$tag.' owned app']);
        $check(!is_wp_error($application),'owned application password');
        echo 'WEACT_CLIENT_ACCOUNTS_FIXTURE_JSON='.wp_json_encode(['run_id'=>$run,'fixture_tag'=>$tag,'users'=>$credentials,'story'=>$s['posts']['story']])."\n";return;
    }
    if($mode==='cleanup' && get_option($key,false)===false){echo "Owned accounts fixture cleanup complete (already clean)\n";return;}
    $s=$load();$ids=array_values($s['users']);
    $check($snapshot($ids)===$s['external'],'external roles and policies unchanged');
    if($mode==='accept'){
        foreach(['create','delete','both','neither']as$name){
            $r=$request($s['users'][$name],'GET','client-accounts');$allowed=$name!=='neither';
            $check($r->get_status()===($allowed?200:403),'separate delegate access');
            if($allowed){$d=$r->get_data();$check($d['operations']===$policies[$name]['accounts'],'exact independent delegation');
                foreach($d['clients']as$row)$check(!array_intersect(['email','policy','etag'],array_keys($row)),'no delegated private policy');}
            $check($request($s['users'][$name],'GET','client-permissions')->get_status()===403,'developer-only policy');
            $body=['login'=>$tag.'-made-'.$name,'email'=>$tag.'-made-'.$name.'@demo.invalid','display_name'=>$tag.' made-'.$name,'profile'=>'minimal','current_password'=>$password($name)];
            $r=$request($s['users'][$name],'POST','client-accounts',$body);$can=in_array($name,['create','both'],true);
            $check($r->get_status()===($can?201:403),'separate creation permission');
            if($can){$new=$r->get_data()['id'];wp_set_current_user($administrator->ID);
                $u=get_userdata($new);$check($u && $u->user_login===$body['login'] && $u->user_email===$body['email'] && $u->roles===['weact_client'],'minimal role');
                update_user_meta($new,'_weact_client_fixture_run',$run);$s['users']['made-'.$name]=(int)$new;$save($s);
                $check(\Weact\ClientPolicy::policy($u)===\Weact\ClientPolicy::normalize(['version'=>1]),'minimal policy');
                $check(!array_filter($u->allcaps,static fn($v,$k)=>$v && in_array($k,['manage_options','create_users','delete_users','promote_users'],true),ARRAY_FILTER_USE_BOTH),'no elevated caps');
            }
        }
        $actor=$s['users']['create'];$body=['login'=>$tag.'-bad','email'=>$tag.'-bad@demo.invalid','display_name'=>$tag.' bad','profile'=>'minimal','current_password'=>$password('create')];
        $check($request($actor,'POST','client-accounts',$body,false)->get_status()===403,'create nonce');
        $check($request($actor,'POST','client-accounts',array_replace($body,['current_password'=>'invalid']))->get_status()===403,'create current password');
        foreach([['role'=>'administrator'],['capabilities'=>['manage_options'=>true]],['policy'=>$policy(true,true)],['profile'=>'administrator']]as$extra)
            $check($request($actor,'POST','client-accounts',array_replace($body,$extra))->get_status()===400,'arbitrary role profile and policy denied');
        $target=$s['users']['neither'];
        $check($request($s['users']['create'],'DELETE','client-accounts/'.$target,['current_password'=>$password('create')])->get_status()===403,'create delegate cannot disable');
        foreach(['delete','both']as$name){$a=$s['users'][$name];$body=['current_password'=>$password($name)];
            $check($request($a,'DELETE','client-accounts/'.$a,$body)->get_status()===403,'cannot self disable');
            $check($request($a,'DELETE','client-accounts/'.$s['users']['developer'],$body)->get_status()===403,'cannot disable developer');
        }
        $check($request($s['users']['delete'],'DELETE','client-accounts/'.$target,['current_password'=>'invalid'])->get_status()===403,'disable password');
        $check($request($s['users']['delete'],'DELETE','client-accounts/'.$target,['current_password'=>$password('delete')],false)->get_status()===403,'disable nonce');
        // Native profile metadata injection must never change delegated rights or role.
        wp_set_current_user($s['users']['create']);$actor=$s['users']['create'];
        foreach([\Weact\ClientPolicy::META=>$policy(true,true),'_weact_client_disabled'=>'1',$wpdb->prefix.'capabilities'=>['administrator'=>true],$wpdb->prefix.'user_level'=>10]as$k=>$v)
            $check(update_user_meta($actor,$k,$v)===false,'protected native metadata');
        $check(delete_user_meta($actor,\Weact\ClientPolicy::META)===false,'cannot delete own policy');
        $check(add_user_meta($actor,\Weact\ClientPolicy::META,$policy(true,true))===false,'cannot append own policy');
        $check($request($actor,'PATCH','/wp/v2/users/me',['roles'=>['administrator'],
            'meta'=>[\Weact\ClientPolicy::META=>$policy(true,true)]])->get_status()===403,'native user profile privilege injection denied');
        $check($request($actor,'PATCH','/wp/v2/users/'.$actor,['roles'=>['administrator']])->get_status()===403,'native user endpoint denied');
        clean_user_cache($actor);$check(get_userdata($actor)->roles===['weact_client'] && \Weact\ClientPolicy::policy(get_userdata($actor))===$policies['create'],'delegated identity intact');
        $dev=$s['users']['developer'];$check($request($dev,'GET','client-permissions')->get_status()===200,'developer regression');
        wp_set_current_user($dev);$check(current_user_can('manage_options') && current_user_can('create_users'),'developer native powers');
        $audit=get_user_meta($s['users']['create'],'_weact_client_audit',false);$check(count($audit)>=1,'creation audit');
        foreach($audit as$event)$check(!array_diff(array_keys($event),['action','actor_id','target_id','at','changes']),'audit has no secrets');
        wp_set_current_user($administrator->ID);$check($snapshot(array_values($s['users']))===$s['external'],'external accounts preserved');
        echo "Owned accounts native assertions passed: $assertions\n";return;
    }
    if($mode==='verify-disabled'){
        $id=$s['users']['neither'];$u=get_userdata($id);
        $check($u && $u->roles===['weact_client'] && get_user_meta($id,'_weact_client_disabled',true)==='1','soft disable preserves identity');
        $check(\WP_Session_Tokens::get_instance($id)->get_all()===[],'sessions revoked');
        $check(\WP_Application_Passwords::get_user_application_passwords($id)===[],'application credentials revoked');
        $p=get_post($s['posts']['story']['id']);$check($p && (int)$p->post_author===$id && $p->post_title===$tag.' story'
            && $p->post_content==='<!-- wp:paragraph --><p>계정 검증용 합성 구조 소식입니다.</p><!-- /wp:paragraph -->','authored content preserved');
        $check($request($id,'GET','client-accounts')->get_status()===403,'disabled REST denied');
        echo "Owned accounts disabled assertions passed: $assertions\n";return;
    }
    if($mode==='last-manager'){
        // Fail closed if a real delegated manager exists; never revoke a real policy to force this case.
        foreach(get_users(['role'=>'weact_client','number'=>1001])as$u)if(!in_array((int)$u->ID,$ids,true)
            && get_user_meta($u->ID,'_weact_client_disabled',true)!=='1'){
            $p=\Weact\ClientPolicy::policy($u);$check(!$p['accounts']['create'] && !$p['accounts']['delete'],'no external delegated manager prerequisite');
        }
        wp_set_current_user($administrator->ID);
        foreach($s['users']as$name=>$id)if($name!=='developer')update_user_meta($id,\Weact\ClientPolicy::META,$name==='both'?$policy(true,true):$policy());
        $target=$s['users']['both'];$dev=$s['users']['developer'];
        $check($request($dev,'DELETE','client-accounts/'.$target,['current_password'=>$password('developer')])->get_status()===409,'last manager protected from developer');
        $check(get_user_meta($target,'_weact_client_disabled',true)!=='1','last manager remains active');
        echo "Owned accounts last-manager assertions passed: $assertions\n";return;
    }
    if($mode!=='cleanup')throw new RuntimeException('Owned fixture mode invalid');
    wp_set_current_user($administrator->ID);
    $posts=get_posts(['post_type'=>'any','post_status'=>['publish','draft','pending','private','future','trash','auto-draft','inherit'],
        'author__in'=>$ids,'numberposts'=>101,'suppress_filters'=>true]);
    $check(count($posts)<=100,'cleanup content bound');$known=array_column($s['posts'],'id');
    foreach($posts as$p)$check(in_array((int)$p->ID,$known,true) && get_post_meta($p->ID,'_weact_client_fixture_run',true)===$run
        && get_post_meta($p->ID,'_weact_fixture_tag',true)===$tag,'cleanup post ownership');
    $projections=[];
    foreach($s['posts']as$record){$p=get_post($record['id']);
        $check($p && (int)$p->post_author===$record['author'] && $p->post_title===$tag.' story'
            && get_post_meta($p->ID,'_weact_client_fixture_run',true)===$run && get_post_meta($p->ID,'_weact_public_id',true)===$record['public_id'],'cleanup exact story');
        $row=$wpdb->get_row($wpdb->prepare("SELECT id,author_ref,slug FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$record['public_id']),ARRAY_A);
        if($row){$check($row['author_ref']==='wp:'.$record['author'] && $row['slug']==='cms-'.$record['public_id'],'cleanup exact projection');
            foreach(['animal_content','content_media','external_links']as$table)$check((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_$table WHERE content_id=%d",$row['id']))===0,'cleanup no external content reference');}
        $projections[$record['id']]=$row;
    }
    // Validate all objects first; only exact UUID ownership is destructive below.
    foreach($s['posts']as$record){wp_delete_post($record['id'],true);$check(!get_post($record['id']),'owned story removed');
        $row=$projections[$record['id']];if($row)$check($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$row['id'],'public_id'=>$record['public_id'],
            'author_ref'=>'wp:'.$record['author'],'slug'=>'cms-'.$record['public_id']])===1,'owned projection removed');}
    require_once ABSPATH.'wp-admin/includes/user.php';
    foreach($ids as$id)$check(wp_delete_user($id) && !get_userdata($id),'owned user removed');
    $check($snapshot()===$s['external'],'external accounts unchanged after cleanup');
    delete_option($key);$check(get_option($key,false)===false,'owned journal removed');
    echo "Owned accounts fixture cleanup complete: $assertions\n";
}finally{
    if(isset($mailFilter))remove_filter('pre_wp_mail',$mailFilter,PHP_INT_MAX);
    $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)',$lock));
}
