<?php
// Execute through wp eval-file. Only this run's unlinked metadata row is written.
// No image bytes, S3 objects, galleries, animals, users, or existing rows are changed.
global $wpdb;
$run=getenv('WEACT_TEST_RUN_ID');
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1'
    || $wpdb->prefix!=='weactnew_' || getenv('WEACT_DATA_SCOPE')!=='weact-new'
    || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D',$run?:'')){
    throw new RuntimeException('Explicit media rights stage fixture scope required');
}
if(!class_exists('Weact\Media') || !class_exists('Weact\Storage'))throw new RuntimeException('Media rights stage fixture unavailable');
$p=$wpdb->prefix.'weact_';$uuid=$run;$actor='rights-fence-test:'.$run;
$original='originals/rights-fence-test/'.$run.'/NONEXISTENT-source.png';
$filename='rights-fence-test-'.$run.'.png';$sha=hash('sha256','metadata-only fixture '.$run);
$assertions=0;$created=false;$id=0;$failure=false;
$check=function($ok,$message)use(&$assertions){++$assertions;if(!$ok)throw new RuntimeException($message);};
$countQuery=function($sql)use($wpdb){
    $value=$wpdb->get_var($sql);
    if($wpdb->last_error || $value===null || !ctype_digit((string)$value))throw new RuntimeException('Rights fixture count query failed');
    return (int)$value;
};
$read=function()use($wpdb,$p,$uuid){
    $row=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$p}media_assets WHERE public_id=%s",$uuid),ARRAY_A);
    if($wpdb->last_error)throw new RuntimeException('Rights fixture query failed');
    return $row;
};
$expected=function($row){return ['asset_version'=>(int)$row['asset_version'],
    'rights_status'=>$row['rights_status'],'rights_evidence'=>$row['rights_evidence'],
    'uploaded_by_ref'=>$row['uploaded_by_ref']];};
