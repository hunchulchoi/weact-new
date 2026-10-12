<?php
declare(strict_types=1);
namespace Weact;

final class Media
{
    private $db;
    private Storage $storage;
    private string $prefix;
    public function __construct($db,Storage $storage)
    {
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$db->prefix))throw new \DomainException('Unsafe prefix');
        $this->db=$db;$this->storage=$storage;$this->prefix=$db->prefix.'weact_';
    }
    private function check($result): void { if($result===false)throw new \RuntimeException('Media database operation failed'); }
    private function asset(string $uuid,bool $lock=false): array
    {
        $row=$this->db->get_row($this->db->prepare("SELECT * FROM {$this->prefix}media_assets WHERE public_id=%s AND deleted_at IS NULL".($lock?' FOR UPDATE':''),$uuid),ARRAY_A);
        if($this->db->last_error)throw new \RuntimeException('Media query failed');
        if(!$row)throw new \DomainException('Media unavailable');
        $row['id']=(int)$row['id'];$row['asset_version']=(int)$row['asset_version'];return $row;
    }
    private function permit(string $role,string $actor,array $asset): void
    {
        if($role!=='admin' && ($role!=='operator' || $asset['uploaded_by_ref']!==$actor))throw new \DomainException('Media access forbidden');
        if($role==='operator'){
            $dead=$this->db->get_var($this->db->prepare("SELECT COUNT(*) FROM {$this->prefix}animal_media am JOIN {$this->prefix}animals a ON a.id=am.animal_id WHERE am.asset_id=%d AND a.protection_status='deceased'",$asset['id']));
            $deadUpload=$this->db->get_var($this->db->prepare("SELECT COUNT(*) FROM {$this->prefix}upload_sessions u JOIN {$this->prefix}animals a ON a.id=u.owner_animal_id WHERE u.asset_id=%d AND a.protection_status='deceased'",$asset['id']));
            if((int)$dead>0 || (int)$deadUpload>0)throw new \DomainException('Administrator media only');
        }
    }
    public function ingest(string $owner,string $bytes,string $mime,string $filename,string $role,string $actor,string $retryKey): array
    {
        $animal=(new Repository($this->db))->get($owner);
        if(!$animal || !in_array($role,['operator','admin'],true) || !Policy::canRead($role,$animal))throw new \DomainException('Upload forbidden');
        if($retryKey==='' || strlen($retryKey)>191)throw new \DomainException('Upload retry key required');
        $identity='upload-'.hash('sha256',$actor.' '.$owner.' '.$retryKey);$hash=hash('sha256',$bytes);
        $previous=$this->db->get_row($this->db->prepare("SELECT * FROM {$this->prefix}upload_sessions WHERE idempotency_key=%s AND state='accepted'",$identity),ARRAY_A);
        if($previous){
            $row=$this->db->get_row($this->db->prepare("SELECT public_id,original_sha256 FROM {$this->prefix}media_assets WHERE id=%d",$previous['asset_id']),ARRAY_A);
            if(!$row || $row['original_sha256']!==$hash)throw new Conflict('Retry key reused for another file');
            return $this->asset($row['public_id']);
        }
        // Validate fully before accepting an immutable original. Decode is bounded by the processor.
        ImageProcessor::process($bytes,$mime);
        $uuid=wp_generate_uuid4();$session=wp_generate_uuid4();$staging="staging/$session/input";
        $ext=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'][$mime];$key="originals/$uuid/v1/source.$ext";
        $this->storage->put('staging',$staging,$bytes,$mime);
        try{
            $snapshot=$this->storage->get('staging',$staging);
            if(hash('sha256',$snapshot)!==$hash || strlen($snapshot)!==strlen($bytes))throw new \DomainException('Upload snapshot changed');
            $this->storage->put('originals',$key,$snapshot,$mime);
            $this->check($this->db->query('START TRANSACTION'));
            try{
                $current=(new Repository($this->db))->get($owner,true);
                if(!$current || !Policy::canRead($role,$current))throw new \DomainException('Upload owner access changed');
                $info=getimagesizefromstring($snapshot);
                $this->check($this->db->insert($this->prefix.'media_assets',[
                    'public_id'=>$uuid,'original_key'=>$key,'original_sha256'=>$hash,'original_filename'=>mb_substr(basename(str_replace('\\','/',$filename)),0,255),
                    'mime_type'=>$mime,'byte_size'=>strlen($snapshot),'width_px'=>$info[0],'height_px'=>$info[1],
                    'uploaded_by_ref'=>$actor,'processing_status'=>'pending','rights_status'=>'pending']));
                $id=(int)$this->db->insert_id;
                $this->check($this->db->insert($this->prefix.'upload_sessions',[
                    'public_id'=>$session,'staging_key'=>$staging,'expected_bytes'=>strlen($snapshot),'expected_mime'=>$mime,'actor_ref'=>$actor,
                    'owner_animal_id'=>$current['id'],'asset_id'=>$id,'state'=>'accepted','expires_at'=>gmdate('Y-m-d H:i:s',time()+900),'idempotency_key'=>$identity]));
                $this->check($this->db->insert($this->prefix.'media_jobs',[
                    'asset_id'=>$id,'asset_version'=>1,'pipeline_version'=>ImageProcessor::VERSION,
                    'idempotency_key'=>"$uuid:1:".ImageProcessor::VERSION,'state'=>'queued']));
                $this->check($this->db->query('COMMIT'));
            }catch(\Throwable $e){$this->db->query('ROLLBACK');$this->storage->delete('originals',$key);throw $e;}
        }finally{$this->storage->delete('staging',$staging);}
        return $this->asset($uuid);
    }
    public function process(string $uuid,string $role,string $actor): array
    {
        $asset=$this->asset($uuid);$this->permit($role,$actor,$asset);
        if($asset['processing_status']==='ready')return $asset;
        $this->check($this->db->query('START TRANSACTION'));
        try{
            $asset=$this->asset($uuid,true);$this->permit($role,$actor,$asset);
            $job=$this->db->get_row($this->db->prepare("SELECT * FROM {$this->prefix}media_jobs WHERE asset_id=%d AND asset_version=%d AND pipeline_version=%s FOR UPDATE",$asset['id'],$asset['asset_version'],ImageProcessor::VERSION),ARRAY_A);
            if(!$job || (int)$job['attempts']>=3)throw new \DomainException('Retry limit reached');
            if(($job['state']==='running' && strtotime($job['lease_until'].' UTC')>time()) || strtotime($job['available_at'].' UTC')>time())throw new Conflict('Processing scheduled');
            $attempt=(int)$job['attempts']+1;
            $this->check($this->db->update($this->prefix.'media_jobs',['state'=>'running','attempts'=>$attempt,'lease_until'=>gmdate('Y-m-d H:i:s',time()+120)],['id'=>$job['id']]));
            $this->check($this->db->update($this->prefix.'media_assets',['processing_status'=>'processing'],['id'=>$asset['id']]));
            $this->check($this->db->query('COMMIT'));
        }catch(\Throwable $e){$this->db->query('ROLLBACK');throw $e;}
        try{
            $original=$this->storage->get('originals',$asset['original_key']);
            if(hash('sha256',$original)!==$asset['original_sha256'])throw new \DomainException('Original checksum mismatch');
            $variants=ImageProcessor::process($original,$asset['mime_type']);$manifest=[];
            foreach($variants as$name=>$variant){
                $key="derivatives/$uuid/v{$asset['asset_version']}/".ImageProcessor::VERSION."/$name.webp";
                $this->storage->put('derivatives',$key,$variant['bytes'],'image/webp');
                $manifest[]=['asset_id'=>$asset['id'],'variant'=>$name,'version'=>$asset['asset_version'],'object_key'=>$key,
                             'mime_type'=>'image/webp','byte_size'=>strlen($variant['bytes']),'width_px'=>$variant['width'],'height_px'=>$variant['height'],'sha256'=>$variant['sha256']];
            }
            $this->check($this->db->query('START TRANSACTION'));
            $fence=$this->db->get_row($this->db->prepare("SELECT * FROM {$this->prefix}media_jobs WHERE id=%d FOR UPDATE",$job['id']),ARRAY_A);
            $current=$this->asset($uuid);
            if($fence['state']!=='running' || (int)$fence['attempts']!==$attempt || $current['asset_version']!==$asset['asset_version'])throw new Conflict('Processing lease superseded');
            foreach($manifest as$row){$this->check($this->db->replace($this->prefix.'media_variants',$row));}
            $this->check($this->db->update($this->prefix.'media_assets',['processing_status'=>'ready'],['id'=>$asset['id']]));
            $this->check($this->db->update($this->prefix.'media_jobs',['state'=>'succeeded','lease_until'=>null,'last_error_code'=>null],['id'=>$job['id']]));
            $this->check($this->db->query('COMMIT'));
        }catch(\Throwable $e){
            $this->db->query('ROLLBACK');$final=$attempt>=3 || $e instanceof \DomainException;
            $changed=$this->db->update($this->prefix.'media_jobs',['state'=>$final?'failed':'retry_wait','lease_until'=>null,'available_at'=>gmdate('Y-m-d H:i:s',time()+10*$attempt),
                'last_error_code'=>$e instanceof \DomainException?'invalid_image':'processing_failed'],['id'=>$job['id'],'attempts'=>$attempt]);
            if($changed)$this->db->update($this->prefix.'media_assets',['processing_status'=>$final?'failed':'pending'],['id'=>$asset['id'],'asset_version'=>$asset['asset_version']]);throw $e;
        }
        return $this->asset($uuid);
    }
    /**
     * Optional expected state fences trusted importer approvals against edits.
     * The four-field snapshot is checked after a fresh read and again by SQL.
     * Existing five-argument operator/admin callers retain their behavior.
     */
    public function approveRights(string $uuid,string $status,string $evidence,string $role,string $actor,?array $expected=null): array
    {
        $asset=$this->asset($uuid);$this->permit($role,$actor,$asset);
        if(!in_array($status,['self_created','authorized','rejected','pending'],true) || trim($evidence)==='' || mb_strlen($evidence)>2000)throw new \DomainException('Rights evidence required');
        $where=['id'=>$asset['id']];
        if($expected!==null){
            $keys=array_keys($expected);sort($keys,SORT_STRING);
            if($keys!==['asset_version','rights_evidence','rights_status','uploaded_by_ref']
                || !is_int($expected['asset_version']) || $expected['asset_version']<1
                || !is_string($expected['rights_status'])
                || !in_array($expected['rights_status'],['self_created','authorized','rejected','pending'],true)
                || ($expected['rights_evidence']!==null && !is_string($expected['rights_evidence']))
                || !is_string($expected['uploaded_by_ref']))throw new \DomainException('Invalid expected rights state');
            foreach(['asset_version','rights_status','rights_evidence','uploaded_by_ref']as$key){
                if(!array_key_exists($key,$asset) || $asset[$key]!==$expected[$key])throw new Conflict('Rights changed');
            }
        }
        if($expected===null){
            $changed=$this->db->update($this->prefix.'media_assets',['rights_status'=>$status,'rights_evidence'=>$evidence],$where);
        }else{
            // utf8mb4_unicode_ci is not byte-exact; compare the checked strings
            // as binary values so case/accent/trailing-space edits cannot match.
            $sql="UPDATE {$this->prefix}media_assets SET rights_status=%s,rights_evidence=%s WHERE id=%d AND asset_version=%d AND BINARY rights_status=BINARY %s AND BINARY uploaded_by_ref=BINARY %s AND deleted_at IS NULL AND ";
            $args=[$status,$evidence,$asset['id'],$expected['asset_version'],$expected['rights_status'],$expected['uploaded_by_ref']];
            if($expected['rights_evidence']===null)$sql.='rights_evidence IS NULL';
            else{$sql.='BINARY rights_evidence=BINARY %s';$args[]=$expected['rights_evidence'];}
            $changed=$this->db->query($this->db->prepare($sql,...$args));
        }

        $this->check($changed);
        if($expected!==null && $changed!==1)throw new Conflict('Rights changed');
        return $this->asset($uuid);
    }
    public function setGallery(string $uuid,array $photos,string $role,string $actor,int $version): array
    {
        if(count($photos)>40 || !array_is_list($photos) || !in_array($role,['operator','admin'],true))throw new \DomainException('Invalid gallery');
        $repo=new Repository($this->db);$this->check($this->db->query('START TRANSACTION'));
        try{
            $animal=$repo->get($uuid,true);
            if(!$animal || !Policy::canRead($role,$animal))throw new \DomainException('Gallery forbidden');
            if($animal['version']!==$version)throw new Conflict('Gallery changed');
            $ids=[];$rows=[];
            foreach($photos as$position=>$photo){
                if(!is_array($photo) || !is_string($photo['public_id']??null))throw new \DomainException('Invalid photo');
                $asset=$this->asset($photo['public_id'],true);$this->permit($role,$actor,$asset);
                if(in_array($asset['id'],$ids,true))throw new \DomainException('Duplicate gallery photo');$ids[]=$asset['id'];
                $alt=$photo['alt']??null;if($alt!==null && (!is_string($alt) || mb_strlen($alt)>500))throw new \DomainException('Invalid alt text');
                if(Policy::isPublic($animal) && ($asset['processing_status']!=='ready' || !in_array($asset['rights_status'],['self_created','authorized'],true)))throw new \DomainException('Published gallery requires ready authorized photos');
                $rows[]=['animal_id'=>$animal['id'],'asset_id'=>$asset['id'],'position'=>$position,'alt_text'=>$alt];
            }
            $this->check($this->db->delete($this->prefix.'animal_media',['animal_id'=>$animal['id']]));
            foreach($rows as$row){
                $this->check($this->db->insert($this->prefix.'animal_media',$row));
                $this->check($this->db->query($this->db->prepare("UPDATE {$this->prefix}upload_sessions SET linked_at=COALESCE(linked_at,UTC_TIMESTAMP(6)) WHERE asset_id=%d AND owner_animal_id=%d",$row['asset_id'],$animal['id'])));
            }
            $this->check($this->db->update($this->prefix.'animals',['version'=>$version+1,'updated_at'=>gmdate('Y-m-d H:i:s')],['id'=>$animal['id']]));
            $this->check($this->db->query('COMMIT'));return $repo->get($uuid);
        }catch(\Throwable $e){$this->db->query('ROLLBACK');throw $e;}
    }
    public function publicGallery(array $animal): array
    {
        if(!Policy::isPublic($animal))return [];
        $rows=$this->db->get_results($this->db->prepare("SELECT m.public_id,m.asset_version,am.alt_text,am.position,v.variant,v.width_px,v.height_px,v.sha256 FROM {$this->prefix}animal_media am JOIN {$this->prefix}media_assets m ON m.id=am.asset_id JOIN {$this->prefix}media_variants v ON v.asset_id=m.id AND v.version=m.asset_version WHERE am.animal_id=%d AND m.processing_status='ready' AND m.rights_status IN ('authorized','self_created') AND m.deleted_at IS NULL ORDER BY am.position,v.width_px",$animal['id']),ARRAY_A);
        if($this->db->last_error)throw new \RuntimeException('Gallery query failed');
        $groups=[];
        foreach($rows as$row){
            if(!preg_match('/^[0-9a-f]{64}$/D',$row['sha256']??''))continue;
            $id=$row['public_id'];$url=rest_url('weact/v1/media/animal/'.$animal['public_id'].'/'.$animal['version'].'/'.$id.'/v'.$row['asset_version'].'/'.$row['sha256'].'/'.$row['variant'].'.webp');
            $groups[$id]['alt']=$row['alt_text']??$animal['name'];$groups[$id]['variants'][$row['variant']]=['url'=>$url,'width'=>(int)$row['width_px'],'height'=>(int)$row['height_px']];
        }
        $gallery=[];
        foreach($groups as$group){
            $main=$group['variants']['card_640']??null;if(!$main)continue;
            $src=[];$sizes=[];
            foreach(['card_320','card_640']as$name){$v=$group['variants'][$name]??null;if($v && !isset($sizes[$v['width']])){$src[]=$v['url'].' '.$v['width'].'w';$sizes[$v['width']]=true;}}
            $detail=$group['variants']['detail_1600']??$main;
            $detailSrc=[];$detailSizes=[];
            foreach(['detail_960','detail_1600'] as$name){$v=$group['variants'][$name]??null;if($v && !isset($detailSizes[$v['width']])){$detailSrc[]=$v['url'].' '.$v['width'].'w';$detailSizes[$v['width']]=true;}}
            $gallery[]=array_replace($main,['alt'=>$group['alt'],'srcset'=>implode(', ',$src),'detail_url'=>$detail['url'],
                'detail_width'=>$detail['width'],'detail_height'=>$detail['height'],'detail_srcset'=>implode(', ',$detailSrc)]);
        }
        return $gallery;
    }
    public function serve(string $owner,string $assetId,string $variant,int $version,?int $revision=null,?string $digest=null): array
    {
        $animal=(new Repository($this->db))->get($owner);
        if(!$animal || !Policy::isPublic($animal) || ($revision!==null && $animal['version']!==$revision))throw new \DomainException('Photo unavailable');
        if(!in_array($variant,['card_320','card_640','detail_960','detail_1600'],true))throw new \DomainException('Photo unavailable');
        $row=$this->db->get_row($this->db->prepare("SELECT v.object_key,v.sha256,v.mime_type FROM {$this->prefix}animal_media am JOIN {$this->prefix}animals a ON a.id=am.animal_id JOIN {$this->prefix}media_assets m ON m.id=am.asset_id JOIN {$this->prefix}media_variants v ON v.asset_id=m.id AND v.version=m.asset_version WHERE am.animal_id=%d AND a.version=%d AND a.publication_status='published' AND a.protection_status='in_care' AND a.deleted_at IS NULL AND m.public_id=%s AND m.asset_version=%d AND v.variant=%s AND m.processing_status='ready' AND m.rights_status IN ('authorized','self_created') AND m.deleted_at IS NULL",$animal['id'],$animal['version'],$assetId,$version,$variant),ARRAY_A);
        if($this->db->last_error)throw new \RuntimeException('Photo query failed');
        if(!$row || $row['mime_type']!=='image/webp' || !preg_match('/^[0-9a-f]{64}$/D',$row['sha256'])
            || ($digest!==null && !hash_equals($row['sha256'],$digest)))throw new \DomainException('Photo unavailable');
        self::validateDerivative($row,$assetId,$variant,$version);
        // Every request reaches the current database gates before a private byte-cache lookup.
        // Current digest, association revision and exact derivative path form its identity.
        $loader=fn()=>$this->storage->get('derivatives',$row['object_key']);
        if(ImageCache::eligible($_SERVER,$_GET,is_user_logged_in())){
            $scope=hash('sha256',ABSPATH.'|'.$this->db->prefix.'|'.home_url('/'));
            $key=hash('sha256',json_encode([$owner,$animal['version'],$assetId,$version,$variant,$row['object_key'],$row['sha256']],JSON_THROW_ON_ERROR));
            $image=(new ImageCache(sys_get_temp_dir().'/weact-media-'.$scope))->load($key,$row['sha256'],$loader);
        }else{
            $bytes=$loader();
            if(!ImageCache::valid($bytes,$row['sha256']))throw new \RuntimeException('Derivative checksum or format mismatch');
            $image=['bytes'=>$bytes,'status'=>'BYPASS'];
        }
        return ['bytes'=>$image['bytes'],'mime'=>'image/webp','cache_status'=>$image['status'],'etag'=>$row['sha256']];
    }

    private static function validateDerivative(array $row,string $assetId,string $variant,int $version): void
    {
        $path='~^derivatives/'.preg_quote($assetId,'~').'/v'.$version.'/webp-v[1-9][0-9]{0,5}/'.preg_quote($variant,'~').'\\.webp$~D';
        if($version<1 || !preg_match('/^[0-9a-f-]{36}$/D',$assetId)
            || $row['mime_type']!=='image/webp' || !preg_match('/^[0-9a-f]{64}$/D',$row['sha256'])
            || !preg_match($path,$row['object_key']))throw new \DomainException('Photo unavailable');
    }
    public static function summary(array $asset): array
    {
        return array_intersect_key($asset,array_flip(['public_id','mime_type','byte_size','width_px','height_px','asset_version','processing_status','rights_status']));
    }
    public function manageGallery(array $animal,string $role): array
    {
        if(!in_array($role,['operator','admin'],true) || !Policy::canRead($role,$animal))throw new \DomainException('Gallery access forbidden');
        $rows=$this->db->get_results($this->db->prepare("SELECT m.public_id,m.mime_type,m.byte_size,m.width_px,m.height_px,m.asset_version,m.processing_status,m.rights_status,m.rights_evidence,am.alt_text FROM {$this->prefix}animal_media am JOIN {$this->prefix}media_assets m ON m.id=am.asset_id WHERE am.animal_id=%d AND m.deleted_at IS NULL ORDER BY am.position",$animal['id']),ARRAY_A);
        foreach($rows as&$row){
            $row['alt']=$row['alt_text'];unset($row['alt_text']);
            if($row['processing_status']==='ready')$row['url']=rest_url('weact/v1/manage/preview-media/'.$animal['public_id'].'/'.$animal['version'].'/'.$row['public_id'].'/v'.$row['asset_version'].'/card_640.webp');
        }
        return $rows;
    }
    public function pendingUploads(string $owner,string $role,string $actor): array
    {
        $animal=(new Repository($this->db))->get($owner);
        if(!$animal || !in_array($role,['operator','admin'],true) || !Policy::canRead($role,$animal))throw new \DomainException('Upload recovery forbidden');
        $actorWhere=$role==='admin'?'':$this->db->prepare(' AND m.uploaded_by_ref=%s',$actor);
        $rows=$this->db->get_results($this->db->prepare("SELECT m.public_id,m.original_filename,m.asset_version,m.processing_status,m.rights_status,m.rights_evidence FROM {$this->prefix}upload_sessions u JOIN {$this->prefix}media_assets m ON m.id=u.asset_id WHERE u.owner_animal_id=%d AND u.state='accepted' AND u.linked_at IS NULL AND m.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM {$this->prefix}animal_media am WHERE am.asset_id=m.id AND am.animal_id=%d)",$animal['id'],$animal['id']).$actorWhere.' ORDER BY m.created_at,m.id LIMIT 40',ARRAY_A);
        foreach($rows as&$row){$row['alt']='';if($row['processing_status']==='ready')$row['url']=rest_url('weact/v1/manage/preview-media/'.$animal['public_id'].'/'.$animal['version'].'/'.$row['public_id'].'/v'.$row['asset_version'].'/card_640.webp');}
        return $rows;
    }
    public function previewServe(string $owner,string $assetId,string $variant,int $version,int $revision,string $role,string $actor=''): array
    {
        $animal=(new Repository($this->db))->get($owner);
        if(!$animal || !in_array($role,['operator','admin'],true) || !Policy::canRead($role,$animal) || $animal['version']!==$revision)throw new \DomainException('Preview unavailable');
        if(!in_array($variant,['card_320','card_640','detail_960','detail_1600'],true))throw new \DomainException('Preview unavailable');
        $owned=$role==='admin'?'':$this->db->prepare(' AND m.uploaded_by_ref=%s',$actor);
        $roleGate=$role==='admin'?'':" AND a.protection_status<>'deceased'";
        $row=$this->db->get_row($this->db->prepare("SELECT v.object_key,v.sha256,v.mime_type FROM {$this->prefix}media_assets m JOIN {$this->prefix}media_variants v ON v.asset_id=m.id AND v.version=m.asset_version JOIN {$this->prefix}animals a ON a.id=%d AND a.version=%d AND a.deleted_at IS NULL $roleGate WHERE m.public_id=%s AND m.asset_version=%d AND v.variant=%s AND m.processing_status='ready' AND m.deleted_at IS NULL AND (EXISTS (SELECT 1 FROM {$this->prefix}animal_media am WHERE am.animal_id=%d AND am.asset_id=m.id) OR EXISTS (SELECT 1 FROM {$this->prefix}upload_sessions u WHERE u.asset_id=m.id AND u.owner_animal_id=%d AND u.state='accepted' AND u.linked_at IS NULL $owned))",$animal['id'],$revision,$assetId,$version,$variant,$animal['id'],$animal['id']),ARRAY_A);
        if($this->db->last_error)throw new \RuntimeException('Preview query failed');
        if(!$row)throw new \DomainException('Preview unavailable');
        self::validateDerivative($row,$assetId,$variant,$version);
        $bytes=$this->storage->get('derivatives',$row['object_key']);
        if(!ImageCache::valid($bytes,$row['sha256']))throw new \RuntimeException('Derivative checksum or format mismatch');
        return ['bytes'=>$bytes,'mime'=>'image/webp'];
    }
}
