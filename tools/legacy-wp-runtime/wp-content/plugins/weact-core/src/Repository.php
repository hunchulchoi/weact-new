<?php
declare(strict_types=1);
namespace Weact;

final class Conflict extends \RuntimeException {}

final class Repository
{
    private $db;
    private string $prefix;
    public function __construct($db)
    {
        if (!preg_match('/^[a-zA-Z0-9_]+$/D',$db->prefix)) { throw new \DomainException('Unsafe table prefix'); }
        $this->db=$db; $this->prefix=$db->prefix.'weact_';
    }
    public function get(string $uuid, bool $lock=false): ?array
    {
        $row=$this->db->get_row($this->db->prepare("SELECT a.*,s.code species_code FROM {$this->prefix}animals a JOIN {$this->prefix}species s ON s.id=a.species_id WHERE a.public_id=%s".($lock?' FOR UPDATE':''),$uuid),ARRAY_A);
        if ($lock && ($this->queryFailed() || ($row!==null && (!is_array($row) || $row===[])))) {
            throw new \RuntimeException('Locked animal query failed');
        }
        if ($lock && class_exists(DomainAnimalMutation::class)) { DomainAnimalMutation::guard(strtolower($uuid)); }
        if ($lock && class_exists(DomainAnimalStateMutation::class)) { DomainAnimalStateMutation::guard(strtolower($uuid)); }
        if (!$row) { return null; }
        foreach (['id','species_id','version','age_observed_months'] as $key) {
            if ($row[$key]!==null) { $row[$key]=(int)$row[$key]; }
        }
        $row['is_hall_of_fame']=(bool)$row['is_hall_of_fame'];
        if ($row['weight_kg']!==null) { $row['weight_kg']=(float)$row['weight_kg']; }
        return $row;
    }
    public function stateHistory(array $animal,string $role): array
    {
        if(!in_array($role,['operator','admin'],true) || !Policy::canRead($role,$animal))throw new \DomainException('History access forbidden');
        if(!is_int($animal['id']??null) || $animal['id']<1)throw new \DomainException('Invalid native animal ID');
        $rows=$this->db->get_results($this->db->prepare("SELECT axis,old_value,new_value,reason,actor_ref,occurred_at FROM {$this->prefix}animal_state_events WHERE animal_id=%d ORDER BY occurred_at DESC,id DESC LIMIT 50",$animal['id']),ARRAY_A);
        if(!is_array($rows) || !empty($this->db->last_error))throw new \RuntimeException('Animal history query failed');
        foreach($rows as$row){if(!is_array($row))throw new \RuntimeException('Animal history query failed');}
        return $rows;
    }
    /** Raw management photo rows stay server-side, including unavailable derivatives. */
    public function photoRows(array $animal,string $role): array
    {
        if(!in_array($role,['operator','admin'],true) || !Policy::canRead($role,$animal))throw new \DomainException('Photo access forbidden');
        if(!is_int($animal['id']??null) || $animal['id']<1)throw new \DomainException('Invalid native animal ID');
        $rows=$this->db->get_results($this->db->prepare("SELECT m.id AS asset_id,m.public_id AS asset_public_id,m.asset_version,m.processing_status,m.rights_status,am.alt_text,am.caption,am.position,v.id AS derivative_id,v.variant,v.version AS derivative_version,v.object_key,v.mime_type,v.byte_size,v.width_px,v.height_px,v.sha256 FROM {$this->prefix}animal_media am JOIN {$this->prefix}media_assets m ON m.id=am.asset_id LEFT JOIN {$this->prefix}media_variants v ON v.asset_id=m.id AND v.version=m.asset_version AND v.variant IN ('card_320','detail_960') WHERE am.animal_id=%d AND m.deleted_at IS NULL ORDER BY am.position,m.id,v.variant LIMIT 81",$animal['id']),ARRAY_A);
        if(!is_array($rows) || count($rows)>80 || !empty($this->db->last_error))throw new \RuntimeException('Animal photo query failed');
        foreach($rows as$row){if(!is_array($row))throw new \RuntimeException('Animal photo query failed');}
        return $rows;
    }
    /** Trusted hooks share this connection and cannot own a transaction or external effects.
     * beforeWrite may return only the exact locked owner for a no-write replay.
     * transactionGuard must verify an active transaction; never called after COMMIT. */
    public function save(array $input,string $role,string $actor,?int $expectedVersion,string $reason='',?callable $beforeCommit=null,?callable $beforeWrite=null,?callable $transactionGuard=null): array
    {
        if (!in_array($role,['operator','admin'],true)) { throw new \DomainException('Mutation forbidden'); }
        $videos=array_key_exists('videos',$input)?ExternalVideo::normalizeEntries($input['videos']):null;
        $now=new \DateTimeImmutable('now',new \DateTimeZone('UTC'));
        $guard=static function()use($transactionGuard): void {if($transactionGuard!==null)$transactionGuard();};
        $this->check($this->db->query('START TRANSACTION'));
        try {
            $guard();
            $uuid=$input['public_id']??wp_generate_uuid4();
            if (!is_string($uuid) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/Di',$uuid)) { throw new \DomainException('Invalid public ID'); }
            $old=$this->get($uuid,true);
            $guard();
            if($beforeWrite!==null){
                $guard();$replay=$beforeWrite($old);$guard();
                if($replay!==null){
                    if($old===null || $replay!==$old)throw new \RuntimeException('Invalid trusted animal replay');
                    $this->check($this->db->query('ROLLBACK'));
                    if($this->queryFailed())throw new \RuntimeException('Replay rollback failed');
                    return$old;
                }
            }
            $events=[];
            if ($old) {
                if (!Policy::canRead($role,$old)) { throw new \DomainException('Record access forbidden'); }
                if ($expectedVersion===null || $old['version']!==$expectedVersion) { throw new Conflict('Record changed; reload before saving'); }
                $changes=array_intersect_key($input,Animal::AXES);
                $transition=Animal::transition($old,$changes,$role,$reason,$now);
                $data=array_replace($old,$input,$transition['animal']);
                // Transition provides state axes only; other editable fields come from input.
                $editable=array_diff_key($input,Animal::AXES,array_flip(['id','species_id','version','public_id','created_at','updated_at','deleted_at','protection_changed_at','adoption_changed_at','application_changed_at','publication_changed_at']));
                $data=Animal::normalize(array_replace($data,$editable),$now);
                $data['version']=$old['version']+1;
                $events=$transition['events'];
            } else {
                if ($expectedVersion!==null) { throw new Conflict('Record does not exist'); }
                unset($input['protection_changed_at'],$input['adoption_changed_at'],$input['application_changed_at'],$input['publication_changed_at'],$input['deleted_at'],$input['version']);
                // New records begin as drafts; publish through the audited update path.
                foreach (Animal::AXES as $axis=>$values) {
                    if (isset($input[$axis]) && $input[$axis]!==$values[0] && !($axis==='application_status' && $input[$axis]==='closed')) {
                        throw new \DomainException('Create a draft before changing state');
                    }
                }
                $input['public_id']=$uuid;
                $input['slug']=$input['slug']??'animal-'.$uuid;
                $data=Animal::normalize($input,$now); $data['version']=1;
            }
            if (!is_string($data['slug']) || !preg_match('/^[a-z0-9][a-z0-9-]{0,190}$/D',$data['slug'])) { throw new \DomainException('Invalid slug'); }
            $species=$this->db->get_var($this->db->prepare("SELECT id FROM {$this->prefix}species WHERE code=%s AND active=1",$data['species_code']));
            if ($this->queryFailed()) { throw new \RuntimeException('Species query failed'); }
            if (!$species) { throw new \DomainException('Unknown species'); }
            if ($old && $data['publication_status']==='published') {
                $unsafe=$this->db->get_var($this->db->prepare("SELECT COUNT(*) FROM {$this->prefix}animal_media am JOIN {$this->prefix}media_assets m ON m.id=am.asset_id WHERE am.animal_id=%d AND (m.processing_status<>'ready' OR m.rights_status NOT IN ('authorized','self_created') OR m.deleted_at IS NOT NULL OR (SELECT COUNT(*) FROM {$this->prefix}media_variants v WHERE v.asset_id=m.id AND v.version=m.asset_version)<>4)",$old['id']));
                if ($this->queryFailed() || (!is_int($unsafe) && (!is_string($unsafe) || !preg_match('/^(?:0|[1-9][0-9]*)$/D',$unsafe)))
                    || filter_var($unsafe,FILTER_VALIDATE_INT)===false || (int)$unsafe<0) {
                    throw new \RuntimeException('Gallery safety query failed');
                }
                if ($unsafe>0) { throw new \DomainException('Gallery must finish processing and rights review before publishing'); }
            }
            $stored=$data; $stored['is_hall_of_fame']=(int)$stored['is_hall_of_fame']; unset($stored['species_code']); $stored['species_id']=(int)$species;
            foreach (['protection_changed_at','adoption_changed_at','application_changed_at','publication_changed_at'] as $key) {
                if ($stored[$key]===null) { $stored[$key]=$now->format('Y-m-d H:i:s.u'); }
            }
            $stored['updated_at']=$now->format('Y-m-d H:i:s.u');
            $guard();
            if ($old) { $guard();$this->check($this->db->update($this->prefix.'animals',$stored,['id'=>$old['id']]));$guard();$id=$old['id']; }
            else { $guard();$this->check($this->db->insert($this->prefix.'animals',$stored));$guard();$id=(int)$this->db->insert_id; }
            if($videos!==null){
                $guard();$this->check($this->db->delete($this->prefix.'external_links',['animal_id'=>$id,'kind'=>'video']));$guard();
                foreach($videos as$position=>$video){$guard();$this->check($this->db->insert($this->prefix.'external_links',['animal_id'=>$id,'kind'=>'video','url'=>$video['url'],'label'=>$video['label'],'position'=>$position]));$guard();}
            }
            foreach ($events as $event) { $guard();$this->check($this->db->insert($this->prefix.'animal_state_events',array_replace($event,['animal_id'=>$id,'actor_ref'=>$actor])));$guard(); }
            $guard();
            $result=$this->get($uuid);
            if($result===null || $this->queryFailed()){throw new \RuntimeException('Saved record query failed');}
            $guard();
            if($beforeCommit!==null){$beforeCommit($result);}
            $guard();
            $this->check($this->db->query('COMMIT'));
            return $result;
        } catch (\Throwable $e) {
            $this->check($this->db->query('ROLLBACK'));
            if($this->queryFailed())throw new \RuntimeException('Animal rollback failed');
            throw $e;
        }
    }
    private function check($result): void
    {
        if ($result===false || $this->queryFailed()) { throw new \RuntimeException('Database operation failed'); }
    }
    private function queryFailed(): bool
    {
        // wpdb uses an empty string; existing test adapters also use null.
        return ($this->db->last_error??'')!=='';
    }
    public function publicAnimal(array $row,bool $includeDetails=true): array
    {
        $animal=Policy::publicProjection($row);
        $animal['age_months']=Animal::ageMonths($row,new \DateTimeImmutable());
        $animal['videos']=$this->videos($row);
        $animal['gallery']=(new Media($this->db,new Storage()))->publicGallery($row);
        if($includeDetails){
            $animal['related_contents']=(new Contents($this->db))->related($row);
            if(Policy::isPublic($row)){
                $source=$this->db->get_row($this->db->prepare("SELECT source_url,observed_at FROM {$this->prefix}source_records WHERE animal_id=%d AND source_system='weact_public' AND mapping_status='mapped' ORDER BY id LIMIT 1",$row['id']),ARRAY_A);
                if($this->db->last_error)throw new \RuntimeException('Public source reference query failed');
                if($source && ($reference=Contents::sourceReference($source['source_url'],$source['observed_at'])))$animal['source_reference']=$reference;
            }
        }
        return $animal;
    }
    public function videos(array $animal): array
    {
        $rows=$this->db->get_results($this->db->prepare("SELECT url,label FROM {$this->prefix}external_links WHERE animal_id=%d AND kind='video' ORDER BY position,id LIMIT 3",$animal['id']),ARRAY_A);
        if($rows===null || $this->db->last_error)throw new \RuntimeException('Video query failed');
        $videos=[];$seen=[];
        foreach($rows as$row){
            try{$video=ExternalVideo::normalizeEntries([$row])[0];}catch(\DomainException $e){continue;}
            if(isset($seen[$video['embed_url']]))continue;$seen[$video['embed_url']]=true;$videos[]=$video;
        }
        return $videos;
    }
    public function publicList(array $filters): array
    {
        foreach(['tab','q','species','sex'] as$key){
            if(isset($filters[$key]) && !is_string($filters[$key]))throw new \DomainException('Invalid '.$key.' filter');
            if(isset($filters[$key]))$filters[$key]=trim($filters[$key]);
        }
        if(isset($filters['q']) && mb_strlen($filters['q'])>120)throw new \DomainException('Search name is too long');
        if(!empty($filters['sex']) && !in_array($filters['sex'],['male','female','unknown'],true))throw new \DomainException('Invalid sex filter');
        if(!empty($filters['species'])){
            if(!preg_match('/^[a-z][a-z0-9_-]{0,31}$/D',$filters['species']) ||
                !$this->db->get_var($this->db->prepare("SELECT id FROM {$this->prefix}species WHERE code=%s AND active=1",$filters['species'])))throw new \DomainException('Invalid species filter');
        }
        foreach(['offset','limit'] as$key){
            if(!isset($filters[$key]) || $filters[$key]==='')continue;
            $value=$filters[$key];
            if((!is_int($value) && (!is_string($value) || !preg_match('/^[0-9]{1,7}$/D',$value))) || (int)$value<($key==='limit'?1:0) || (int)$value>1000000)throw new \DomainException('Invalid pagination');
        }
        foreach(['min_age','max_age','min_weight','max_weight'] as$key){
            $value=$filters[$key]??null;
            if($value===null || $value==='')continue;
            $max=str_ends_with($key,'weight')?999.999:65535;
            if((!is_int($value) && !is_float($value) && !is_string($value)) || !is_numeric($value) || !is_finite((float)$value) || (float)$value<0 || (float)$value>$max)throw new \DomainException('Invalid numeric filter');
        }
        $tab=$filters['tab']??'available';
        if(!is_string($tab))throw new \DomainException('Invalid tab');
        $where=[Policy::publicTabWhere($tab)];$args=[];
        foreach (['species'=>'s.code','sex'=>'a.sex'] as $key=>$column) {
            if (!empty($filters[$key])) { $where[]="$column=%s"; $args[]=$filters[$key]; }
        }
        if (!empty($filters['q'])) { $where[]='a.name LIKE %s'; $args[]='%'.$this->db->esc_like(mb_substr((string)$filters['q'],0,120)).'%'; }
        $today=(new \DateTimeImmutable('now',new \DateTimeZone('Asia/Seoul')))->format('Y-m-d');
        $age="CASE WHEN a.birth_date IS NOT NULL THEN TIMESTAMPDIFF(MONTH,a.birth_date,'$today') WHEN a.age_observed_on IS NOT NULL THEN a.age_observed_months+TIMESTAMPDIFF(MONTH,a.age_observed_on,'$today') ELSE NULL END";
        foreach (['age'=>$age,'weight'=>'a.weight_kg'] as $field=>$column) {
            $min=$filters['min_'.$field]??null; $max=$filters['max_'.$field]??null;
            if ($min!==null && $min!=='' && $max!==null && $max!=='' && (float)$min>(float)$max) { throw new \DomainException('Minimum exceeds maximum'); }
            foreach (['min'=>'>=','max'=>'<='] as $edge=>$op) {
                $value=$filters[$edge.'_'.$field]??null;
                if ($value===null || $value==='') { continue; }
                if (!is_numeric($value) || !is_finite((float)$value) || (float)$value<0 || (float)$value>65535) { throw new \DomainException('Invalid numeric filter'); }
                $where[]="($column) $op %f"; $args[]=(float)$value;
            }
        }
        $query=" FROM {$this->prefix}animals a JOIN {$this->prefix}species s ON s.id=a.species_id WHERE ".implode(' AND ',$where);
        $prepared=$args?$this->db->prepare($query,...$args):$query;
        $total=(int)$this->db->get_var('SELECT COUNT(*)'.$prepared);
        $limit=min(24,max(1,(int)($filters['limit']??24))); $offset=max(0,(int)($filters['offset']??0));
        $rows=$this->db->get_results('SELECT a.public_id'.$prepared.$this->db->prepare(' ORDER BY a.name,a.id LIMIT %d OFFSET %d',$limit,$offset),ARRAY_A);
        $animals=[];
        foreach ($rows as $row) { $animals[]=$this->publicAnimal($this->get($row['public_id']),false); }
        return ['items'=>$animals,'total'=>$total,'offset'=>$offset,'has_more'=>$offset+count($animals)<$total];
    }

    public function manageList(string $role,array $filters): array
    {
        if(!in_array($role,['operator','admin'],true))throw new \DomainException('List forbidden');
        if(isset($filters['q']) && !is_string($filters['q']))throw new \DomainException('Invalid name filter');
        $where="a.deleted_at IS NULL";
        if($role==='operator')$where.=" AND a.protection_status<>'deceased'";
        if(!empty($filters['q']))$where.=$this->db->prepare(' AND a.name LIKE %s','%'.$this->db->esc_like(mb_substr((string)$filters['q'],0,120)).'%');
        foreach(Animal::AXES as$key=>$values){
            if(!isset($filters[$key]) || $filters[$key]==='')continue;
            if(!is_string($filters[$key]) || !in_array($filters[$key],$values,true))throw new \DomainException('Invalid list filter');
            $where.=$this->db->prepare(' AND a.'.$key.'=%s',$filters[$key]);
        }
        $publicTab=$filters['public_tab']??'';
        if($publicTab!=='' && $publicTab!==null){
            if(!is_string($publicTab) || !in_array(trim($publicTab),['all','available','preparing','adopted','honorary'],true))throw new \DomainException('Invalid public tab');
            $publicTab=trim($publicTab);
        }else $publicTab='';
        if($publicTab!=='' && $publicTab!=='all')$where.=' AND ('.\Weact\Policy::publicTabWhere($publicTab,'a').')';
        $limit=24;$offset=max(0,(int)($filters['offset']??0));
        $from=" FROM {$this->prefix}animals a JOIN {$this->prefix}species s ON s.id=a.species_id WHERE $where";
        $total=(int)$this->db->get_var('SELECT COUNT(*)'.$from);
        if($this->db->last_error)throw new \RuntimeException('Manage list query failed');
        $orderBy=$publicTab!=='' && $publicTab!=='all'?'a.name,a.id':'a.updated_at DESC,a.id DESC';
        $items=$this->db->get_results('SELECT a.public_id,a.name,a.species_id,a.protection_status,a.adoption_status,a.application_status,a.publication_status,a.is_hall_of_fame,a.version,a.updated_at,s.code species_code'.$from.$this->db->prepare(' ORDER BY '.$orderBy.' LIMIT %d OFFSET %d',$limit,$offset),ARRAY_A);
        if($items===null || $this->db->last_error)throw new \RuntimeException('Manage list query failed');
        return ['items'=>$items,'total'=>$total,'has_more'=>$offset+count($items)<$total];
    }
}
