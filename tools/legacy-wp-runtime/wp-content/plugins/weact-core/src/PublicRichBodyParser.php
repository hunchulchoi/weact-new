<?php
declare(strict_types=1);
namespace Weact;

// Pure editor URL grammar; no WordPress bootstrap or remote metadata lookup.
require_once __DIR__.'/CmsEditorLinkCard.php';

/** Inert, read-only conversion of a bounded known HTML subset into display JSON.
 * Publication and current owner authority remain the caller's responsibility.
 */
final class PublicRichBodyParser
{
    private int $nodes=0,$textBytes=0,$media=0,$links=0;
    private const INLINE=['strong','b','em','i','u','s','code','a','span','br'];
    private const TAGS=['p','h2','h3','ul','ol','li','blockquote','hr','table','tbody','tr','td','th','figure','figcaption','img','div','aside','script','style','strong','b','em','i','u','s','code','a','span','br'];
    private static function fail(): never {throw new \RuntimeException('Public rich body unavailable');}
    private static function text(string $value,int $max=1048576): string {
        if(strlen($value)>$max||!preg_match('//u',$value)||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$value))self::fail();return$value;
    }
    private static function entities(string $value): void {
        $at=0;
        while(($start=strpos($value,'&',$at))!==false){
            if(!preg_match('/\G&(?:(amp|lt|gt|quot|apos|nbsp)|#([0-9]+)|#[xX]([a-fA-F0-9]+));/A',$value,$m,0,$start))self::fail();
            if(($m[1]??'')===''){
                $point=isset($m[3])&&$m[3]!==''?hexdec($m[3]):(float)($m[2]??'');
                if($point<1||$point>0x10ffff||($point<32&&!in_array($point,[9,10,13],false))||($point>=127&&$point<=159)||($point>=0xd800&&$point<=0xdfff)||($point>=0xfdd0&&$point<=0xfdef)||(((int)$point&0xfffe)===0xfffe))self::fail();
            }
            $at=$start+strlen($m[0]);
        }
    }
    /** Validate balanced explicit markup before libxml can repair, move or discard nodes. */
    private static function syntax(string $html): void {
        $at=0;$stack=[];$count=0;$size=strlen($html);
        while($at<$size){
            if(substr($html,$at,4)==='<!--'){$end=strpos($html,'-->',$at+4);if($end===false)self::fail();$at=$end+3;continue;}
            if($html[$at]!=='<'){$end=strpos($html,'<',$at);if($end===false)$end=$size;self::entities(substr($html,$at,$end-$at));$at=$end;continue;}
            if(preg_match('/\G<\/(p|h2|h3|ul|ol|li|blockquote|table|tbody|tr|td|th|figure|figcaption|div|aside|script|style|strong|b|em|i|u|s|code|a|span)>/A',$html,$m,0,$at)){
                if(array_pop($stack)!==$m[1])self::fail();$at+=strlen($m[0]);continue;
            }
            if(!preg_match('/\G<([a-z][a-z0-9]*)(?<attrs>(?:[ \t\r\n]+[a-z][a-z0-9-]*="[^"]*")*)[ \t\r\n]*(?<slash>\/?)>/A',$html,$m,0,$at))self::fail();
            $tag=$m[1];if(!in_array($tag,self::TAGS,true)||++$count>20000)self::fail();
            preg_match_all('/([a-z][a-z0-9-]*)="([^"]*)"/',$m['attrs'],$attributes,PREG_SET_ORDER);$seen=[];
            foreach($attributes as$a){if(isset($seen[$a[1]]))self::fail();$seen[$a[1]]=true;self::entities($a[2]);}
            $parent=end($stack)?:'';
            if(in_array($parent,['p','h2','h3',...self::INLINE],true)&&!in_array($tag,[...self::INLINE,'script','style'],true))self::fail();
            if($tag==='a'&&in_array('a',$stack,true))self::fail();
            if($tag==='li'&&!in_array($parent,['ul','ol'],true))self::fail();
            if(in_array($parent,['ul','ol'],true)&&!in_array($tag,['li','script','style'],true))self::fail();
            if($tag==='tbody'&&$parent!=='table'||$tag==='tr'&&$parent!=='tbody'||in_array($tag,['td','th'],true)&&$parent!=='tr')self::fail();
            if($parent==='table'&&$tag!=='tbody'||$parent==='tbody'&&$tag!=='tr'||$parent==='tr'&&!in_array($tag,['td','th'],true))self::fail();
            $void=in_array($tag,['br','hr','img'],true);if($m['slash']!==''&&!$void)self::fail();
            $at+=strlen($m[0]);
            if(in_array($tag,['script','style'],true)){
                $end=strpos($html,'</'.$tag.'>',$at);if($end===false)self::fail();$at=$end+strlen($tag)+3;continue;
            }
            if(!$void){$stack[]=$tag;if(count($stack)>64)self::fail();}
        }
        if($stack!==[])self::fail();
    }
    private static function attrs(\DOMElement $node,array $required=[],array $optional=[]): array {
        $result=[];foreach($node->attributes as$a){if(!in_array($a->name,[...$required,...$optional],true))self::fail();$result[$a->name]=$a->value;}
        foreach($required as$key)if(!array_key_exists($key,$result))self::fail();return$result;
    }
    private static function integer(string $value,int $max=9007199254740991): int {
        if(!preg_match('/^[1-9][0-9]*$/D',$value)||strlen($value)>strlen((string)$max)||strlen($value)===strlen((string)$max)&&strcmp($value,(string)$max)>0)self::fail();return(int)$value;
    }
    private function count(int $depth): void {if(++$this->nodes>10000||$depth>32)self::fail();}
    private static function ignorable(\DOMNode $node): bool {return$node instanceof \DOMComment||$node instanceof \DOMText&&trim($node->data," \t\r\n")==='';}
    private static function elements(\DOMNode $node): array {
        $result=[];foreach($node->childNodes as$child){if(self::ignorable($child))continue;if(!$child instanceof \DOMElement)self::fail();$result[]=$child;}return$result;
    }
    private static function alignment(\DOMElement $node,bool $heading=false): ?string {
        $attrs=self::attrs($node,[],['class','style']);$align=null;
        if(isset($attrs['style'])){if(!preg_match('/^text-align: (left|center|right|justify);?$/D',$attrs['style'],$m))self::fail();$align=$m[1];}
        if(isset($attrs['class'])){
            $seen=[];foreach(explode(' ',$attrs['class'])as$class){if(isset($seen[$class]))self::fail();$seen[$class]=true;
                if($heading&&$class==='wp-block-heading')continue;
                if(!preg_match('/^has-text-align-(left|center|right|justify)$/D',$class,$m))self::fail();if($align!==null&&$align!==$m[1])self::fail();$align=$m[1];
            }
        }return$align;
    }
    private function inline(\DOMNode $parent,int $depth,array $marks=[],bool $table=false): array {
        $result=[];
        foreach($parent->childNodes as$node){
            if($node instanceof \DOMComment)continue;
            if($node instanceof \DOMText){
                $value=self::text($node->data);if($value==='')continue;$this->textBytes+=strlen($value);if($this->textBytes>1048576)self::fail();
                $last=array_key_last($result);if($last!==null&&$result[$last]['type']==='text'&&($result[$last]['marks']??[])===$marks)$result[$last]['text'].=$value;
                else{$this->count($depth);$text=['type'=>'text','text'=>$value];if($marks)$text['marks']=$marks;$result[]=$text;}continue;
            }
            if(!$node instanceof \DOMElement)self::fail();$tag=$node->tagName;
            if(in_array($tag,['script','style'],true))continue;
            if($tag==='br'){self::attrs($node);if(array_filter($marks,static fn($mark)=>$mark['type']!=='link'))self::fail();$this->count($depth);$result[]=['type'=>'hardBreak'];continue;}
            $next=$marks;
            if($tag==='a'){
                if($table)self::fail();$attrs=self::attrs($node,['href'],['target','rel','class','title']);foreach($attrs as$value)self::text($value,4096);
                if(CmsEditorLinkCard::ordinaryUrl($attrs['href'])){
                    if(in_array(['type'=>'code'],$next,true))self::fail();
                    $next[]=['type'=>'link','attrs'=>['href'=>$attrs['href']]];
                }else $this->links++;
            }
            elseif($tag==='span'){if($table)self::fail();self::attrs($node);}
            else{
                $mapping=['strong'=>'bold','b'=>'bold','em'=>'italic','i'=>'italic','u'=>'underline','s'=>'strike','code'=>'code'];
                if(!isset($mapping[$tag])||$table&&$tag==='code')self::fail();self::attrs($node);$mark=['type'=>$mapping[$tag]];
                if(in_array($mark,$next,true)||$next&&($tag==='code'||in_array(['type'=>'code'],$next,true)))self::fail();$next[]=$mark;
            }
            foreach($this->inline($node,$depth,$next,$table)as$child)$result[]=$child;
        }return$result;
    }
    private function paragraph(\DOMElement $node,int $depth,bool $table=false): array {
        if($node->tagName!=='p')self::fail();$this->count($depth);$align=self::alignment($node);if($table&&$align!==null)self::fail();
        return['type'=>'paragraph','attrs'=>['textAlign'=>$align],'content'=>$this->inline($node,$depth+1,[],$table)];
    }
    private function table(\DOMElement $node,int $depth,bool $native=false): array {
        $attrs=self::attrs($node,$native?[]:['data-weact-table']);if(!$native&&$attrs['data-weact-table']!=='1')self::fail();
        $this->count($depth);$children=self::elements($node);if(count($children)!==1||$children[0]->tagName!=='tbody')self::fail();self::attrs($children[0]);$rows=self::elements($children[0]);if(count($rows)<1||count($rows)>50)self::fail();
        $grid=[];$width=0;$cells=0;$content=[];
        foreach($rows as$y=>$row){if($row->tagName!=='tr')self::fail();self::attrs($row);$this->count($depth+1);$x=0;$items=[];
            foreach(self::elements($row)as$cell){if(!in_array($cell->tagName,['td','th'],true))self::fail();$a=self::attrs($cell,['colspan','rowspan']);$col=self::integer($a['colspan'],20);$span=self::integer($a['rowspan'],20);if(++$cells>1000||$y+$span>count($rows))self::fail();
                while(isset($grid[$y][$x]))$x++;if($x+$col>20)self::fail();for($dy=0;$dy<$span;$dy++)for($dx=0;$dx<$col;$dx++){if(isset($grid[$y+$dy][$x+$dx]))self::fail();$grid[$y+$dy][$x+$dx]=true;}
                $width=max($width,$x+$col);$x+=$col;$this->count($depth+2);$paragraphs=self::elements($cell);if(!$paragraphs)self::fail();$parts=[];foreach($paragraphs as$p)$parts[]=$this->paragraph($p,$depth+3,true);
                $items[]=['type'=>$cell->tagName==='th'?'tableHeader':'tableCell','attrs'=>['colspan'=>$col,'rowspan'=>$span,'colwidth'=>null],'content'=>$parts];
            }$content[]=['type'=>'tableRow','content'=>$items];
        }
        if(!$width)self::fail();for($y=0;$y<count($rows);$y++)for($x=0;$x<$width;$x++)if(!isset($grid[$y][$x]))self::fail();
        return['type'=>'table','attrs'=>['weactNextCms'=>1],'content'=>$content];
    }
    private static function plainChildren(\DOMNode $node,int $max): void {foreach($node->childNodes as$child)if(!$child instanceof \DOMText)self::fail();self::text($node->textContent,$max);}
    /** Known WordPress layout tokens affect omitted photos only; no class or URL is emitted. */
    private static function mediaClass(string $class,string $kind): bool {
        $tokens=explode(' ',$class);if(count($tokens)!==count(array_unique($tokens)))return false;
        $allowed=$kind==='image'?['wp-block-image','size-full','size-large','size-medium','size-thumbnail']:['wp-block-gallery','has-nested-images','columns-default','is-cropped'];
        if($kind==='gallery')foreach(range(1,9)as$i)$allowed[]='columns-'.$i;
        return in_array('wp-block-'.$kind,$tokens,true)&&($kind!=='gallery'||in_array('has-nested-images',$tokens,true))&&array_diff($tokens,$allowed)===[];
    }
    private function image(\DOMElement $node): void {
        $attrs=self::attrs($node,['src'],['alt','title','width','height','class','loading','decoding']);self::text($attrs['src'],4096);
        foreach(['alt','title']as$key)if(isset($attrs[$key]))self::text($attrs[$key],8000);
        foreach(['width','height']as$key)if(isset($attrs[$key]))self::integer($attrs[$key]);
        if(isset($attrs['class'])&&!preg_match('/^wp-image-[1-9][0-9]*$/D',$attrs['class']))self::fail();
        if(isset($attrs['loading'])&&!in_array($attrs['loading'],['lazy','eager'],true)||isset($attrs['decoding'])&&!in_array($attrs['decoding'],['async','sync','auto'],true))self::fail();
        if(++$this->media>10000)self::fail();
    }
    private function photo(\DOMElement $node): void {
        $a=self::attrs($node,[],['class','data-weact-photo','data-attachment','data-uuid','data-version','data-sha']);
        if(isset($a['class'])){if(count($a)!==1||!self::mediaClass($a['class'],'image'))self::fail();}
        else{if(count($a)!==5||($a['data-weact-photo']??null)!=='1')self::fail();self::integer($a['data-attachment']??'');self::integer($a['data-version']??'');if(!preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$a['data-uuid']??'')||!preg_match('/^[a-f0-9]{64}$/D',$a['data-sha']??''))self::fail();}
        $parts=self::elements($node);if(count($parts)<1||count($parts)>2||$parts[0]->tagName!=='img')self::fail();$this->image($parts[0]);
        if(isset($parts[1])){if($parts[1]->tagName!=='figcaption')self::fail();self::attrs($parts[1]);self::plainChildren($parts[1],16000);}
    }
    private static function nativeTable(\DOMElement $figure): bool {
        $before=$figure->previousSibling;while($before instanceof \DOMText&&self::ignorable($before))$before=$before->previousSibling;
        $after=$figure->nextSibling;while($after instanceof \DOMText&&self::ignorable($after))$after=$after->nextSibling;
        return$before instanceof \DOMComment&&$before->data===' wp:table {"weactNextCms":1} '&&$after instanceof \DOMComment&&$after->data===' /wp:table ';
    }
    /** A known imported prefix lost its single outer gallery closing tag and
     * block comment. Interpret only balanced photo children followed by balanced
     * paragraph siblings. This is a display-only boundary; raw owner bytes and
     * publication/version fences are unchanged, and every photo remains omitted.
     */
    private static function legacyGallery(string $html): string {
        $open='<!-- wp:gallery {"linkTo":"none"} --><figure class="wp-block-gallery has-nested-images columns-default is-cropped">';
        if(!str_starts_with($html,$open)||substr_count($html,'wp-block-gallery')!==1||str_contains($html,'<!-- /wp:gallery -->'))return$html;
        try{self::syntax($html);return$html;}catch(\RuntimeException $error){}
        $boundary=strpos($html,'<p>',strlen($open));if($boundary===false)return$html;
        $media=substr($html,strlen($open),$boundary-strlen($open));
        // The same strict parser independently verifies each child photo before
        // any boundary is inferred. No nested gallery or stand-alone image.
        $photos=self::parse($media);
        if($photos['document']['content']!==[]||$photos['omittedLinks']!==0||$photos['omittedMedia']<1||$photos['omittedMedia']>20
            ||preg_match_all('/<figure\b/',$media)!==$photos['omittedMedia'])self::fail();
        $candidate=substr($html,0,$boundary).'</figure><!-- /wp:gallery -->'.substr($html,$boundary);
        self::syntax($candidate);return$candidate;
    }
    private function card(\DOMElement $node): void {
        $attrs=self::attrs($node,['data-weact-link-card'],['data-fetched-at']);$version=$attrs['data-weact-link-card'];if(!in_array($version,['1','2','3'],true)||$version==='1'&&isset($attrs['data-fetched-at'])||$version!=='1'&&!isset($attrs['data-fetched-at']))self::fail();
        if(isset($attrs['data-fetched-at']))self::text($attrs['data-fetched-at'],64);$parts=self::elements($node);
        if($version==='3'){if(count($parts)!==2||$parts[0]->tagName!=='figure')self::fail();$this->photo(array_shift($parts));}
        if(count($parts)!==1||$parts[0]->tagName!=='a')self::fail();$anchor=$parts[0];$a=self::attrs($anchor,['href']);self::text($a['href'],4096);$parts=self::elements($anchor);if(count($parts)<2||count($parts)>3||$parts[0]->tagName!=='strong'||$parts[1]->tagName!=='span'||$version==='1'&&count($parts)!==2)self::fail();
        foreach($parts as$i=>$part){if($i===2&&$part->tagName!=='p')self::fail();self::attrs($part);self::plainChildren($part,$i===2?65536:1200);}$this->links++;
    }
    private function blocks(\DOMNode $parent,int $depth,bool $top=false): array {
        $result=[];
        foreach($parent->childNodes as$node){
            if(self::ignorable($node))continue;
            if(!$node instanceof \DOMElement)self::fail();$tag=$node->tagName;
            if(in_array($tag,['script','style'],true))continue;
            if($tag==='p'){$result[]=$this->paragraph($node,$depth);continue;}
            if($tag==='h2'||$tag==='h3'){$this->count($depth);$result[]=['type'=>'heading','attrs'=>['level'=>(int)substr($tag,1),'textAlign'=>self::alignment($node,true)],'content'=>$this->inline($node,$depth+1)];continue;}
            if($tag==='hr'){self::attrs($node);$this->count($depth);$result[]=['type'=>'horizontalRule'];continue;}
            if($tag==='blockquote'){self::attrs($node,[],['class']);if($node->hasAttribute('class')&&$node->getAttribute('class')!=='wp-block-quote')self::fail();$this->count($depth);$parts=$this->blocks($node,$depth+1);if(!$parts)self::fail();$result[]=['type'=>'blockquote','content'=>$parts];continue;}
            if($tag==='ul'||$tag==='ol'){
                $attrs=self::attrs($node,[],['class',...($tag==='ol'?['start','type']:[])]);if(isset($attrs['class'])&&$attrs['class']!=='wp-block-list')self::fail();$this->count($depth);$parts=[];
                foreach(self::elements($node)as$item){if($item->tagName!=='li')self::fail();self::attrs($item);$this->count($depth+1);$first=null;foreach($item->childNodes as$child)if(!self::ignorable($child)){$first=$child;break;}
                    if($first instanceof \DOMElement&&$first->tagName==='p')$contents=$this->blocks($item,$depth+2);
                    else{$this->count($depth+2);$contents=[['type'=>'paragraph','attrs'=>['textAlign'=>null],'content'=>$this->inline($item,$depth+3)]];}
                    if(!$contents||$contents[0]['type']!=='paragraph')self::fail();$parts[]=['type'=>'listItem','content'=>$contents];
                }if(!$parts)self::fail();$list=['type'=>$tag==='ul'?'bulletList':'orderedList'];if($tag==='ol'){$type=$attrs['type']??null;if($type!==null&&!in_array($type,['1','a','A','i','I'],true))self::fail();$list['attrs']=['start'=>isset($attrs['start'])?self::integer($attrs['start']):1,'type'=>$type];}$list['content']=$parts;$result[]=$list;continue;
            }
            if(!$top)self::fail();
            if($tag==='table'){$result[]=$this->table($node,$depth);continue;}
            if($tag==='img'){$this->image($node);continue;}
            if($tag==='aside'){$this->card($node);continue;}
            if($tag==='figure'||$tag==='div'){
                $attrs=self::attrs($node,[],['class','data-weact-gallery','data-weact-photo','data-attachment','data-uuid','data-version','data-sha']);$class=$attrs['class']??null;
                if($tag==='figure'&&$class==='wp-block-table'){
                    if($attrs!==['class'=>'wp-block-table']||!self::nativeTable($node))self::fail();$parts=self::elements($node);if(count($parts)!==1||$parts[0]->tagName!=='table')self::fail();$result[]=$this->table($parts[0],$depth,true);continue;
                }
                if($tag==='div'&&$attrs===['data-weact-gallery'=>'1']||$tag==='figure'&&count($attrs)===1&&isset($attrs['class'])&&self::mediaClass($attrs['class'],'gallery')){
                    // Native WordPress galleries may contain one photo; every photo stays omitted.
                    $parts=self::elements($node);if(count($parts)<($tag==='div'?2:1)||count($parts)>20)self::fail();foreach($parts as$part){if($part->tagName!=='figure')self::fail();$this->photo($part);}continue;
                }
                if($tag==='figure'){$this->photo($node);continue;}
            }
            self::fail();
        }return$result;
    }
    public static function parse(string $html): array {
        self::text($html);if(preg_match('/<!DOCTYPE|<!ENTITY|<\?/i',$html))self::fail();$html=self::legacyGallery($html);self::syntax($html);
        $previous=libxml_use_internal_errors(true);
        try{
            libxml_clear_errors();$dom=new \DOMDocument();
            // No DTDLOAD, NOENT, XInclude, block renderer, shortcodes, URL fetch or storage access.
            $ok=$dom->loadHTML('<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>'.$html.'</body></html>',LIBXML_NONET|LIBXML_NOERROR|LIBXML_NOWARNING);
            $body=$dom->getElementsByTagName('body')->item(0);if(!$ok||!$body)self::fail();$parser=new self();
            $document=['type'=>'doc','content'=>$parser->blocks($body,1,true)];$json=json_encode($document,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);if(strlen($json)>2097152||$parser->links>10000)self::fail();
            return['document'=>$document,'omittedMedia'=>$parser->media,'omittedLinks'=>$parser->links];
        }catch(\Throwable $error){self::fail();}finally{libxml_clear_errors();libxml_use_internal_errors($previous);}
    }
}
