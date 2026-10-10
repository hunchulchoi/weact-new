<?php
declare(strict_types=1);

/** CP103: owned, synthetic domain metadata only. No Storage, S3 bytes or HTTP.
 * Journal + exact UUID/slug/name/actor markers authorize cleanup. Unmarked
 * partial accounts and any customer references are refused, never adopted. */
final class NextCmsAnimalThumbnailsFixture
{
    private static string $run='';
    private static string $mode='';
    private static string $phase='scope';
    private static string $journal='';
    private const MARKER='_weact_next_thumbnail_fixture_run';
    private const TABLES=['animals'=>'id','animal_state_events'=>'id','animal_media'=>'animal_id,asset_id','animal_content'=>'animal_id,content_id,relation',
        'external_links'=>'id','upload_sessions'=>'id','source_records'=>'id','media_assets'=>'id','media_variants'=>'id'];
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned thumbnail fixture refused');}
    private static function checked($value){global $wpdb;self::check($value!==false && ($wpdb->last_error??'')==='');return$value;}
    private static function count(string $sql): int {global $wpdb;$n=self::checked($wpdb->get_var($sql));self::check((is_string($n)||is_int($n)) && preg_match('/^(?:0|[1-9][0-9]*)$/D',(string)$n)===1);return(int)$n;}
    private static function closed(): void {self::check(self::count('SELECT @@session.in_transaction')===0);}
    private static function identity(string $kind): string {
        if($kind==='card')return self::$run;$h=hash('sha256',self::$run.':cp103:'.$kind);return substr($h,0,8).'-'.substr($h,8,4).'-4'.substr($h,13,3).'-8'.substr($h,17,3).'-'.substr($h,20,12);
    }
    private static function login(string $kind): string {return 'nextcms_thumb_'.$kind.'_'.str_replace('-','',self::$run);}
    private static function slug(string $kind): string {return 'nextcms-thumb-'.$kind.'-'.str_replace('-','',self::$run);}
    private static function name(string $kind): string {return '합성 썸네일 '.$kind.' '.str_replace('-','',self::$run);}
    private static function original(): string {return 'originals/'.self::identity('asset').'/v1/source.webp';}
    private static function derivative(): string {return 'derivatives/'.self::identity('asset').'/v1/webp-v1/card_320.webp';}
    private static function digest(): string {return hash('sha256','cp103 synthetic metadata only '.self::$run);}
    private static function seal(string $cookie): string {
        $nonce=random_bytes(12);$tag='';$v=openssl_encrypt($cookie,'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,$nonce,$tag,self::$run,16);
        self::check(is_string($v) && strlen($tag)===16);return base64_encode($nonce.$tag.$v);
    }
    private static function unseal(string $v): string {
        $raw=base64_decode($v,true);self::check(is_string($raw) && strlen($raw)>28);
        $cookie=openssl_decrypt(substr($raw,28),'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,substr($raw,0,12),substr($raw,12,16),self::$run);
        self::check(is_string($cookie));return$cookie;
    }
    private static function fresh(int $id): void {clean_user_cache($id);wp_cache_delete($id,'user_meta');wp_set_current_user(0);}
    private static function clear(): void {foreach([self::$journal,'alloptions','notoptions']as$k)wp_cache_delete($k,'options');}
    private static function persist(array $s): void {self::clear();self::checked(update_option(self::$journal,$s,false));self::clear();self::check(get_option(self::$journal,null)===$s);}
    private static function state(): ?array {
        self::clear();$s=get_option(self::$journal,null);if($s===null)return null;
        self::check(is_array($s) && array_keys($s)===['run','actors','expiresAt','tokenHashes','cookies','customer'] && $s['run']===self::$run
            && is_array($s['actors']) && array_keys($s['actors'])===['owner','control'] && is_int($s['expiresAt']) && is_array($s['customer']));
        foreach(['owner','control']as$kind){self::check(is_int($s['actors'][$kind]) && $s['actors'][$kind]>=0 && array_keys($s['tokenHashes'])===['owner','control']
            && array_keys($s['cookies'])===['owner','control'] && ($s['tokenHashes'][$kind]===null || (is_string($s['tokenHashes'][$kind]) && preg_match('/^[a-f0-9]{64}$/D',$s['tokenHashes'][$kind])))
            && ($s['cookies'][$kind]===null || is_string($s['cookies'][$kind])));}
        self::check(array_keys($s['customer'])===array_keys(self::TABLES));foreach($s['customer']as$v)self::check(is_array($v) && array_keys($v)===['count','sha256']
            && is_int($v['count']) && $v['count']>=0 && is_string($v['sha256']) && preg_match('/^[a-f0-9]{64}$/D',$v['sha256']));return$s;
    }
    private static function user(array $s,string $kind): ?WP_User {
        global $wpdb;$login=self::login($kind);$u=get_user_by('login',$login);if(!$u){self::check($s['actors'][$kind]===0 || !get_userdata($s['actors'][$kind]));return null;}
        self::fresh((int)$u->ID);$u=get_userdata($u->ID);
        self::check($u instanceof WP_User && ($s['actors'][$kind]===0 || (int)$u->ID===$s['actors'][$kind]) && $u->user_login===$login
            && $u->user_email===$login.'@example.invalid' && $u->display_name==='합성 썸네일 '.$kind
            && $u->roles===[$kind==='owner'?'weact_client':'subscriber'] && get_user_meta($u->ID,self::MARKER,false)===[self::$run]);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_author=%d",$u->ID))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE author_ref=%s",'wp:'.$u->ID))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_assets WHERE uploaded_by_ref=%s AND public_id<>%s",'wp:'.$u->ID,self::identity('asset')))===0);
        $markers=self::checked($wpdb->get_col($wpdb->prepare("SELECT user_id FROM {$wpdb->usermeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run)));
        self::check(is_array($markers) && count($markers)<=2);foreach($markers as$id)self::check(in_array((int)$id,[$s['actors']['owner'],$s['actors']['control'],(int)$u->ID],true));return$u;
    }
    private static function owners(): array {
        global $wpdb;$out=[];foreach(['card','empty']as$kind){$r=self::checked((new Weact\Repository($wpdb))->get(self::identity($kind)));if($r===null)continue;
            self::check($r['public_id']===self::identity($kind) && $r['slug']===self::slug($kind) && $r['name']===self::name($kind) && $r['species_code']==='dog'
                && $r['version']===1 && $r['deleted_at']===null && $r['publication_status']==='draft' && $r['protection_status']==='in_care'
                && $r['adoption_status']==='available' && $r['application_status']==='closed');$out[$kind]=$r;
        }return$out;
    }
    private static function asset(array $s): ?array {
        global $wpdb;$r=self::checked($wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_media_assets WHERE public_id=%s",self::identity('asset')),ARRAY_A));if($r===null)return null;
        self::check(is_array($r) && $s['actors']['owner']>0 && $r['public_id']===self::identity('asset') && $r['original_key']===self::original()
            && $r['uploaded_by_ref']==='wp:'.$s['actors']['owner'] && $r['rights_evidence']==='synthetic-metadata-only:cp103:'.self::$run
            && $r['original_filename']==='cp103-'.self::$run.'.webp' && $r['source_url']===null && $r['deleted_at']===null
            && $r['original_sha256']===self::digest() && $r['mime_type']==='image/webp' && (int)$r['byte_size']===32
            && (int)$r['width_px']===2 && (int)$r['height_px']===2 && (int)$r['asset_version']===1
            && in_array($r['processing_status'],['ready','pending'],true) && in_array($r['rights_status'],['authorized','rejected'],true));return$r;
    }
    private static function relations(array $owners,?array $asset): array {
        global $wpdb;$variants=[];$links=[];$aid=$asset===null?null:(int)$asset['id'];$card=$owners['card']['id']??null;
        foreach($owners as$kind=>$r){$id=$r['id'];foreach(['animal_state_events'=>'animal_id','animal_content'=>'animal_id','external_links'=>'animal_id','source_records'=>'animal_id','upload_sessions'=>'owner_animal_id']as$t=>$k)
            self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_{$t} WHERE {$k}=%d",$id))===0);
            $rows=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_animal_media WHERE animal_id=%d ORDER BY asset_id",$id),ARRAY_A));self::check(is_array($rows) && count($rows)<=($kind==='card'?1:0));
            foreach($rows as$row)self::check($aid!==null && (int)$row['asset_id']===$aid && (int)$row['position']===0 && $row['alt_text']==='합성 썸네일' && $row['caption']==='synthetic-metadata-only:cp103:'.self::$run);$links=array_merge($links,$rows);
        }
        if($aid!==null){
            $all=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_animal_media WHERE asset_id=%d ORDER BY animal_id",$aid),ARRAY_A));self::check($all===$links);
            foreach(['content_media'=>'asset_id','upload_sessions'=>'asset_id','media_jobs'=>'asset_id']as$t=>$k)self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_{$t} WHERE {$k}=%d",$aid))===0);
            $variants=self::checked($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_media_variants WHERE asset_id=%d ORDER BY id",$aid),ARRAY_A));self::check(is_array($variants) && count($variants)<=1);
            foreach($variants as$v)self::check($v['variant']==='card_320' && (int)$v['version']===1 && $v['object_key']===self::derivative() && $v['mime_type']==='image/webp'
                && (int)$v['byte_size']===32 && (int)$v['width_px']===2 && (int)$v['height_px']===2 && $v['sha256']===self::digest());
        }
        return['links'=>$links,'variants'=>$variants];
    }
    private static function customer(array $owners,?array $asset): array {
        global $wpdb;$ids=array_column($owners,'id');$aid=$asset===null?null:(int)$asset['id'];$out=[];
        foreach(self::TABLES as$t=>$order){$where='';
            if($t==='animals')$where=$wpdb->prepare(' WHERE public_id NOT IN (%s,%s)',self::identity('card'),self::identity('empty'));
            if($t==='media_assets')$where=$wpdb->prepare(' WHERE public_id<>%s',self::identity('asset'));
            if($t==='media_variants' && $aid!==null)$where=$wpdb->prepare(' WHERE asset_id<>%d',$aid);
            if($ids && in_array($t,['animal_state_events','animal_media','animal_content','external_links','source_records','upload_sessions'],true)){
                $column=$t==='upload_sessions'?'owner_animal_id':'animal_id';$where=' WHERE '.$column.' IS NULL OR '.$column.' NOT IN ('.implode(',',array_map('intval',$ids)).')';
            }
            $h=hash_init('sha256');$offset=0;$count=0;
            do{$rows=self::checked($wpdb->get_results("SELECT * FROM {$wpdb->prefix}weact_{$t}{$where} ORDER BY {$order} LIMIT 500 OFFSET {$offset}",ARRAY_A));self::check(is_array($rows));
                foreach($rows as$r){self::check(is_array($r));hash_update($h,json_encode($r,JSON_THROW_ON_ERROR)."\n");++$count;}$offset+=500;
            }while(count($rows)===500);$out[$t]=['count'=>$count,'sha256'=>hash_final($h)];
        }return$out;
    }
    private static function snapshot(array $s,array $owners,?array $asset): string {
        $users=[];foreach(['owner','control']as$k){$u=self::user($s,$k);self::check($u instanceof WP_User);$users[$k]=get_user_meta($u->ID);}
        return hash('sha256',serialize([$owners,$asset,self::relations($owners,$asset),$users]));
    }
    private static function setup(): array {
        global $wpdb;self::$phase='setup-preflight';self::closed();self::check(self::state()===null && self::owners()===[]);
        foreach(['owner','control']as$k)self::check(!get_user_by('login',self::login($k)));
        foreach(['card','empty']as$k)self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_animals WHERE slug=%s",self::slug($k)))===0);
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_assets WHERE public_id=%s OR original_key=%s",self::identity('asset'),self::original()))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_variants WHERE object_key=%s",self::derivative()))===0);
        $s=['run'=>self::$run,'actors'=>['owner'=>0,'control'=>0],'expiresAt'=>time()+1800,'tokenHashes'=>['owner'=>null,'control'=>null],
            'cookies'=>['owner'=>null,'control'=>null],'customer'=>self::customer([],null)];self::persist($s);
        foreach(['owner','control']as$k){self::$phase='setup-account-'.$k;$id=wp_insert_user(['user_login'=>self::login($k),'user_pass'=>wp_generate_password(48,true,true),
                'user_email'=>self::login($k).'@example.invalid','display_name'=>'합성 썸네일 '.$k,'role'=>$k==='owner'?'weact_client':'subscriber','meta_input'=>[self::MARKER=>self::$run]]);
            self::check(is_int($id) && $id>0);$s['actors'][$k]=$id;self::persist($s);self::check(self::user($s,$k) instanceof WP_User);
        }
        self::$phase='setup-owners';$repo=new Weact\Repository($wpdb);
        foreach(['card','empty']as$k){$r=$repo->save(['public_id'=>self::identity($k),'slug'=>self::slug($k),'name'=>self::name($k),'species_code'=>'dog'],'operator','wp:'.$s['actors']['owner'],null);self::check($r['version']===1);}
        $owners=self::owners();self::check(count($owners)===2);self::relations($owners,null);self::closed();
        self::$phase='setup-metadata';self::checked($wpdb->query('START TRANSACTION'));$committed=false;
        try{self::check(self::checked($wpdb->insert($wpdb->prefix.'weact_media_assets',['public_id'=>self::identity('asset'),'original_key'=>self::original(),
                'original_sha256'=>self::digest(),'original_filename'=>'cp103-'.self::$run.'.webp','mime_type'=>'image/webp','byte_size'=>32,'width_px'=>2,'height_px'=>2,
                'asset_version'=>1,'processing_status'=>'ready','rights_status'=>'authorized','rights_evidence'=>'synthetic-metadata-only:cp103:'.self::$run,'uploaded_by_ref'=>'wp:'.$s['actors']['owner']]))===1);
            $aid=(int)$wpdb->insert_id;self::check($aid>0);
            self::check(self::checked($wpdb->insert($wpdb->prefix.'weact_media_variants',['asset_id'=>$aid,'variant'=>'card_320','version'=>1,'object_key'=>self::derivative(),
                'mime_type'=>'image/webp','byte_size'=>32,'width_px'=>2,'height_px'=>2,'sha256'=>self::digest()]))===1);
            self::check(self::checked($wpdb->insert($wpdb->prefix.'weact_animal_media',['animal_id'=>$owners['card']['id'],'asset_id'=>$aid,'position'=>0,'alt_text'=>'합성 썸네일','caption'=>'synthetic-metadata-only:cp103:'.self::$run]))===1);
            self::checked($wpdb->query('COMMIT'));$committed=true;
        }finally{if(!$committed)self::checked($wpdb->query('ROLLBACK'));}
        self::$phase='setup-sessions';foreach(['owner','control']as$k){$id=$s['actors'][$k];$token=WP_Session_Tokens::get_instance($id)->create($s['expiresAt']);
            $s['tokenHashes'][$k]=hash('sha256',$token);$s['cookies'][$k]=self::seal(wp_generate_auth_cookie($id,$s['expiresAt'],'logged_in',$token));self::persist($s);self::fresh($id);
            $tokens=get_user_meta($id,'session_tokens',true);self::check(is_array($tokens) && array_keys($tokens)===[$s['tokenHashes'][$k]]);
        }
        $a=self::asset($s);self::check(is_array($a));self::relations($owners,$a);self::check(self::customer($owners,$a)===$s['customer']);self::closed();
        return['customer'=>$s['customer'],'animals'=>2,'accounts'=>2,'sessions'=>2,'fixtureCreationWrites'=>4,'fixtureVariantWrites'=>1];
    }
    private static function authenticate(array $s,string $kind): void {
        $u=self::user($s,$kind);self::check($u instanceof WP_User && is_string($s['cookies'][$kind]));$cookie=self::unseal($s['cookies'][$kind]);
        self::check(wp_validate_auth_cookie($cookie,'logged_in')===(int)$u->ID);$_COOKIE[LOGGED_IN_COOKIE]=$cookie;self::fresh((int)$u->ID);wp_set_current_user($u->ID);
    }
    private static function batch(array $q,int &$calls,int &$dml): array|WP_Error {
        $events=0;$filter=static function($sql)use(&$events){if(preg_match('/^\s*(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|TRUNCATE|BEGIN|START TRANSACTION|COMMIT|ROLLBACK)\b/i',$sql))++$events;return$sql;};
        add_filter('query',$filter,PHP_INT_MAX);try{$v=Weact\DomainAnimalThumbnailBridge::listing($q);}finally{remove_filter('query',$filter,PHP_INT_MAX);++$calls;$dml+=$events;}
        self::check($events===0);self::closed();return$v;
    }
    private static function error($v,int $status): void {self::check($v instanceof WP_Error && ($v->get_error_data()['status']??null)===$status);}
    private static function query(array $owners): array {return['owners'=>json_encode(array_map(static fn($r)=>['id'=>$r['public_id'],'version'=>$r['version']],array_values($owners)),JSON_THROW_ON_ERROR)];}
    private static function expected(array $owners): array {
        $out=[];foreach($owners as$k=>$r)$out[]=['id'=>$r['public_id'],'version'=>1,'thumbnail'=>$k==='empty'?null:['assetId'=>self::identity('asset'),'assetVersion'=>1,'alt'=>'합성 썸네일',
            'manifest'=>['sha'=>self::digest(),'width'=>2,'height'=>2,'byteSize'=>32]]];return['items'=>$out];
    }
    private static function verify(): array {
        global $wpdb;self::$phase='verify-preflight';self::closed();$s=self::state();self::check(is_array($s) && $s['expiresAt']>time());
        foreach(['owner','control']as$k)self::check(self::user($s,$k) instanceof WP_User);$owners=self::owners();$asset=self::asset($s);
        self::check(count($owners)===2 && is_array($asset) && $asset['processing_status']==='ready' && $asset['rights_status']==='authorized');$relations=self::relations($owners,$asset);
        self::check(count($relations['links'])===1 && count($relations['variants'])===1 && self::customer($owners,$asset)===$s['customer']);$before=self::snapshot($s,$owners,$asset);$calls=0;$dml=0;
        self::authenticate($s,'owner');self::check(weact_role()==='operator' && current_user_can('weact_manage'));$reverse=['empty'=>$owners['empty'],'card'=>$owners['card']];
        self::$phase='verify-card';self::check(self::batch(self::query($reverse),$calls,$dml)===self::expected($reverse));
        foreach(['rights_status'=>'rejected','processing_status'=>'pending']as$field=>$replacement){self::$phase='verify-'.$field;
            self::check(self::checked($wpdb->update($wpdb->prefix.'weact_media_assets',[$field=>$replacement],['id'=>(int)$asset['id'],'public_id'=>self::identity('asset'),'uploaded_by_ref'=>'wp:'.$s['actors']['owner']]))===1);
            try{$v=self::batch(self::query($owners),$calls,$dml);self::check(is_array($v) && array_keys($v)===['items'] && $v['items']===[['id'=>self::identity('card'),'version'=>1,'thumbnail'=>null],['id'=>self::identity('empty'),'version'=>1,'thumbnail'=>null]]);}
            finally{self::check(self::checked($wpdb->update($wpdb->prefix.'weact_media_assets',[$field=>$asset[$field]],['id'=>(int)$asset['id'],'public_id'=>self::identity('asset'),'uploaded_by_ref'=>'wp:'.$s['actors']['owner']]))===1);}
        }
        self::$phase='verify-denials';$stale=$owners;$stale['card']['version']=2;self::error(self::batch(self::query($stale),$calls,$dml),409);
        $missing=self::identity('missing');self::check((new Weact\Repository($wpdb))->get($missing)===null && ($wpdb->last_error??'')==='');self::error(self::batch(['owners'=>json_encode([['id'=>$missing,'version'=>1]],JSON_THROW_ON_ERROR)],$calls,$dml),404);
        self::authenticate($s,'control');self::error(self::batch(self::query($owners),$calls,$dml),403);self::authenticate($s,'owner');
        self::check(get_user_meta($s['actors']['owner'],'_weact_client_disabled',false)===[]);self::checked(update_user_meta($s['actors']['owner'],'_weact_client_disabled','1'));self::fresh($s['actors']['owner']);
        try{self::error(self::batch(self::query($owners),$calls,$dml),401);}
        finally{self::check(delete_user_meta($s['actors']['owner'],'_weact_client_disabled'));self::authenticate($s,'owner');}
        unset($_COOKIE[LOGGED_IN_COOKIE]);wp_set_current_user(0);self::error(self::batch(self::query($owners),$calls,$dml),401);self::authenticate($s,'owner');
        self::error(self::batch(['owners'=>'[]'],$calls,$dml),400);self::$phase='verify-restored';self::check(self::batch(self::query($owners),$calls,$dml)===self::expected($owners));
        self::check($calls===10 && $dml===0 && self::snapshot($s,self::owners(),self::asset($s))===$before && self::customer($owners,$asset)===$s['customer']);self::closed();
        return['customer'=>$s['customer'],'batchReads'=>10,'productionDml'=>0,'cardOnly'=>true,'nullThumbnail'=>true,'rightsDenied'=>true,'processingPlaceholder'=>true,
            'staleDenied'=>true,'missingDenied'=>true,'controlDenied'=>true,'disabledDenied'=>true,'anonymousDenied'=>true,'invalidDenied'=>true,'inputOrder'=>true,
            'fixtureAssetStateWrites'=>4,'fixtureUnchanged'=>true,'transactionClosed'=>true];
    }
    private static function cleanup(): array {
        global $wpdb;self::$phase='cleanup-preflight';self::closed();$s=self::state();$owners=self::owners();
        if($s===null){self::check($owners===[]);foreach(['owner','control']as$k)self::check(!get_user_by('login',self::login($k)));
            self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_assets WHERE public_id=%s OR original_key=%s",self::identity('asset'),self::original()))===0
                && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_variants WHERE object_key=%s",self::derivative()))===0);
            return['customer'=>self::customer([],null),'residual'=>array_fill_keys(['animals','media','users','sessions','options','references'],0),'transactionClosed'=>true];}
        $users=[];foreach(['owner','control']as$k)$users[$k]=self::user($s,$k);$asset=self::asset($s);$relations=self::relations($owners,$asset);
        self::check(($owners===[] && $asset===null) || $users['owner'] instanceof WP_User);self::check(self::customer($owners,$asset)===$s['customer']);
        self::$phase='cleanup-domain';self::checked($wpdb->query('START TRANSACTION'));$committed=false;
        try{
            foreach($owners as$k=>$r){$locked=self::checked($wpdb->get_row($wpdb->prepare("SELECT id,public_id,slug,name,version FROM {$wpdb->prefix}weact_animals WHERE public_id=%s FOR UPDATE",self::identity($k)),ARRAY_A));
                self::check(is_array($locked) && (int)$locked['id']===$r['id'] && $locked['public_id']===$r['public_id'] && $locked['slug']===$r['slug'] && $locked['name']===$r['name'] && (int)$locked['version']===1);}
            if($asset!==null){$locked=self::checked($wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_media_assets WHERE id=%d AND public_id=%s FOR UPDATE",(int)$asset['id'],self::identity('asset')),ARRAY_A));self::check($locked===$asset);}
            $lockedRelations=self::relations($owners,$asset);self::check($lockedRelations===$relations);
            foreach($relations['links']as$r)self::check(self::checked($wpdb->delete($wpdb->prefix.'weact_animal_media',['animal_id'=>(int)$r['animal_id'],'asset_id'=>(int)$r['asset_id'],'position'=>0,'caption'=>'synthetic-metadata-only:cp103:'.self::$run]))===1);
            foreach($relations['variants']as$r)self::check(self::checked($wpdb->delete($wpdb->prefix.'weact_media_variants',['id'=>(int)$r['id'],'asset_id'=>(int)$r['asset_id'],'object_key'=>self::derivative()]))===1);
            if($asset!==null)self::check(self::checked($wpdb->delete($wpdb->prefix.'weact_media_assets',['id'=>(int)$asset['id'],'public_id'=>self::identity('asset'),'uploaded_by_ref'=>'wp:'.$s['actors']['owner'],'rights_evidence'=>'synthetic-metadata-only:cp103:'.self::$run]))===1);
            foreach($owners as$k=>$r)self::check(self::checked($wpdb->delete($wpdb->prefix.'weact_animals',['id'=>$r['id'],'public_id'=>self::identity($k),'slug'=>self::slug($k),'name'=>self::name($k)]))===1);
            self::checked($wpdb->query('COMMIT'));$committed=true;
        }finally{if(!$committed)self::checked($wpdb->query('ROLLBACK'));}
        self::$phase='cleanup-users';foreach(['owner','control']as$k){$u=self::user($s,$k);if(!$u)continue;
            WP_Session_Tokens::get_instance($u->ID)->destroy_all();self::fresh((int)$u->ID);self::check(get_user_meta($u->ID,'session_tokens',true)==='');
            require_once ABSPATH.'wp-admin/includes/user.php';self::check(wp_delete_user($u->ID)===true);self::fresh((int)$u->ID);
            self::check(!get_userdata($u->ID) && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE user_id=%d",$u->ID))===0);
        }
        self::$phase='cleanup-residual';self::closed();self::check(self::owners()===[] && self::asset($s)===null);
        foreach(['owner','control']as$k)self::check(!get_user_by('login',self::login($k)));
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,self::$run))===0
            && self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_variants WHERE object_key=%s",self::derivative()))===0);
        $customer=self::customer([],null);self::check($customer===$s['customer']);self::clear();self::check(delete_option(self::$journal)===true);self::clear();
        self::check(self::count($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name=%s",self::$journal))===0);
        return['customer'=>$customer,'residual'=>array_fill_keys(['animals','media','users','sessions','options','references'],0),'transactionClosed'=>true];
    }
    public static function run(): void {
        global $wpdb;$suppressed=$wpdb->suppress_errors(true);$shown=$wpdb->hide_errors();ini_set('display_errors','0');$scope=getenv('WEACT_NEXT_CMS_WRITE_SCOPE');$bridge=getenv('WEACT_NEXT_CMS_BRIDGE_ENABLED');$cookie=$_COOKIE[LOGGED_IN_COOKIE]??null;
        try{$run=getenv('WEACT_NEXT_ANIMAL_THUMBNAILS_RUN');$mode=getenv('WEACT_NEXT_ANIMAL_THUMBNAILS_MODE');
            self::check(is_string($run) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run) && in_array($mode,['setup','verify','cleanup'],true));
            self::$run=$run;self::$mode=$mode;self::$journal='weact_next_thumb_fixture_'.str_replace('-','',$run);
            $host=getenv('WORDPRESS_DB_HOST');$s3=getenv('WEACT_S3_ENDPOINT');
            self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_ANIMAL_THUMBNAILS_TEST_ALLOW')==='1' && getenv('WEACT_DATA_SCOPE')==='weact-new'
                && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && $scope==='disabled' && getenv('WEACT_WORKER_ENABLED')==='0'
                && is_string($host) && preg_match('/^stage\.devfor\.link(?::[0-9]{1,5})?$/D',$host) && is_string($s3) && parse_url($s3,PHP_URL_HOST)==='stage.devfor.link'
                && class_exists(Weact\DomainAnimalThumbnailBridge::class));
            // Only ordinary owned fixture creation needs the native fixture write gate.
            putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');if($mode==='setup')putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');
            $v=match($mode){'setup'=>self::setup(),'verify'=>self::verify(),'cleanup'=>self::cleanup()};$out=['run'=>$run,'mode'=>$mode,'result'=>'PASS','phase'=>$mode]+$v;
        }catch(Throwable $e){$out=['run'=>self::$run,'mode'=>self::$mode,'result'=>'FAIL','phase'=>self::$phase];}
        finally{putenv($scope===false?'WEACT_NEXT_CMS_WRITE_SCOPE':'WEACT_NEXT_CMS_WRITE_SCOPE='.$scope);putenv($bridge===false?'WEACT_NEXT_CMS_BRIDGE_ENABLED':'WEACT_NEXT_CMS_BRIDGE_ENABLED='.$bridge);
            if($cookie===null)unset($_COOKIE[LOGGED_IN_COOKIE]);else $_COOKIE[LOGGED_IN_COOKIE]=$cookie;wp_set_current_user(0);$wpdb->suppress_errors($suppressed);$wpdb->show_errors($shown);}
        echo 'WEACT_ANIMAL_THUMBNAILS_JSON='.json_encode($out,JSON_THROW_ON_ERROR)."\n";
    }
}
if(!defined('WEACT_ANIMAL_THUMBNAILS_FIXTURE_LIBRARY_ONLY'))NextCmsAnimalThumbnailsFixture::run();
