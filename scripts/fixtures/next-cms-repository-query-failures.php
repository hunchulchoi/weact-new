<?php
declare(strict_types=1);

/** Root serialized CP84 fixture. Never creates schema, accounts, or storage objects. */
final class NextCmsRepositoryQueryFailures
{
    private static string $run='';
    private static string $mode='';
    private static string $phase='scope';
    private static string $prefix='weactnew_weact_';
    private static string $slug='';
    private static string $name='';
    private static string $actor='';
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned query fixture failed');}
    private static function count(string $sql): int
    {
        global $wpdb;$value=$wpdb->get_var($sql);
        self::check(empty($wpdb->last_error) && (is_int($value) || is_string($value)) && preg_match('/^[0-9]+$/D',(string)$value)===1);
        return (int)$value;
    }
    private static function transactionClosed(): void
    {
        self::check(self::count('SELECT @@session.in_transaction')===0);
    }
    private static function owner(bool $lock=false): ?array
    {
        global $wpdb;$row=(new Weact\Repository($wpdb))->get(self::$run,$lock);self::check(empty($wpdb->last_error));
        if($row===null)return null;
        self::check(is_int($row['id']??null) && $row['id']>0 && ($row['public_id']??null)===self::$run
            && ($row['slug']??null)===self::$slug && ($row['name']??null)===self::$name
            && ($row['species_code']??null)==='dog' && ($row['deleted_at']??null)===null
            && in_array($row['publication_status']??null,['draft','published'],true));
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'animal_state_events WHERE animal_id=%d AND actor_ref<>%s',$row['id'],self::$actor))===0);
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'animal_state_events WHERE actor_ref=%s AND animal_id<>%d',self::$actor,$row['id']))===0);
        return $row;
    }
    private static function references(int $id): int
    {
        global $wpdb;$total=0;
        foreach(['animal_media'=>'animal_id','animal_content'=>'animal_id','external_links'=>'animal_id',
                 'upload_sessions'=>'owner_animal_id','source_records'=>'animal_id']as$table=>$column){
            $total+=self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.$table.' WHERE '.$column.'=%d',$id));
        }
        $total+=self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'media_assets WHERE uploaded_by_ref=%s',self::$actor));
        return $total;
    }
    /** Hash all unrelated domain rows in memory; stdout contains only count/digest. */
    private static function customerSnapshot(?int $id): array
    {
        global $wpdb;$result=[];
        $tables=['animals'=>'id','animal_state_events'=>'id','animal_media'=>'animal_id,asset_id',
                 'animal_content'=>'animal_id,content_id,relation','external_links'=>'id','upload_sessions'=>'id',
                 'source_records'=>'id','media_assets'=>'id','media_variants'=>'id'];
        foreach($tables as$table=>$order){
            $where='';
            if($table==='animals')$where=$wpdb->prepare(' WHERE public_id<>%s',self::$run);
            elseif($id!==null && in_array($table,['animal_state_events','animal_media','animal_content','external_links','source_records'],true)){
                $where=$wpdb->prepare(' WHERE animal_id IS NULL OR animal_id<>%d',$id);
            }elseif($id!==null && $table==='upload_sessions')$where=$wpdb->prepare(' WHERE owner_animal_id IS NULL OR owner_animal_id<>%d',$id);
            $hash=hash_init('sha256');$count=0;$offset=0;
            do{
                $rows=$wpdb->get_results('SELECT * FROM '.self::$prefix.$table.$where.' ORDER BY '.$order.' LIMIT 500 OFFSET '.$offset,ARRAY_A);
                self::check(is_array($rows) && empty($wpdb->last_error));
                foreach($rows as$row){self::check(is_array($row));$encoded=wp_json_encode($row);self::check(is_string($encoded));hash_update($hash,$encoded."\n");++$count;}
                $offset+=500;
            }while(count($rows)===500);
            $result[$table]=['count'=>$count,'sha256'=>hash_final($hash)];
        }
        return $result;
    }
    private static function ownerSnapshot(array $owner): string
    {
        global $wpdb;$events=$wpdb->get_results($wpdb->prepare('SELECT * FROM '.self::$prefix.'animal_state_events WHERE animal_id=%d ORDER BY id',$owner['id']),ARRAY_A);
        self::check(is_array($events) && empty($wpdb->last_error));
        $encoded=wp_json_encode([$owner,$events,self::references($owner['id'])]);self::check(is_string($encoded));return hash('sha256',$encoded);
    }
    private static function unsafeSql(int $id): string
    {
        global $wpdb;$p=self::$prefix;
        return $wpdb->prepare("SELECT COUNT(*) FROM {$p}animal_media am JOIN {$p}media_assets m ON m.id=am.asset_id WHERE am.animal_id=%d AND (m.processing_status<>'ready' OR m.rights_status NOT IN ('authorized','self_created') OR m.deleted_at IS NOT NULL OR (SELECT COUNT(*) FROM {$p}media_variants v WHERE v.asset_id=m.id AND v.version=m.asset_version)<>4)",$id);
    }
    private static function setup(): array
    {
        global $wpdb;self::$phase='setup-preflight';self::transactionClosed();self::check(self::owner()===null);
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'animals WHERE slug=%s OR name=%s',self::$slug,self::$name))===0);
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'animal_state_events WHERE actor_ref=%s',self::$actor))===0);
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'media_assets WHERE uploaded_by_ref=%s',self::$actor))===0);
        $before=self::customerSnapshot(null);$calls=0;self::$phase='setup-create';
        $created=(new Weact\Repository($wpdb))->save(['public_id'=>self::$run,'slug'=>self::$slug,'name'=>self::$name,
            'species_code'=>'dog','sex'=>'unknown','publication_status'=>'draft'],'admin',self::$actor,null,'',
            static function($row)use(&$calls){++$calls;self::check(($row['public_id']??null)===self::$run && ($row['version']??null)===1);});
        $owner=self::owner();self::check(is_array($owner) && $owner['version']===1 && $created===$owner && $calls===1 && self::references($owner['id'])===0);
        self::transactionClosed();self::check(self::customerSnapshot($owner['id'])===$before);
        return ['customer'=>$before,'version'=>1,'fixtureCount'=>1,'callbackCalls'=>1];
    }
    private static function verify(): array
    {
        global $wpdb;self::$phase='verify-preflight';self::transactionClosed();$owner=self::owner();
        self::check(is_array($owner) && $owner['version']===1 && $owner['publication_status']==='draft' && self::references($owner['id'])===0);
        $customer=self::customerSnapshot($owner['id']);$repo=new Weact\Repository($wpdb);
        self::$phase='verify-publish';$owner=$repo->save(['public_id'=>self::$run,'publication_status'=>'published'],'admin',self::$actor,1,'합성 CP84 소유 개체 공개 검증');
        self::check($owner['version']===2 && $owner['publication_status']==='published');self::transactionClosed();
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'animal_state_events WHERE animal_id=%d AND actor_ref=%s AND axis=%s AND old_value=%s AND new_value=%s',$owner['id'],self::$actor,'publication','draft','published'))===1);
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'animal_state_events WHERE animal_id=%d',$owner['id']))===1);
        $snapshot=self::ownerSnapshot($owner);$callbacks=0;$injectedTotal=0;$rollbacks=0;
        $missing=self::$prefix.'cp84_missing_'.str_replace('-','',self::$run);
        self::check(strlen($missing)<=64 && self::count($wpdb->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=%s',$missing))===0);
        $select=$wpdb->prepare('SELECT a.*,s.code species_code FROM '.self::$prefix.'animals a JOIN '.self::$prefix.'species s ON s.id=a.species_id WHERE a.public_id=%s',self::$run);
        $species=$wpdb->prepare('SELECT id FROM '.self::$prefix.'species WHERE code=%s AND active=1','dog');$unsafe=self::unsafeSql($owner['id']);
        foreach(['locked','species','unsafe','null-count','final-read']as$case){
            self::$phase='verify-'.$case;$bound=false;$injected=0;$rollback=0;$commits=0;
            $filter=static function($sql)use($case,$select,$species,$unsafe,$missing,&$bound,&$injected,&$rollback,&$commits){
                if($sql==='ROLLBACK')++$rollback;if($sql==='COMMIT')++$commits;
                if($sql===$select.' FOR UPDATE'){
                    $bound=true;
                    if($case==='locked'){++$injected;return str_replace('FROM '.self::$prefix.'animals a','FROM '.$missing.' a',$sql);}
                }
                // Species SQL has no UUID: bind this filter to the exact owned locked read first.
                if($bound && $case==='species' && $sql===$species){++$injected;return str_replace('FROM '.self::$prefix.'species','FROM '.$missing,$sql);}
                if($bound && in_array($case,['unsafe','null-count'],true) && $sql===$unsafe){
                    ++$injected;return $case==='null-count'?'SELECT NULL AS cp84_owned_unavailable_count':str_replace('FROM '.self::$prefix.'animal_media am','FROM '.$missing.' am',$sql);
                }
                if($bound && $case==='final-read' && $sql===$select){++$injected;return str_replace('FROM '.self::$prefix.'animals a','FROM '.$missing.' a',$sql);}
                return $sql;
            };
            add_filter('query',$filter,PHP_INT_MAX);$rejected=false;
            try{
                try{$repo->save(['public_id'=>self::$run,'care_notes'=>'CP84 forbidden mutation'],'admin',self::$actor,2,'',static function()use(&$callbacks){++$callbacks;});}
                catch(Throwable $error){$rejected=get_class($error)===RuntimeException::class;}
            }finally{remove_filter('query',$filter,PHP_INT_MAX);}
            self::check($rejected && $bound && $injected===1 && $rollback===1 && $commits===0 && $callbacks===0);
            self::transactionClosed();$after=self::owner();self::check(is_array($after) && self::ownerSnapshot($after)===$snapshot);
            ++$rollbacks;$injectedTotal+=$injected;
        }
        self::$phase='verify-positive';$zero=$wpdb->get_var($unsafe);self::check(empty($wpdb->last_error) && is_string($zero) && $zero==='0');
        $seenCount=0;$commits=0;$positiveFilter=static function($sql)use($unsafe,&$seenCount,&$commits){if($sql===$unsafe)++$seenCount;if($sql==='COMMIT')++$commits;return$sql;};
        add_filter('query',$positiveFilter,PHP_INT_MAX);
        try{$saved=$repo->save(['public_id'=>self::$run,'care_notes'=>'CP84 owned committed'],'admin',self::$actor,2,'',static function($row)use(&$callbacks){++$callbacks;self::check(($row['public_id']??null)===self::$run && ($row['version']??null)===3);});}
        finally{remove_filter('query',$positiveFilter,PHP_INT_MAX);}
        self::check($callbacks===1 && $seenCount===1 && $commits===1 && $saved['version']===3 && $saved['care_notes']==='CP84 owned committed');
        self::transactionClosed();$current=self::owner();self::check(is_array($current) && $current===$saved && self::ownerSnapshot($current)!==$snapshot);
        self::check(self::customerSnapshot($owner['id'])===$customer);
        return ['customer'=>$customer,'sqlFailures'=>4,'nullCountFailures'=>1,'injectedQueries'=>$injectedTotal,
            'rollbackChecks'=>$rollbacks,'callbackCalls'=>$callbacks,'positiveCommits'=>$commits,'positiveCountString'=>true,'transactionClosed'=>true];
    }
    private static function cleanup(): array
    {
        global $wpdb;self::$phase='cleanup-preflight';self::transactionClosed();$owner=self::owner();$id=$owner['id']??null;
        $customer=self::customerSnapshot($id);
        if($owner!==null){
            self::check(self::references($id)===0);self::$phase='cleanup-owned';self::check($wpdb->query('START TRANSACTION')!==false);$committed=false;
            try{
                $locked=self::owner(true);self::check(is_array($locked) && $locked['id']===$id && self::references($id)===0);
                self::check($wpdb->delete(self::$prefix.'animal_state_events',['animal_id'=>$id,'actor_ref'=>self::$actor])!==false && empty($wpdb->last_error));
                self::check($wpdb->delete(self::$prefix.'animals',['id'=>$id,'public_id'=>self::$run,'slug'=>self::$slug,'name'=>self::$name])===1 && empty($wpdb->last_error));
                self::check($wpdb->query('COMMIT')!==false);$committed=true;
            }finally{if(!$committed)$wpdb->query('ROLLBACK');}
        }
        self::$phase='cleanup-residual';self::transactionClosed();
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'animals WHERE public_id=%s OR slug=%s OR name=%s',self::$run,self::$slug,self::$name))===0);
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'animal_state_events WHERE actor_ref=%s',self::$actor))===0);
        self::check(self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'media_assets WHERE uploaded_by_ref=%s',self::$actor))===0);
        if($id!==null)self::check(self::references($id)===0 && self::count($wpdb->prepare('SELECT COUNT(*) FROM '.self::$prefix.'animal_state_events WHERE animal_id=%d',$id))===0);
        self::check(self::customerSnapshot($id)===$customer);
        return ['customer'=>$customer,'residual'=>['animals'=>0,'events'=>0,'references'=>0],'transactionClosed'=>true];
    }
    public static function run(): void
    {
        global $wpdb;$suppressed=$wpdb->suppress_errors(true);$show=$wpdb->hide_errors();ini_set('display_errors','0');$result=[];
        try{
            $run=getenv('WEACT_REPOSITORY_QUERY_FAILURES_RUN');$mode=getenv('WEACT_REPOSITORY_QUERY_FAILURES_MODE');
            self::check(is_string($run) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)===1
                && in_array($mode,['setup','verify','cleanup'],true));
            self::$run=$run;self::$mode=$mode;
            $databaseHost=getenv('WORDPRESS_DB_HOST');$storageEndpoint=getenv('WEACT_S3_ENDPOINT');
            self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_REPOSITORY_QUERY_FAILURES_TEST_ALLOW')==='1'
                && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_'
                && getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='disabled' && getenv('WEACT_WORKER_ENABLED')==='0'
                && is_string($databaseHost) && preg_match('/^stage\.devfor\.link(?::[0-9]{1,5})?$/D',$databaseHost)===1
                && is_string($storageEndpoint) && parse_url($storageEndpoint,PHP_URL_HOST)==='stage.devfor.link');
            self::$slug='cp84-query-'.self::$run;self::$name='합성 CP84 조회 '.str_replace('-','',self::$run);self::$actor='test:cp84-query:'.self::$run;
            $value=match(self::$mode){'setup'=>self::setup(),'verify'=>self::verify(),'cleanup'=>self::cleanup()};
            $result=['run'=>self::$run,'mode'=>self::$mode,'result'=>'PASS','phase'=>self::$mode]+$value;
        }catch(Throwable $error){$result=['run'=>self::$run,'mode'=>self::$mode,'result'=>'FAIL','phase'=>self::$phase];}
        finally{$wpdb->suppress_errors($suppressed);$wpdb->show_errors($show);}
        echo 'WEACT_REPOSITORY_QUERY_FAILURES_JSON='.wp_json_encode($result)."\n";
    }
}
NextCmsRepositoryQueryFailures::run();
