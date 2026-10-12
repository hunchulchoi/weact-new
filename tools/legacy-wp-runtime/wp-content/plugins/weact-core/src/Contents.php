<?php
declare(strict_types=1);
namespace Weact;

final class Contents
{
    private $db;
    private string $prefix;
    public function __construct($db)
    {
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$db->prefix))throw new \DomainException('Unsafe table prefix');
        $this->db=$db;$this->prefix=$db->prefix.'weact_';
    }
    private static function text($value): string
    {
        $html=(string)($value??'');
        // Preserve paragraph boundaries; every result is rendered as escaped text.
        $html=preg_replace('#<(script|style)\b[^>]*>.*?</\1\s*>#si','',$html)??'';
        $html=preg_replace('#<br\s*/?>|</(?:p|div|li|h[1-6])\s*>#i',"\n",$html)??'';
        $text=html_entity_decode(strip_tags($html),ENT_QUOTES|ENT_HTML5,'UTF-8');
        return trim(preg_replace('/\n{3,}/',"\n\n",$text)??'');
    }
    public static function projection(array $row): array
    {
        $result=['public_id'=>$row['public_id'],'kind'=>$row['kind'],
            'title'=>(string)$row['title'],'summary'=>self::text($row['summary']??null),
            'body_text'=>self::text($row['body_html']??null),
            'published_at'=>$row['source_published_at']??$row['created_at']];
        $reference=self::sourceReference($row['collection_source_url']??null,$row['collection_observed_at']??null);
        if($reference){$result['source_reference']=$reference;$result['published_at']=$row['source_published_at']??null;}
        return $result;
    }
    public static function sourceReference($url,$observed): ?array
    {
        if(!is_string($url) || !filter_var($url,FILTER_VALIDATE_URL))return null;
        $p=parse_url($url);
        if(($p['scheme']??'')!=='https' || ($p['host']??'')!=='weactkorea.org' || isset($p['user']) || isset($p['pass']) || isset($p['port']) || isset($p['fragment']))return null;
        return ['url'=>$url,'observed_at'=>is_string($observed)?$observed:null];
    }
    private function sourceColumns(): string
    {
        $source=$this->prefix.'source_records';
        $posts=$this->db->prefix.'posts';$meta=$this->db->prefix.'postmeta';$columns='';
        // Imported native documents own their editable provenance, including a cleared link.
        foreach(['source_url'=>'_weact_source_url','observed_at'=>'_weact_source_observed_at'] as$field=>$key){
            $native="(SELECT source_meta.meta_value FROM $posts source_post JOIN $meta identity ON identity.post_id=source_post.ID AND identity.meta_key='_weact_public_id' AND identity.meta_value=c.public_id JOIN $meta source_meta ON source_meta.post_id=source_post.ID AND source_meta.meta_key='$key' WHERE source_post.post_type='weact_story' AND source_post.post_status='publish' AND source_post.post_password='' ORDER BY source_post.ID LIMIT 1)";
            $legacy="(SELECT sr.$field FROM $source sr WHERE sr.content_id=c.id AND sr.source_system='weact_public' AND sr.mapping_status='mapped' ORDER BY sr.id LIMIT 1)";
            $columns.=", CASE WHEN c.author_ref LIKE 'wp:%' THEN $native ELSE $legacy END collection_$field";
        }
        return $columns;
    }
    private function publicWhere(): string
    {
        $posts=$this->db->prefix.'posts';$meta=$this->db->prefix.'postmeta';
        $authority="(c.author_ref IS NULL OR c.author_ref NOT LIKE 'wp:%' OR EXISTS (SELECT 1 FROM $posts native JOIN $meta identity ON identity.post_id=native.ID AND identity.meta_key='_weact_public_id' AND identity.meta_value=c.public_id WHERE native.post_type='weact_story' AND native.post_status='publish' AND native.post_password='' AND native.post_date_gmt>'0000-00-00 00:00:00' AND native.post_date_gmt<=UTC_TIMESTAMP()))";
        return $authority." AND c.publication_status='published' AND c.deleted_at IS NULL AND c.kind IN ('story','notice','report') AND COALESCE(c.source_published_at,c.created_at)<=UTC_TIMESTAMP(6)";
    }
    private function rows(string $query): array
    {
        $rows=$this->db->get_results($query,ARRAY_A);
        if($rows===null || $this->db->last_error)throw new \RuntimeException('Content query failed');
        return $rows;
    }
    public function publicList($limit=3): array
    {
        if(!is_int($limit) || $limit<1 || $limit>6)throw new \DomainException('Content limit must be 1 to 6');
        $rows=$this->rows("SELECT c.*".$this->sourceColumns()." FROM {$this->prefix}contents c WHERE ".$this->publicWhere().$this->db->prepare(' ORDER BY COALESCE(c.source_published_at,c.created_at) DESC,c.id DESC LIMIT %d',$limit));
        return ['items'=>array_map([self::class,'projection'],$rows)];
    }
    public function publicGet(string $uuid): ?array
    {
        if(!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/Di',$uuid))return null;
        $rows=$this->rows("SELECT c.*".$this->sourceColumns()." FROM {$this->prefix}contents c WHERE ".$this->publicWhere().$this->db->prepare(' AND c.public_id=%s LIMIT 1',$uuid));
        return $rows ? self::projection($rows[0]) : null;
    }
    public function related(array $animal): array
    {
        if(!Policy::isPublic($animal))return [];
        $links=$this->db->prepare("SELECT content_id,MIN(relation) relation FROM {$this->prefix}animal_content WHERE animal_id=%d GROUP BY content_id",$animal['id']);
        $rows=$this->rows("SELECT c.*,ac.relation".$this->sourceColumns()." FROM {$this->prefix}contents c JOIN ($links) ac ON ac.content_id=c.id JOIN {$this->prefix}animals a ON a.id=".(int)$animal['id']." WHERE ".$this->publicWhere().$this->db->prepare(" AND c.kind='story' AND a.public_id=%s AND a.publication_status='published' AND a.protection_status='in_care' AND a.deleted_at IS NULL ORDER BY COALESCE(c.source_published_at,c.created_at) DESC,c.id DESC LIMIT 6",$animal['public_id']));
        return array_map(fn($row)=>self::projection($row)+['relation'=>$row['relation']],$rows);
    }
}
