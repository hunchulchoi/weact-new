<?php
declare(strict_types=1);
define('ARRAY_A', 'ARRAY_A');
define('WP_CLI',true);
final class WP_CLI {
    public static array $commands=[];
    public static string $output='';
    public static function add_command($name,$callback){self::$commands[$name]=$callback;}
    public static function line($line){self::$output=$line;}
    public static function error($message){throw new RuntimeException($message);}
}
$testRole='admin';$testUser=42;
function weact_role(){global $testRole;return $testRole;}
function get_current_user_id(){global $testUser;return $testUser;}
function wp_json_encode($data){return json_encode($data);}
require_once '/app/wp-content/plugins/weact-core/src/Animal.php';
require_once '/app/wp-content/plugins/weact-core/src/MigrationManifest.php';
require_once '/app/wp-content/plugins/weact-core/src/MigrationDryRun.php';
$assertions=0;
function dry_assert(bool $ok,string $message):void {global $assertions;$assertions++;if(!$ok)throw new RuntimeException($message);}
final class DryDatabase {
    public string $prefix='test_';
    public string $last_error='';
    public array $queries=[];
    public bool $collide=false;
    public bool $fail=false;
    public bool $speciesMissing=false;
    public function prepare($sql,...$args){return vsprintf(str_replace('%s',"'%s'",$sql),$args);}
    public function get_row($sql,$type){
        $this->queries[]=$sql;
        if($this->fail){$this->last_error='secret database detail';return null;}
        if(str_contains($sql,'import_batches'))return ['public_id'=>'existing-batch','state'=>'validated'];
        if(str_contains($sql,'weact_species'))return $this->speciesMissing?null:['id'=>1];
        return $this->collide?['id'=>42]:null;
    }
    public function query($sql){throw new RuntimeException('Mutation prohibited');}
}
$mapped=['public_id'=>'10000000-0000-4000-8000-000000000001','slug'=>'synthetic-one','name'=>'합성 하나','species_code'=>'dog','sex'=>'unknown',
    'protection_status'=>'in_care','adoption_status'=>'available','application_status'=>'closed','publication_status'=>'draft','is_hall_of_fame'=>false];
$pack=['fixture_origin'=>'synthetic','manifest_version'=>'1.0','records'=>[
    ['source_system'=>'synthetic_fixture','source_key'=>'synthetic:dry:1','source_url'=>'https://example.org/synthetic/one','entity_kind'=>'animal','mapped'=>$mapped]]];
$dir=sys_get_temp_dir().'/migration-dry-'.bin2hex(random_bytes(8));mkdir($dir,0700);
$file=$dir.'/input.json';$bytes=json_encode($pack,JSON_UNESCAPED_UNICODE);file_put_contents($file,$bytes);
$now=new DateTimeImmutable('2026-10-09T00:00:00Z');$db=new DryDatabase();$runner=new Weact\MigrationDryRun($db,$dir);
try {
    foreach(['guest','operator','administrator',''] as $role){
        try{$runner->run($file,$role,$now);throw new RuntimeException('Unauthorized role accepted');}
        catch(DomainException $e){dry_assert(count($db->queries)===0,'Denied before DB access');}
    }
    foreach(['/etc/passwd','https://example.org/input.json','php://memory',$dir] as $bad){
        try{$runner->run($bad,'admin',$now);throw new RuntimeException('Unsafe path accepted');}
        catch(DomainException $e){dry_assert(count($db->queries)===0,'Denied before DB access');}
    }
    symlink('/etc/passwd',$dir.'/escape.json');
    try{$runner->run($dir.'/escape.json','admin',$now);throw new RuntimeException('Symlink escape accepted');}
    catch(DomainException $e){dry_assert(count($db->queries)===0,'Symlink escape before DB access');}
    try{Weact\Animal::normalize(array_replace($mapped,['weight_kg'=>0.0001]),$now);throw new RuntimeException('Rounded zero weight accepted');}
    catch(DomainException $e){dry_assert(true,'Weight must remain positive at DB precision');}
    $report=$runner->run($file,'admin',$now);
    dry_assert($report['read_only']===true && $report['can_apply']===false,'Read-only, apply unavailable');
    dry_assert($report['counts']['ready']===1 && $report['manifest_sha256']===hash('sha256',$bytes),'Exact manifest SHA and ready');
    dry_assert($report['existing_batch']['state']==='validated','Existing batch reported');
    $db->speciesMissing=true;$report=$runner->run($file,'admin',$now);
    dry_assert($report['counts']['needs_review']===1 && in_array('species_unavailable',$report['items'][0]['issues'],true),'Absent or inactive species needs review');
    $db->speciesMissing=false;
    $db->collide=true;$report=$runner->run($file,'admin',$now);
    dry_assert($report['counts']['ready']===0 && $report['counts']['needs_review']===1,'Existing source/target retained');
    dry_assert(in_array('source_identity_exists',$report['items'][0]['issues'],true),'Source conflict reason');
    dry_assert(in_array('target_identity_exists',$report['items'][0]['issues'],true),'Target conflict reason');
    foreach($db->queries as $query)dry_assert(str_starts_with($query,'SELECT '),'Only SELECT allowed');
    $db->fail=true;
    try{$runner->run($file,'admin',$now);throw new RuntimeException('DB error accepted');}
    catch(RuntimeException $e){dry_assert($e->getMessage()==='Migration conflict query failed','Sanitized DB error');}
    dry_assert(file_get_contents($file)===$bytes,'Input bytes unchanged');
    $db->fail=false;$db->last_error='';$db->collide=false;$wpdb=$db;
    Weact\MigrationDryRun::register($dir);
    dry_assert(array_keys(WP_CLI::$commands)===['weact migrate dry-run'],'Only read-only CLI registered');
    $callback=WP_CLI::$commands['weact migrate dry-run'];
    $callback([],['file'=>$file]);$cli=json_decode(WP_CLI::$output,true);
    dry_assert($cli['can_apply']===false && $cli['counts']['ready']===1,'Authorized CLI reports read-only plan');
    foreach([['guest',0,[],['file'=>$file]],['operator',42,[],['file'=>$file]],['admin',0,[],['file'=>$file]],
        ['admin',42,['apply'],['file'=>$file]],['admin',42,[],['file'=>$file,'apply'=>true]],['admin',42,[],[]]] as $case){
        [$testRole,$testUser,$args,$assoc]=$case;$count=count($db->queries);
        try{$callback($args,$assoc);throw new RuntimeException('Invalid CLI request accepted');}
        catch(RuntimeException $e){dry_assert(str_starts_with($e->getMessage(),'Migration dry-run failed;'),'Sanitized CLI denial');}
        dry_assert(count($db->queries)===$count,'CLI denial before DB query');
    }
} finally {unlink($file);unlink($dir.'/escape.json');rmdir($dir);}
echo "migration dry-run assertions passed: $assertions\n";
