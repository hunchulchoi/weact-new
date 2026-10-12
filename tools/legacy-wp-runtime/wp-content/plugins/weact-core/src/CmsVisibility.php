<?php
declare(strict_types=1);
namespace Weact;

/** Explicit owned-fixture visibility; scheduled publication uses fresh server authority. */
final class CmsVisibility
{
    public const PLAN='_weact_next_cms_schedule';
    private const GRANT='_weact_next_cms_fixture_visibility_grant';
    private const RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
    private const ACTIONS=['private','draft','schedule','cancelSchedule','editPrivate','editScheduled','runSchedule'];
    private const UUID='/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D';
    private static ?array $worker=null;
    public static function register(): void
    {
        add_action('init',[self::class,'reconcile'],30);
        add_action('weact_next_cms_publish_fixture',static function($id,$job){if(is_int($id) && is_string($job))self::runDue($id,$job);},10,2);
        // Core's callback publishes through raw SQL, bypassing our guarded CAS writer.
        remove_action('publish_future_post','check_and_publish_future_post',10);
        add_action('publish_future_post',static function($id){
            if(get_post_meta((int)$id,'_weact_next_cms_fixture_run',true)==='')check_and_publish_future_post($id);
        },10,1);
    }
    private static function utc($value): ?\DateTimeImmutable
    {
        if(!is_string($value) || !preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/D',$value))return null;
        $d=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z',$value,new \DateTimeZone('UTC'));
        return $d && $d->format('Y-m-d\TH:i:s\Z')===$value?$d:null;
    }
    public static function scheduledAt(\WP_Post $post): ?string
    {
        $value=str_replace(' ','T',$post->post_date_gmt).'Z';return $post->post_status==='future' && self::utc($value)?$value:null;
    }
    public static function input(array $input): array|\WP_Error
    {
        $intent=$input['intent']??null;$keys=['id','resource','version','intent','mutationId'];if($intent==='schedule')$keys[]='scheduledAt';
        $actual=array_keys($input);$expected=$keys;sort($actual);sort($expected);
        if($actual!==$expected || !is_string($input['id']??null) || !preg_match('/^wp:[1-9][0-9]{0,15}$/D',$input['id']) || (int)substr($input['id'],3)>9007199254740991
            || !is_string($input['resource']??null) || !in_array($input['resource'],self::RESOURCES,true)
            || !is_string($input['version']??null) || !preg_match('/^sha256:[a-f0-9]{64}$/D',$input['version'])
            || !is_string($intent) || !(in_array($intent,['private','draft','schedule','cancelSchedule'],true) || ($intent==='runSchedule' && self::$worker!==null && $input['id']==='wp:'.self::$worker['id'] && $input['resource']===self::$worker['resource'] && ($input['mutationId']??null)===self::$worker['job']))
            || !is_string($input['mutationId']??null) || !preg_match(self::UUID,$input['mutationId'])
            || ($intent==='schedule' && !self::utc($input['scheduledAt']??null)))return CmsMutation::error('INVALID_REQUEST',400);
        $out=[];foreach($keys as$key)$out[$key]=$input[$key];return $out;
    }
    public static function authorize(\WP_Post $post,string $action): array|\WP_Error
    {
        $actor=get_current_user_id();$run=get_post_meta($post->ID,'_weact_next_cms_fixture_run',true);$uuid=get_post_meta($post->ID,'_weact_public_id',true);$resource='stories.'.CmsCategory::category($post);
        if(!CmsMutation::enabled() || $actor<1 || $post->post_type!=='weact_story' || !in_array($post->post_status,['draft','publish','private','future'],true)
            || (int)$post->post_author!==$actor || $post->post_password!=='' || !in_array($action,self::ACTIONS,true)
            || !is_string($run) || !preg_match(self::UUID,$run) || !is_string($uuid) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid))return CmsMutation::error('FORBIDDEN',403);
        $permission=CmsBridge::visibilityPermission($post,$action);if($permission instanceof \WP_Error)return $permission;
        $g=get_user_meta($actor,self::GRANT,true);
        if(!is_array($g) || count($g)!==5 || array_diff(array_keys($g),['version','run','resources','actions','expiresAt']) || ($g['version']??null)!==1 || ($g['run']??null)!==$run
            || !is_int($g['expiresAt']??null) || $g['expiresAt']<=time() || $g['expiresAt']>time()+3600)return CmsMutation::error('FORBIDDEN',403);
        foreach(['resources'=>self::RESOURCES,'actions'=>self::ACTIONS]as$key=>$known){
            if(!is_array($g[$key]??null) || !array_is_list($g[$key]) || !$g[$key] || count($g[$key])>count($known))return CmsMutation::error('FORBIDDEN',403);
            $seen=[];foreach($g[$key]as$value){if(!is_string($value) || !in_array($value,$known,true) || isset($seen[$value]))return CmsMutation::error('FORBIDDEN',403);$seen[$value]=true;}
        }
        $needs=match($action){'private','draft'=>['editPrivate'],'schedule'=>['editScheduled','runSchedule'],'cancelSchedule'=>['editScheduled'],'runSchedule'=>['editScheduled','schedule'],default=>[]};
        return in_array($resource,$g['resources'],true) && in_array($action,$g['actions'],true) && !array_diff($needs,$g['actions'])?$g:CmsMutation::error('FORBIDDEN',403);
    }
    public static function flags(\WP_Post $post): array
    {
        return ['private'=>in_array($post->post_status,['draft','publish'],true) && !(self::authorize($post,'private') instanceof \WP_Error),
            'draft'=>$post->post_status==='private' && !(self::authorize($post,'draft') instanceof \WP_Error),
            'schedule'=>$post->post_status==='draft' && !(self::authorize($post,'schedule') instanceof \WP_Error),
            'cancelSchedule'=>$post->post_status==='future' && self::scheduledAt($post)!==null && !(self::authorize($post,'cancelSchedule') instanceof \WP_Error)];
    }
    public static function target(\WP_Post $post,array $input,array $grant): array|\WP_Error
    {
        $intent=$input['intent'];$status=$post->post_status;$next=match($intent){'private'=>in_array($status,['draft','publish'],true)?'private':null,'draft'=>$status==='private'?'draft':null,
            'schedule'=>$status==='draft'?'future':null,'cancelSchedule'=>$status==='future'?'draft':null,'runSchedule'=>$status==='future'?'publish':null,default=>null};
        if($next===null)return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        $gmt=$post->post_date_gmt;$local=$post->post_date;
        if($intent==='schedule'){
            $d=self::utc($input['scheduledAt']??null);$t=$d?$d->getTimestamp():0;
            if(!$d || $t<time()+60 || $t>time()+365*86400 || $t>=$grant['expiresAt'])return CmsMutation::error('UNSUPPORTED_CONTENT',422);
            $gmt=$d->format('Y-m-d H:i:s');$local=get_date_from_gmt($gmt);
        }
        if($intent==='runSchedule'){
            $plan=self::plan($post);
            if($plan instanceof \WP_Error || $plan!==self::$worker || !hash_equals($plan['grantHash'],hash('sha256',serialize($grant))) || self::utc($plan['scheduledAt'])->getTimestamp()>time())return CmsMutation::error('FORBIDDEN',403);
        }
        return ['status'=>$next,'date'=>$local,'dateGmt'=>$gmt];
    }
    public static function plan(\WP_Post $post): array|\WP_Error
    {
        $rows=get_post_meta($post->ID,self::PLAN,false);$p=count($rows)===1?$rows[0]:null;
        if(!is_array($p) || array_keys($p)!==['version','id','actor','run','resource','job','scheduledAt','grantHash'] || $p['version']!==1 || $p['id']!==$post->ID || $p['actor']!==(int)$post->post_author
            || $p['run']!==get_post_meta($post->ID,'_weact_next_cms_fixture_run',true) || $p['resource']!=='stories.'.CmsCategory::category($post)
            || !is_string($p['job']) || !preg_match(self::UUID,$p['job']) || !self::utc($p['scheduledAt']) || $p['scheduledAt']!==self::scheduledAt($post)
            || !is_string($p['grantHash']) || !preg_match('/^[a-f0-9]{64}$/D',$p['grantHash']))return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        return $p;
    }
    public static function makePlan(\WP_Post $post,array $input,array $grant): array
    {
        return ['version'=>1,'id'=>$post->ID,'actor'=>(int)$post->post_author,'run'=>$grant['run'],'resource'=>$input['resource'],'job'=>wp_generate_uuid4(),'scheduledAt'=>$input['scheduledAt'],'grantHash'=>hash('sha256',serialize($grant))];
    }
    public static function change(array $input): array|\WP_Error {return CmsMutation::visibility($input);}
    public static function workerActive(): bool {return self::$worker!==null;}
    public static function workerOwns(string $resource,int $id): bool {return self::$worker===null || (self::$worker['id']===$id && self::$worker['resource']===$resource);}
    /** Scope exists only during this server callback; REST never accepts it as authentication. */
    public static function workerSession(): array|\WP_Error|null
    {
        if(self::$worker===null)return null;$p=self::$worker;$id=$p['actor'];
        if(!CmsMutation::enabled())return CmsMutation::error('WRITE_DISABLED',503);
        $user=get_userdata($id);if(!$user instanceof \WP_User || get_user_meta($id,'_weact_client_disabled',true)==='1')return new \WP_Error('AUTH_REQUIRED','로그인이 필요합니다.',['status'=>401]);
        if(!user_can($user,'read'))return CmsMutation::error('FORBIDDEN',403);
        $g=get_user_meta($id,self::GRANT,true);
        if(!is_array($g) || !is_int($g['expiresAt']??null) || $g['expiresAt']<=time() || !hash_equals($p['grantHash'],hash('sha256',serialize($g))))return CmsMutation::error('FORBIDDEN',403);
        $policy=get_user_meta($id,'_weact_client_permissions',true);
        if(in_array('weact_client',(array)$user->roles,true) || $policy!==''){
            $ops=is_array($policy) && is_array($policy['resources']??null)?($policy['resources'][$p['resource']]??null):null;
            if(!is_array($policy) || ($policy['version']??null)!==1 || !is_array($ops) || ($ops['view']??null)!==true || ($ops['edit']??null)!==true || ($ops['publish']??null)!==true)return CmsMutation::error('FORBIDDEN',403);
        }elseif(!user_can($user,'edit_post',$p['id']) || !user_can($user,'publish_weact_contents'))return CmsMutation::error('FORBIDDEN',403);
        wp_set_current_user($id);return ['actor'=>['id'=>$id,'label'=>$user->display_name],'expiresAt'=>$g['expiresAt']*1000];
    }
    public static function runDue(int $id,string $job): array|\WP_Error|false
    {
        if(self::$worker!==null || !preg_match(self::UUID,$job))return false;
        clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id);
        if(!$post instanceof \WP_Post || $post->post_status!=='future' || $post->post_type!=='weact_story')return false;
        $plan=self::plan($post);if($plan instanceof \WP_Error || $plan['job']!==$job || self::utc($plan['scheduledAt'])->getTimestamp()>time())return false;
        $actor=get_current_user_id();self::$worker=$plan;
        try{
            clean_user_cache($plan['actor']);wp_cache_delete($plan['actor'],'user_meta');$session=self::workerSession();if($session instanceof \WP_Error)return $session;
            return CmsMutation::visibility(['id'=>'wp:'.$id,'resource'=>$plan['resource'],'version'=>CmsBridge::version($post),'intent'=>'runSchedule','mutationId'=>$job]);
        }finally{self::$worker=null;wp_set_current_user($actor);try{self::recover($id,$job);}catch(\Throwable $e){ /* durable plan remains for the next bounded reconciliation */ }}
    }
    /** Only marked fixture plans, at most 100 per request; no native/global cron execution. */
    public static function reconcile(): void
    {
        if(!CmsMutation::enabled() || self::$worker!==null)return;
        $base=['post_type'=>'weact_story','post_status'=>'future','meta_key'=>self::PLAN,'suppress_filters'=>false,'orderby'=>'ID','order'=>'ASC'];
        $inventory=new \WP_Query($base+['posts_per_page'=>1,'fields'=>'ids','no_found_rows'=>false]);
        $pages=max(1,(int)ceil($inventory->found_posts/100));
        // Rotate by wall-clock slot without persistent/global cursor writes. Later rows cannot starve.
        $offset=(intdiv(time(),30)%$pages)*100;
        foreach(get_posts($base+['numberposts'=>100,'offset'=>$offset])as$post){
            if(!$post instanceof \WP_Post)continue;$plan=self::plan($post);if($plan instanceof \WP_Error)continue;
            try{self::recover($post->ID,$plan['job']);}catch(\Throwable $e){ /* retry next request; never misreport a canonical rollback */ }
        }
    }
    private static function recover(int $id,string $job): void
    {
        if(!CmsMutation::enabled() || self::$worker!==null)return;
        clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id);
        if(!$post instanceof \WP_Post || $post->post_type!=='weact_story' || $post->post_status!=='future')return;
        $plan=self::plan($post);if($plan instanceof \WP_Error || $plan['job']!==$job || wp_next_scheduled('weact_next_cms_publish_fixture',[$id,$job]))return;
        $actor=get_current_user_id();self::$worker=$plan;
        try{
            clean_user_cache($plan['actor']);wp_cache_delete($plan['actor'],'user_meta');$session=self::workerSession();if($session instanceof \WP_Error)return;
            $authority=self::authorize($post,'runSchedule');if($authority instanceof \WP_Error || !hash_equals($plan['grantHash'],hash('sha256',serialize($authority))))return;
            self::afterCommit(null,$plan);
        }finally{self::$worker=null;wp_set_current_user($actor);}
    }
    public static function afterCommit(?array $old,?array $next): void
    {
        if($old!==null && $old!==$next){
            $result=wp_clear_scheduled_hook('weact_next_cms_publish_fixture',[$old['id'],$old['job']],true);
            if($result===false || $result instanceof \WP_Error)throw new \RuntimeException('Schedule cancellation deferred');
        }
        if($next!==null && !wp_next_scheduled('weact_next_cms_publish_fixture',[$next['id'],$next['job']])){
            $at=self::utc($next['scheduledAt'])->getTimestamp();$at=$at<=time()?time()+30:$at;
            $result=wp_schedule_single_event($at,'weact_next_cms_publish_fixture',[$next['id'],$next['job']],true);
            if($result!==true || wp_next_scheduled('weact_next_cms_publish_fixture',[$next['id'],$next['job']])!==$at)throw new \RuntimeException('Schedule registration deferred');
        }
    }
}
