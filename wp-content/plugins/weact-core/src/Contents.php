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
        return ['public_id'=>$row['public_id'],'kind'=>$row['kind'],
            'title'=>(string)$row['title'],'summary'=>self::text($row['summary']??null),
            'body_text'=>self::text($row['body_html']??null),
            'published_at'=>$row['source_published_at']??$row['created_at']];
    }
    private function publicWhere(): string
    {
        return "c.publication_status='published' AND c.deleted_at IS NULL AND c.kind IN ('story','notice','report') AND COALESCE(c.source_published_at,c.created_at)<=UTC_TIMESTAMP(6)";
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
        $rows=$this->rows("SELECT c.* FROM {$this->prefix}contents c WHERE ".$this->publicWhere().$this->db->prepare(' ORDER BY COALESCE(c.source_published_at,c.created_at) DESC,c.id DESC LIMIT %d',$limit));
        return ['items'=>array_map([self::class,'projection'],$rows)];
    }
    public function publicGet(string $uuid): ?array
    {
        if(!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/Di',$uuid))return null;
        $rows=$this->rows("SELECT c.* FROM {$this->prefix}contents c WHERE ".$this->publicWhere().$this->db->prepare(' AND c.public_id=%s LIMIT 1',$uuid));
        return $rows ? self::projection($rows[0]) : null;
    }
    public function related(array $animal): array
    {
        if(!Policy::isPublic($animal))return [];
        $links=$this->db->prepare("SELECT content_id,MIN(relation) relation FROM {$this->prefix}animal_content WHERE animal_id=%d GROUP BY content_id",$animal['id']);
        $rows=$this->rows("SELECT c.*,ac.relation FROM {$this->prefix}contents c JOIN ($links) ac ON ac.content_id=c.id JOIN {$this->prefix}animals a ON a.id=".(int)$animal['id']." WHERE ".$this->publicWhere().$this->db->prepare(" AND c.kind='story' AND a.public_id=%s AND a.publication_status='published' AND a.protection_status='in_care' AND a.deleted_at IS NULL ORDER BY COALESCE(c.source_published_at,c.created_at) DESC,c.id DESC LIMIT 6",$animal['public_id']));
        return array_map(fn($row)=>self::projection($row)+['relation'=>$row['relation']],$rows);
    }
}