$noNetwork=function(){throw new RuntimeException('Rights fixture must not make HTTP requests');};
$oldSuppress=$wpdb->suppress_errors(true);
add_filter('pre_http_request',$noNetwork,PHP_INT_MAX,3);
try {
    $check($countQuery($wpdb->prepare("SELECT COUNT(*) FROM {$p}media_assets WHERE public_id=%s OR original_key=%s",$uuid,$original))===0,'Own rights fixture identity must be absent');
    $inserted=$wpdb->insert($p.'media_assets',[
        'public_id'=>$uuid,'original_key'=>$original,'original_sha256'=>$sha,
        'original_filename'=>$filename,'mime_type'=>'image/png','byte_size'=>1,
        'width_px'=>1,'height_px'=>1,'asset_version'=>1,'processing_status'=>'ready',
        'rights_status'=>'pending','rights_evidence'=>null,'uploaded_by_ref'=>$actor,
    ]);
    if($inserted===1){$created=true;$id=(int)$wpdb->insert_id;}
    if($inserted!==1 || $wpdb->last_error)throw new RuntimeException('Rights fixture insert failed');
    $row=$read();$check($row!==null && (int)$row['id']===$id,'Own rights fixture inserted');
    $check($row['rights_status']==='pending' && $row['rights_evidence']===null,'Initial evidence is SQL NULL');
    $initial=$expected($row);$media=new Weact\Media($wpdb,new Weact\Storage());
    $approved=$media->approveRights($uuid,'authorized','Synthetic metadata rights approval','admin',$actor,$initial);
    $check($approved['rights_status']==='authorized' && $approved['rights_evidence']==='Synthetic metadata rights approval','Nullable expected rights CAS succeeds');
    $check($approved['asset_version']===1 && $approved['uploaded_by_ref']===$actor,'Rights approval retains asset identity');
    $stored=$read();
    $check($stored['rights_status']==='authorized' && $stored['rights_evidence']==='Synthetic metadata rights approval','Nullable CAS commits real database state');

    // Simulate an operator review after the importer's original snapshot.
    $changed=$wpdb->update($p.'media_assets',[
        'rights_status'=>'pending','rights_evidence'=>'Synthetic operator review retained',
    ],['id'=>$id,'public_id'=>$uuid,'original_key'=>$original,'uploaded_by_ref'=>$actor,
       'rights_status'=>'authorized','rights_evidence'=>'Synthetic metadata rights approval','deleted_at'=>null]);
    $check($changed===1 && !$wpdb->last_error,'Own operator-review transition applied');
    $conflict=false;
    try{$media->approveRights($uuid,'authorized','Stale importer evidence','admin',$actor,$initial);}
    catch(Weact\Conflict $expectedConflict){$conflict=true;}
    $check($conflict,'Stale NULL snapshot refuses newer operator evidence');
    $after=$read();
    $check($after['rights_status']==='pending' && $after['rights_evidence']==='Synthetic operator review retained','Stale importer preserves operator review');
    $check((int)$after['asset_version']===1 && $after['uploaded_by_ref']===$actor,'Stale refusal retains identity');

    // Exercise wpdb's non-null evidence equality as well as its IS NULL branch.
    $approved=$media->approveRights($uuid,'authorized','Synthetic refreshed approval','admin',$actor,$expected($after));
    $check($approved['rights_status']==='authorized' && $approved['rights_evidence']==='Synthetic refreshed approval','Fresh non-null evidence CAS succeeds');


    // Each pair compares equal under the schema's unicode_ci collation, but a
    // trusted importer must detect every byte change after its fresh SELECT.
    foreach([['Review','review'],['Review','Review '],['Cafe','Café']]as[$oldEvidence,$newEvidence]){
        $changed=$wpdb->update($p.'media_assets',[
            'rights_status'=>'pending','rights_evidence'=>$oldEvidence,
        ],['id'=>$id,'public_id'=>$uuid,'original_key'=>$original,'uploaded_by_ref'=>$actor,'deleted_at'=>null]);
        $check($changed===1 && !$wpdb->last_error,'Own byte-race precondition applied');
        $equal=$wpdb->get_var($wpdb->prepare(
            'SELECT CONVERT(%s USING utf8mb4) COLLATE utf8mb4_unicode_ci = CONVERT(%s USING utf8mb4) COLLATE utf8mb4_unicode_ci',
            $oldEvidence,$newEvidence));
        $check(!$wpdb->last_error && (string)$equal==='1','Race values compare equal under schema collation');
        $before=$read();$beforeExpected=$expected($before);
        $racingDb=new class($wpdb,$p,$id,$uuid,$actor,$original,$oldEvidence,$newEvidence){
            public string $prefix;
            public int $injections=0;
            private $inner;
            private string $table;
            private int $id;
            private string $uuid;
            private string $actor;
            private string $original;
            private string $oldEvidence;
            private string $newEvidence;
            private string $exactRead;
            public function __construct($inner,$prefix,$id,$uuid,$actor,$original,$oldEvidence,$newEvidence){
                $this->inner=$inner;$this->prefix=$inner->prefix;$this->table=$prefix.'media_assets';
                $this->id=$id;$this->uuid=$uuid;$this->actor=$actor;$this->original=$original;
                $this->oldEvidence=$oldEvidence;$this->newEvidence=$newEvidence;
                $this->exactRead=$inner->prepare("SELECT * FROM {$this->table} WHERE public_id=%s AND deleted_at IS NULL",$uuid);
            }
            public function __get($name){
                if($name!=='last_error')throw new RuntimeException('Unexpected rights wrapper property');
                return $this->inner->last_error;
            }
            public function __call($method,$arguments){
                if(!in_array($method,['prepare','query','update','get_var'],true))throw new RuntimeException('Unexpected rights wrapper operation');
                return $this->inner->$method(...$arguments);
            }
            public function get_row($sql,$output){
                $row=$this->inner->get_row($sql,$output);
                if($this->injections===0 && $sql===$this->exactRead){
                    if($this->inner->last_error || !$row || (int)$row['id']!==$this->id
                        || $row['public_id']!==$this->uuid || $row['uploaded_by_ref']!==$this->actor
                        || $row['original_key']!==$this->original || $row['rights_status']!=='pending'
                        || $row['rights_evidence']!==$this->oldEvidence || $row['deleted_at']!==null){
                        throw new RuntimeException('Own rights race identity changed');
                    }
                    $changed=$this->inner->update($this->table,['rights_evidence'=>$this->newEvidence],[
                        'id'=>$this->id,'public_id'=>$this->uuid,'original_key'=>$this->original,
                        'uploaded_by_ref'=>$this->actor,'rights_status'=>'pending',
                        'rights_evidence'=>$this->oldEvidence,'asset_version'=>1,'deleted_at'=>null,
                    ]);
                    if($changed!==1 || $this->inner->last_error)throw new RuntimeException('Own rights race injection failed');
                    ++$this->injections;
                }
                // Deliberately return the pre-race projection. Its strict PHP
                // comparison passes, leaving the real SQL UPDATE as the fence.
                return $row;
            }
        };
        $raceMedia=new Weact\Media($racingDb,new Weact\Storage());$conflict=false;
        try{$raceMedia->approveRights($uuid,'authorized','Import must not replace byte-changed review','admin',$actor,$beforeExpected);}
        catch(Weact\Conflict $expectedConflict){$conflict=true;}
        $check($racingDb->injections===1 && $conflict,'Real SQL CAS rejects equal-collation byte race');
        $after=$read();
        $check($after['rights_status']==='pending' && $after['rights_evidence']===$newEvidence,'SQL byte fence preserves concurrent review');
        $check((int)$after['asset_version']===1 && $after['uploaded_by_ref']===$actor,'Byte race retains fixture identity');
    }
} catch(Throwable $error) {
    // No database diagnostic, endpoint, credential, or underlying exception is printed.
    $failure=true;
} finally {
    try {
        if($created){
            $row=$read();
            if(!$row || (int)$row['id']!==$id || $row['public_id']!==$uuid
                || $row['uploaded_by_ref']!==$actor || $row['original_key']!==$original
                || $row['original_sha256']!==$sha || $row['original_filename']!==$filename
                || $row['deleted_at']!==null)throw new RuntimeException('Rights fixture cleanup ownership changed; preserve');
            foreach(['media_variants','animal_media','content_media','upload_sessions','media_jobs']as$table){
                if($countQuery($wpdb->prepare("SELECT COUNT(*) FROM {$p}{$table} WHERE asset_id=%d",$id))!==0){
                    throw new RuntimeException('Rights fixture gained references; preserve');
                }
            }
            $deleted=$wpdb->delete($p.'media_assets',[
                'id'=>$id,'public_id'=>$uuid,'uploaded_by_ref'=>$actor,
                'original_key'=>$original,'original_sha256'=>$sha,'original_filename'=>$filename,'deleted_at'=>null,
            ]);
            if($deleted!==1 || $wpdb->last_error)throw new RuntimeException('Rights fixture cleanup failed');
            $check($countQuery($wpdb->prepare("SELECT COUNT(*) FROM {$p}media_assets WHERE public_id=%s OR original_key=%s",$uuid,$original))===0,'Own rights fixture leaves no metadata residue');
        }
    } catch(Throwable $cleanupError) {
        $failure=true;
    } finally {
        remove_filter('pre_http_request',$noNetwork,PHP_INT_MAX);
        $wpdb->suppress_errors($oldSuppress);
    }
}
if($failure)throw new RuntimeException('Media rights stage fence failed; inspect owned fixture before retry');
echo 'media rights stage fence assertions passed: '.$assertions."\n";
