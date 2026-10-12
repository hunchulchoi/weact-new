<?php
declare(strict_types=1);
namespace Weact;

/** Exact editor tables; arbitrary legacy table HTML is never normalized into a write. */
final class CmsEditorTable
{
    /** Use entities whose decoding agrees in libxml and the browser's HTML5 parser. */
    private static function entities(string $text): bool
    {
        preg_match_all('/&(?:#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);?/',$text,$matches);
        foreach($matches[0]as$raw){
            if(!str_ends_with($raw,';'))return false;
            $entity=substr($raw,1,-1);
            if($entity[0]!=='#'){
                if(!in_array($entity,['amp','lt','gt','quot','apos','nbsp'],true))return false;continue;
            }
            $code=strtolower(substr($entity,0,2))==='#x'?hexdec(substr($entity,2)):(float)substr($entity,1);
            if($code<0 || $code>0x10ffff || ($code<32 && !in_array($code,[9,10],false))
                || ($code>=127 && $code<=159) || ($code>=0xd800 && $code<=0xdfff)
                || ($code>=0xfdd0 && $code<=0xfdef) || (((int)$code & 0xfffe)===0xfffe))return false;
        }
        return !str_contains(preg_replace('/&(?:#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/','',$text),'&');
    }
    private static function syntax(string $html,bool $wire): bool
    {
        if(strlen($html)>2097152 || !mb_check_encoding($html,'UTF-8')
            || preg_match('/[\x00-\x08\x0b-\x1f\x7f]|\[(?:\/?[a-z][\w-]*)(?:\s|\])/i',$html))return false;
        $badUnicode='\\x{80}-\\x{9f}\\x{fdd0}-\\x{fdef}';
        for($plane=0;$plane<=16;$plane++)$badUnicode.='\\x{'.dechex(($plane<<16)|0xfffe).'}\\x{'.dechex(($plane<<16)|0xffff).'}';
        if(preg_match('/['.$badUnicode.']/u',$html))return false;
        $stack=[];$started=false;
        foreach(preg_split('~(<[^>]*>)~s',$html,-1,PREG_SPLIT_DELIM_CAPTURE)as$token){
            if($token==='')continue;
            $parent=end($stack)?:'';
            if($token[0]!=='<'){
                if(!in_array($parent,['p','strong','em','u','s'],true) || !self::entities($token))return false;
                continue;
            }
            if($token==='<br>' || $token==='<br />'){
                if(!in_array($parent,['p','strong','em','u','s'],true))return false;continue;
            }
            if(preg_match('~^</([a-z]+)>$~D',$token,$m)){
                if(array_pop($stack)!==$m[1])return false;continue;
            }
            if(!preg_match('~^<([a-z]+)([^>]*)>$~D',$token,$m))return false;
            [$tag,$attrs]=[$m[1],$m[2]];
            if($tag==='table'){
                if($started || $parent!=='' || $attrs!==($wire?' data-weact-table="1"':''))return false;$started=true;
            }elseif($tag==='tbody'){
                if($parent!=='table' || $attrs!=='')return false;
            }elseif($tag==='tr'){
                if($parent!=='tbody' || $attrs!=='')return false;
            }elseif($tag==='td' || $tag==='th'){
                if($parent!=='tr' || !preg_match('/^ colspan="([1-9]|1[0-9]|20)" rowspan="([1-9]|1[0-9]|20)"$/D',$attrs))return false;
            }elseif($tag==='p'){
                if(!in_array($parent,['td','th'],true) || $attrs!=='')return false;
            }elseif(in_array($tag,['strong','em','u','s'],true)){
                if(!in_array($parent,['p','strong','em','u','s'],true) || $attrs!=='')return false;
            }else return false;
            $stack[]=$tag;if(count($stack)>37)return false;
        }
        return $started && $stack===[];
    }
    private static function inline(\DOMNode $node,int $depth=0): ?string
    {
        if($depth>32)return null;
        if($node->nodeType===XML_TEXT_NODE){
            $text=$node->textContent;
            if(!mb_check_encoding($text,'UTF-8') || preg_match('/[\x00-\x08\x0b-\x1f\x7f]|\[(?:\/?[a-z][\w-]*)(?:\s|\])/i',$text))return null;
            return CmsEditorBody::escape($text);
        }
        if(!$node instanceof \DOMElement || $node->attributes->length!==0)return null;
        if($node->tagName==='br')return $node->childNodes->length===0?'<br />':null;
        if(!in_array($node->tagName,['strong','em','u','s'],true))return null;
        $html='';foreach($node->childNodes as$child){$part=self::inline($child,$depth+1);if($part===null)return null;$html.=$part;}
        return '<'.$node->tagName.'>'.$html.'</'.$node->tagName.'>';
    }
    private static function canonical(string $html,bool $wire): ?string
    {
        if(!self::syntax($html,$wire))return null;
        $previous=libxml_use_internal_errors(true);
        try{
            libxml_clear_errors();
            $doc=new \DOMDocument();$ok=$doc->loadHTML('<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>'.$html.'</body></html>',LIBXML_NONET|LIBXML_NOERROR|LIBXML_NOWARNING);
            if(libxml_get_errors())return null;
            $body=$doc->getElementsByTagName('body')->item(0);$table=$body?->firstChild;
            if(!$ok || !$body || $body->childNodes->length!==1 || !$table instanceof \DOMElement || $table->tagName!=='table' || $table->childNodes->length!==1)return null;
            $tbody=$table->firstChild;
            if(!$tbody instanceof \DOMElement || $tbody->tagName!=='tbody' || $tbody->attributes->length!==0)return null;
            $rows=$tbody->childNodes;$count=$rows->length;if($count<1 || $count>50)return null;
            $grid=[];$width=0;$physical=0;$result='<table><tbody>';
            foreach($rows as$r=>$row){
                if(!$row instanceof \DOMElement || $row->tagName!=='tr' || $row->attributes->length!==0)return null;
                $column=0;$result.='<tr>';
                foreach($row->childNodes as$cell){
                    if(!$cell instanceof \DOMElement || !in_array($cell->tagName,['td','th'],true) || $cell->attributes->length!==2 || ++$physical>1000)return null;
                    $col=(int)$cell->getAttribute('colspan');$span=(int)$cell->getAttribute('rowspan');
                    if($col<1 || $col>20 || $span<1 || $span>20 || $r+$span>$count)return null;
                    while(isset($grid[$r][$column]))$column++;
                    if($column+$col>20)return null;
                    for($y=$r;$y<$r+$span;$y++)for($x=$column;$x<$column+$col;$x++){
                        if(isset($grid[$y][$x]))return null;$grid[$y][$x]=true;
                    }
                    $width=max($width,$column+$col);$column+=$col;
                    if($cell->childNodes->length<1)return null;
                    $content='';foreach($cell->childNodes as$p){
                        if(!$p instanceof \DOMElement || $p->tagName!=='p' || $p->attributes->length!==0)return null;
                        $content.='<p>';foreach($p->childNodes as$child){$part=self::inline($child);if($part===null)return null;$content.=$part;}$content.='</p>';
                    }
                    $result.='<'.$cell->tagName.' colspan="'.$col.'" rowspan="'.$span.'">'.$content.'</'.$cell->tagName.'>';
                }
                $result.='</tr>';
            }
            if($width<1)return null;
            for($y=0;$y<$count;$y++)for($x=0;$x<$width;$x++)if(!isset($grid[$y][$x]))return null;
            return $result.'</tbody></table>';
        }finally{libxml_clear_errors();libxml_use_internal_errors($previous);}
    }
    private static function native(string $table): array
    {
        $html="\n".'<figure class="wp-block-table">'.$table.'</figure>'."\n";
        return ['blockName'=>'core/table','attrs'=>['weactNextCms'=>1],'innerBlocks'=>[],'innerHTML'=>$html,'innerContent'=>[$html]];
    }
    public static function fromWire(string $wire): ?array
    {
        $table=self::canonical($wire,true);return $table===null?null:self::native($table);
    }
    public static function supportedBlock(array $block): bool
    {
        if(($block['blockName']??null)!=='core/table' || ($block['attrs']??null)!==['weactNextCms'=>1] || !empty($block['innerBlocks']))return false;
        $html=$block['innerHTML']??'';$open="\n".'<figure class="wp-block-table">';$close="</figure>\n";
        if(!str_starts_with($html,$open) || !str_ends_with($html,$close))return false;
        $table=self::canonical(substr($html,strlen($open),-strlen($close)),false);
        return $table!==null && serialize_block($block)===serialize_block(self::native($table));
    }
}
