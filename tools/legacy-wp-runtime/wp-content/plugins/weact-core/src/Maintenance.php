<?php
declare(strict_types=1);
namespace Weact;

/** Internal queue runner and non-destructive collection plan. No public routes. */
final class Maintenance
{
    private $db;
    private Media $media;
    private string $prefix;
    public function __construct($db,Media $media)
    {
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$db->prefix))throw new \DomainException('Unsafe maintenance prefix');
        $this->db=$db;$this->media=$media;$this->prefix=$db->prefix.'weact_';
    }
    private function check($result): void {if($result===false)throw new \RuntimeException('Maintenance database operation failed');}
    private function scope(array $assets): string
    {
        if(count($assets)>20 || !array_is_list($assets))throw new \DomainException('Invalid asset scope');
        foreach($assets as$id)if(!is_string($id) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/Di',$id))throw new \DomainException('Invalid asset scope');
        return $assets?' AND m.public_id IN ('.implode(',',array_map(fn($id)=>$this->db->prepare('%s',$id),$assets)).')':'';
    }
    public function runQueue(int $limit=10,array $assets=[]): array
    {
        if($limit<1 || $limit>20)throw new \DomainException('Queue limit must be 1 to 20');
        $scope=$this->scope($assets);
        $rows=$this->db->get_results($this->db->prepare("SELECT j.id,j.asset_id,j.asset_version,j.attempts,m.public_id FROM {$this->prefix}media_jobs j JOIN {$this->prefix}media_assets m ON m.id=j.asset_id WHERE m.deleted_at IS NULL AND m.asset_version=j.asset_version AND j.pipeline_version=%s AND j.available_at<=UTC_TIMESTAMP(6) AND (j.state IN ('queued','retry_wait') OR (j.state='running' AND (j.lease_until IS NULL OR j.lease_until<=UTC_TIMESTAMP(6))))$scope ORDER BY j.available_at,j.id LIMIT %d",ImageProcessor::VERSION,$limit),ARRAY_A);
        if($rows===null || $this->db->last_error)throw new \RuntimeException('Queue query failed');
        $report=['processed'=>0,'succeeded'=>0,'retry_wait'=>0,'failed'=>0,'deferred'=>0,'items'=>[]];
        foreach($rows as$row){
            $code=null;$state=null;
            if((int)$row['attempts']>=3){
                $this->check($this->db->query('START TRANSACTION'));
                try{
                    $changed=$this->db->query($this->db->prepare("UPDATE {$this->prefix}media_jobs SET state='failed',lease_until=NULL,last_error_code='retry_exhausted' WHERE id=%d AND attempts>=3 AND (state IN ('queued','retry_wait') OR (state='running' AND (lease_until IS NULL OR lease_until<=UTC_TIMESTAMP(6))))",$row['id']));
                    $this->check($changed);
                    if($changed){$this->check($this->db->update($this->prefix.'media_assets',['processing_status'=>'failed'],['id'=>$row['asset_id'],'asset_version'=>$row['asset_version']]));$state='failed';$code='retry_exhausted';}
                    $this->check($this->db->query('COMMIT'));
                }catch(\Throwable $e){$this->db->query('ROLLBACK');throw $e;}
            }else{
                try{$this->media->process($row['public_id'],'admin','system:weact-media-worker');$state='succeeded';}
                catch(Conflict $e){$state=null;}
                catch(\Throwable $e){
                    $job=$this->db->get_row($this->db->prepare("SELECT state,last_error_code FROM {$this->prefix}media_jobs WHERE id=%d",$row['id']),ARRAY_A);
                    if($job && in_array($job['state'],['retry_wait','failed'],true)){$state=$job['state'];$code=$job['last_error_code'];}
                }
            }
            if($state===null){$report['deferred']++;continue;}
            $report['processed']++;$report[$state]++;
            $report['items'][]=['asset'=>$row['public_id'],'state'=>$state,'error_code'=>$code];
        }
        return $report;
    }
    public function status(int $limit=20,array $assets=[]): array
    {
        if($limit<1 || $limit>100)throw new \DomainException('Status limit must be 1 to 100');
        $scope=$this->scope($assets);
        $states=array_fill_keys(['queued','running','retry_wait','succeeded','failed'],0);
        $rows=$this->db->get_results("SELECT j.state,COUNT(*) total FROM {$this->prefix}media_jobs j JOIN {$this->prefix}media_assets m ON m.id=j.asset_id WHERE m.deleted_at IS NULL $scope GROUP BY j.state",ARRAY_A);
        if($rows===null || $this->db->last_error)throw new \RuntimeException('Status query failed');
        foreach($rows as$row)$states[$row['state']]=(int)$row['total'];
        $failures=$this->db->get_results("SELECT m.public_id asset,j.attempts,j.last_error_code error_code FROM {$this->prefix}media_jobs j JOIN {$this->prefix}media_assets m ON m.id=j.asset_id WHERE m.deleted_at IS NULL AND j.state='failed' $scope ORDER BY j.id DESC LIMIT $limit",ARRAY_A);
        if($failures===null || $this->db->last_error)throw new \RuntimeException('Failure status query failed');
        return ['states'=>$states,'failures'=>$failures];
    }
    public function orphanPlan(int $limit=20,array $assets=[]): array
    {
        if($limit<1 || $limit>100)throw new \DomainException('Plan limit must be 1 to 100');
        $scope=$this->scope($assets);
        // References protect assets regardless of the owner's publication/protection state.
        // An accepted unlinked upload is an operator recovery record, not garbage.
        $protection=" AND NOT EXISTS (SELECT 1 FROM {$this->prefix}animal_media am WHERE am.asset_id=m.id) AND NOT EXISTS (SELECT 1 FROM {$this->prefix}content_media cm WHERE cm.asset_id=m.id) AND NOT EXISTS (SELECT 1 FROM {$this->prefix}upload_sessions u WHERE u.asset_id=m.id AND u.state='accepted' AND u.linked_at IS NULL) AND NOT EXISTS (SELECT 1 FROM {$this->prefix}media_jobs j WHERE j.asset_id=m.id AND j.state IN ('queued','retry_wait','running'))";
        $derivatives=$this->db->get_results("SELECT m.public_id asset,v.object_key `key`,v.variant,v.version FROM {$this->prefix}media_variants v JOIN {$this->prefix}media_assets m ON m.id=v.asset_id WHERE m.created_at<UTC_TIMESTAMP()-INTERVAL 7 DAY AND v.created_at<UTC_TIMESTAMP()-INTERVAL 7 DAY $protection $scope ORDER BY v.created_at,v.id LIMIT $limit",ARRAY_A);
        if($derivatives===null || $this->db->last_error)throw new \RuntimeException('Collection plan query failed');
        $staging=$this->db->get_results("SELECT u.public_id upload,u.staging_key `key` FROM {$this->prefix}upload_sessions u WHERE u.expires_at<UTC_TIMESTAMP()-INTERVAL 7 DAY AND u.state IN ('expired','rejected') AND u.asset_id IS NULL".($assets?' AND 1=0':'')." ORDER BY u.expires_at,u.id LIMIT $limit",ARRAY_A);
        if($staging===null || $this->db->last_error)throw new \RuntimeException('Staging plan query failed');
        return ['dry_run'=>true,'grace_days'=>7,'derivatives'=>$derivatives,'staging'=>$staging,
                'original_retention'=>'preserved','inventory_scope'=>'database_manifest_only'];
    }
    public static function register(): void
    {
        // Deterministic stage tests explicitly opt in to queue runs. Deployment may enable cron.
        add_filter('cron_schedules',function($schedules){$schedules['weact_minute']=['interval'=>60,'display'=>'WEACT media every minute'];return $schedules;});
        add_action('init',function(){try{self::ensureSchedule();}catch(\Throwable $e){update_option('weact_media_worker_last_run',['at'=>gmdate('c'),'error_code'=>'schedule_failed'],false);}});
        add_action('weact_media_tick',function(){
            if(getenv('WEACT_WORKER_ENABLED')!=='1')return;
            try{global $wpdb;$report=(new self($wpdb,new Media($wpdb,new Storage())))->runQueue(5);update_option('weact_media_worker_last_run',['at'=>gmdate('c'),'report'=>$report],false);}
            catch(\Throwable $e){update_option('weact_media_worker_last_run',['at'=>gmdate('c'),'error_code'=>'worker_failed'],false);}
        });
        if(defined('WP_CLI') && WP_CLI){
            \WP_CLI::add_command('weact media status',function($args,$assoc){global $wpdb;try{$limit=self::cliLimit($assoc,100,20);$assets=isset($assoc['asset'])?[$assoc['asset']]:[];$report=(new self($wpdb,new Media($wpdb,new Storage())))->status($limit,$assets);\WP_CLI::line(wp_json_encode($report));}catch(\Throwable $e){\WP_CLI::error('Media status query failed.');}});
            \WP_CLI::add_command('weact media work',function($args,$assoc){global $wpdb;try{$limit=self::cliLimit($assoc,20,10);$assets=isset($assoc['asset'])?[$assoc['asset']]:[];$report=(new self($wpdb,new Media($wpdb,new Storage())))->runQueue($limit,$assets);\WP_CLI::line(wp_json_encode($report));}catch(\Throwable $e){\WP_CLI::error('Media worker failed; inspect sanitized job status.');}});
            \WP_CLI::add_command('weact media plan',function($args,$assoc){global $wpdb;try{$limit=self::cliLimit($assoc,100,20);$assets=isset($assoc['asset'])?[$assoc['asset']]:[];$report=(new self($wpdb,new Media($wpdb,new Storage())))->orphanPlan($limit,$assets);\WP_CLI::line(wp_json_encode($report));}catch(\Throwable $e){\WP_CLI::error('Collection dry-run failed.');}});
            \WP_CLI::add_command('weact media collect',function($args,$assoc){
                global $wpdb;
                try{
                    if($args || !is_string($assoc['asset']??null) || array_diff(array_keys($assoc),['asset','apply','plan-hash']))throw new \DomainException('Exact collection scope required');
                    $collector=new GarbageCollector($wpdb,new Storage());
                    if(isset($assoc['apply'])){
                        if($assoc['apply']!==true)throw new \DomainException('Apply must be an explicit flag');
                        if(!is_string($assoc['plan-hash']??null))throw new \DomainException('Reviewed plan hash required');
                        $report=$collector->apply($assoc['asset'],$assoc['plan-hash']);
                        update_option('weact_media_collection_last_run',['at'=>gmdate('c'),'report'=>$report],false);
                    }else{$report=$collector->plan($assoc['asset']);}
                    \WP_CLI::line(wp_json_encode($report));
                    if(($report['failed']??0)>0)\WP_CLI::error('Collection incomplete; rerun scoped dry-run before retry.');
                }catch(\Throwable $e){\WP_CLI::error('Scoped collection failed; originals retained.');}
            });
            \WP_CLI::add_command('weact media inventory',function($args,$assoc){
                global $wpdb;
                try{
                    if($args || array_diff(array_keys($assoc),['limit','max-pages']))throw new \DomainException('Invalid inventory options');
                    $limit=self::cliLimit($assoc,100,20);$pages=self::cliLimit(['limit'=>$assoc['max-pages']??'20'],50,20);
                    $storage=new Storage();$maintenance=new self($wpdb,new Media($wpdb,$storage));
                    $report=(new Collector($wpdb,$storage,$maintenance))->report($limit,$pages);
                    \WP_CLI::line(wp_json_encode($report));
                }catch(\Throwable $e){\WP_CLI::error('Scoped inventory failed; no objects modified.');}
            });
        }
    }
    public static function ensureSchedule(): void
    {
        if(getenv('WEACT_WORKER_ENABLED')==='1' && !wp_next_scheduled('weact_media_tick')){
            $result=wp_schedule_event(time()+60,'weact_minute','weact_media_tick',[],true);
            if(is_wp_error($result) || $result===false)throw new \RuntimeException('Worker schedule failed');
        }
    }
    private static function cliLimit(array $assoc,int $max,int $default): int
    {
        $value=$assoc['limit']??(string)$default;
        if(!is_string($value) || !preg_match('/^[0-9]{1,3}$/D',$value) || (int)$value<1 || (int)$value>$max)throw new \DomainException('Invalid maintenance limit');
        return (int)$value;
    }
}
