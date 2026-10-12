<?php
declare(strict_types=1);
namespace Weact;

/** Read-only planning. A ready input is not an apply authorization or reservation. */
final class MigrationDryRun
{
    private $db;
    private string $root;
    private string $prefix;
    public function __construct($db,string $inputRoot)
    {
        $this->db=$db;$this->root=$inputRoot;$this->prefix=$db->prefix.'weact_';
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$this->prefix))throw new \DomainException('Invalid DB scope');
    }

    public function run(string $file,string $role,\DateTimeImmutable $now):array
    {
        if($role!=='admin')throw new \DomainException('Migration requires administrator');
        $root=realpath($this->root);
        if(str_contains($file,':') || str_contains($file,"\0"))throw new \DomainException('Local trial JSON required');
        $path=realpath($file);
        if(!$root || !$path || !str_starts_with($path,$root.DIRECTORY_SEPARATOR)
            || !is_file($path) || strtolower(pathinfo($path,PATHINFO_EXTENSION))!=='json'){
            throw new \DomainException('Trial input outside configured directory');
        }
        $stream=@fopen($path,'rb');
        if(!$stream)throw new \DomainException('Trial input unreadable');
        try{$json=stream_get_contents($stream,MigrationManifest::MAX_BYTES+1);}
        finally{fclose($stream);}
        if($json===false)throw new \DomainException('Trial input unreadable');
        $report=MigrationManifest::inspect($json,$now);
        $report['existing_batch']=$this->row($this->db->prepare(
            "SELECT public_id,state FROM {$this->prefix}import_batches WHERE manifest_sha256=%s",$report['manifest_sha256']));
        foreach($report['items'] as &$item){
            if($item['state']!=='ready')continue;
            $projection=$item['projection'];
            $source=$this->row($this->db->prepare("SELECT id FROM {$this->prefix}source_records WHERE source_system=%s AND source_key=%s",
                'synthetic_fixture',$item['source_key']));
            $target=$this->row($this->db->prepare("SELECT id FROM {$this->prefix}animals WHERE public_id=%s OR slug=%s",
                $item['public_id'],$projection['slug']));
            $content=$this->row($this->db->prepare("SELECT id FROM {$this->prefix}contents WHERE public_id=%s",$item['public_id']));
            $species=$this->row($this->db->prepare("SELECT id FROM {$this->prefix}species WHERE code=%s AND active=1",$projection['species_code']));
            if($source)$item['issues'][]='source_identity_exists';
            if($target || $content)$item['issues'][]='target_identity_exists';
            if(!$species)$item['issues'][]='species_unavailable';
            if($item['issues']){$item['state']='needs_review';$item['projection']=null;}
        }
        unset($item);
        $report['counts']=MigrationManifest::counts($report['items']);
        $report['read_only']=true;$report['can_apply']=false;
        return $report;
    }

    private function row(string $sql):?array
    {
        $row=$this->db->get_row($sql,ARRAY_A);
        if($this->db->last_error)throw new \RuntimeException('Migration conflict query failed');
        return $row;
    }

    public static function register(string $inputRoot='/workspace/fixtures/migration'):void
    {
        if(!defined('WP_CLI') || !WP_CLI)return;
        \WP_CLI::add_command('weact migrate dry-run',function($args,$assoc)use($inputRoot){
            global $wpdb;
            try{
                if(weact_role()!=='admin' || get_current_user_id()<1)throw new \DomainException('Migration requires administrator');
                if($args || array_diff(array_keys($assoc),['file']) || !is_string($assoc['file']??null)){
                    throw new \DomainException('Use --file with a local trial JSON');
                }
                $report=(new self($wpdb,$inputRoot))->run($assoc['file'],'admin',new \DateTimeImmutable('now',new \DateTimeZone('UTC')));
                \WP_CLI::line(wp_json_encode($report));
            }catch(\Throwable $e){\WP_CLI::error('Migration dry-run failed; check administrator, trial input and DB availability. No import performed.');}
        });
    }
}
