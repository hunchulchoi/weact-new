<?php
declare(strict_types=1);
$source=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchRanker.php';
if(!is_file($source))throw new RuntimeException('Independent search ranker missing');require_once $source;
use Weact\NativeSearchRanker as Ranker;
use Weact\NativeSearchIndexSnapshot as Snapshot;
use Weact\NativeSearchIndexRecord as Record;
$checks=0;
function check(bool$value):void{++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Search ranking contract failed');}
function refusal(callable$call):void{++$GLOBALS['checks'];try{$call();}catch(Throwable$e){check($e instanceof RuntimeException&&$e->getMessage()==='Search ranking unavailable'&&$e->getPrevious()===null);return;}throw new RuntimeException('Missing ranking refusal');}
function digest(array$value):string{return hash('sha256',json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));}
function rankedRecord(int$id,string$title,string$summary='',string$body=''):array{
 $uuid='abcdef12-1234-4234-8234-'.str_pad((string)$id,12,'0',STR_PAD_LEFT);
 $d=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>1,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'현재 제목 '.$id,'summary'=>'현재 요약','bodyText'=>'현재 본문','url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T00:00:00Z','sourceIdentity'=>null,'snapshotDigest'=>str_repeat('a',64)];$d['digest']=digest($d);
 $p=['document'=>$d,'sourceDigest'=>$d['digest'],'snapshotDigest'=>$d['snapshotDigest'],'titleTokens'=>$title,'summaryTokens'=>$summary,'bodyTokens'=>$body];$p['planDigest']=digest($p);return Record::fromPlan($p);
}
function prepared(array$terms,string$mode='results'):array{return['query'=>implode(' ',$terms),'terms'=>$terms,'mode'=>$mode,'page'=>1,'limit'=>$mode==='suggest'?6:24,'offset'=>0];}
function ranked(array$records,array$terms,string$mode='results'):array{return(new Ranker())->rank((new Snapshot())->replace($records),prepared($terms,$mode));}
function identities(array$candidates):array{return array_column($candidates,'id');}
// Actual unchanged vendor source, locally pinned for offline fresh checkouts.
$vendor=__DIR__.'/../fixtures/relevanssi-4.28.4-search.php';check(hash_file('sha256',$vendor)==='df1d57da53ad944fa0a3856a56c0a2fa70906a16b94a87bce948984aaeef82ed');require $vendor;
// Ports model prepared token input and SELECT rows only; vendor search, DF,
// fuzzy loop, AND filtering, TF/IDF/weight and sort functions are real code.
$mode='results';$docCount=1;$deniedIds=[];
function get_option($key,$default=false){return match($key){'relevanssi_title_boost'=>6,'relevanssi_content_boost'=>1,'relevanssi_post_type_weights'=>[],'relevanssi_fuzzy'=>$GLOBALS['mode']==='suggest'?'always':'sometimes','relevanssi_min_word_length'=>2,'relevanssi_doc_count'=>$GLOBALS['docCount'],'relevanssi_disable_or_fallback'=>'on','relevanssi_throttle'=>'on','relevanssi_throttle_limit'=>1000,'relevanssi_default_orderby'=>'relevance',default=>$default};}
function apply_filters($name,$value,...$args){if($name==='relevanssi_fuzzy_query'&&$GLOBALS['mode']==='suggest')return "relevanssi.term LIKE '#term#%' ";if($name==='relevanssi_query_filter')return relevanssi_limit_filter($value);if($name==='relevanssi_post_ok')return !in_array($args[0],$GLOBALS['deniedIds'],true);return$value;}
function relevanssi_process_query_args($args){return['query_restrictions'=>'','query_join'=>'','query_query'=>$args['q'],'query_no_synonyms'=>$args['q'],'phrase_queries'=>[]];}
function relevanssi_tokenize($q,...$args){$out=[];foreach(explode(' ',$q)as$t)$out[is_numeric($t)?' '.$t:$t]=1;return$out;}
function relevanssi_add_phrase_restrictions($restriction,...$args){return$restriction;}
function relevanssi_is_debug(){return false;}
function relevanssi_populate_array($matches){}
function relevanssi_get_post_type($doc){return'weact_story';}
function relevanssi_increase_value(&$value,$add){$value=($value??0)+$add;}
function relevanssi_strlen($value){return mb_strlen($value,'UTF-8');}
function esc_sql($value){return addslashes($value);}
function is_wp_error($value){return false;}
function has_filter($name){return false;}
$relevanssi_variables=['relevanssi_table'=>'model_index','post_type_weight_defaults'=>['post_tag'=>1,'category'=>1]];
final class RankModelDb {
 public array$rows=[];public int$queries=0;
 public function esc_like($value){return addcslashes($value,'_%\\');}
 private function matches(string$sql):array{
  ++$this->queries;$prefix=str_contains($sql,'LIKE');$suffix=str_contains($sql,'term_reverse');
  $pattern=$prefix?"/relevanssi\\.term LIKE '((?:\\\\.|[^'])*)%'/":"/relevanssi\\.term = '((?:\\\\.|[^'])*)'/";
  if(!preg_match($pattern,$sql,$parts))throw new RuntimeException('Unexpected vendor model query');$term=stripslashes($parts[1]);$ids=null;if(preg_match('/relevanssi.doc IN \\(([0-9,]+)\\)/',$sql,$m))$ids=explode(',',$m[1]);
  $out=[];foreach($this->rows as$row)if(($ids===null||in_array((string)$row->doc,$ids,true))&&($prefix?(str_starts_with($row->term,$term)||$suffix&&str_ends_with($row->term,$term)):$row->term===$term))$out[]=clone$row;return$out;
 }
 public function get_var($sql){return count(array_unique(array_map(fn($r)=>$r->doc,$this->matches($sql))));}
 public function get_results($sql){$out=$this->matches($sql);if(str_contains($sql,'ORDER BY tf DESC')){usort($out,fn($a,$b)=>(6*$b->title+$b->content+$b->excerpt)<=>(6*$a->title+$a->content+$a->excerpt));$out=array_slice($out,0,1000);}return$out;}
}
function oracle(array$records,array$terms,string$queryMode='results',array$denied=[]):array{
 global$wpdb,$mode,$docCount,$deniedIds;$mode=$queryMode;$deniedIds=$denied;$wpdb=new RankModelDb();$map=[];$count=0;
 foreach($records as$i=>$record){$doc=$i+1;$map[$doc]=$record['id'];$tokens=[];foreach(['titleTerms'=>'title','summaryTerms'=>'excerpt','bodyTerms'=>'content']as$field=>$column)foreach($record[$field]as$entry){$tokens[$entry['token']][$column]=$entry['count'];}
  if($tokens)++$count;foreach($tokens as$t=>$fields){$row=(object)array_fill_keys(['title','content','excerpt','comment','link','author','tag','category','taxonomy','customfield','mysqlcolumn'],0);foreach($fields as$k=>$v)$row->$k=$v;$row->doc=$doc;$row->term=(string)$t;$row->type='post';$row->item=0;$row->taxonomy_detail='';$wpdb->rows[]=$row;}}
 $docCount=$count;$result=relevanssi_search(['q'=>implode(' ',$terms),'operator'=>'AND','meta_query'=>[],'orderby'=>'relevance','order'=>'desc','fields'=>'ids']);return['ids'=>array_map(fn($id)=>$map[$id],$result['hits']),'weights'=>$result['doc_weights'],'queries'=>$wpdb->queries];
}
function parity(array$records,array$terms,string$mode='results'):void{$expected=oracle($records,$terms,$mode);check(identities(ranked($records,$terms,$mode))===$expected['ids']);}
$a=rankedRecord(1,'common common','rare');$b=rankedRecord(2,'common','rare rare rare rare rare');$c=rankedRecord(3,'common','','rare');
$base=[$a,$b,$c];parity($base,['rare','common']);check(identities(ranked($base,['rare','common']))[0]===$a['id']);
// Corpus DF changes ranking relative to raw TF. Rare terms amplify the body.
for($i=4;$i<=30;$i++)$base[]=rankedRecord($i,'common');parity($base,['rare','common']);check(identities(ranked($base,['rare','common']))[0]===$b['id']);
parity([rankedRecord(1,'rescue'),rankedRecord(2,'','rescue rescue'),rankedRecord(3,'','','rescue rescue rescue')],['rescue']);
parity([rankedRecord(1,'rescue rescue'),rankedRecord(2,'rescuer','animal'),rankedRecord(3,'animal','','rescue')],['rescue','animal']);
parity([rankedRecord(1,'rescue','rescueplan'),rankedRecord(2,'rescuer rescuer'),rankedRecord(3,'prescue')],['rescue'],'suggest');
// Fuzzy only if zero exact SQL rows across ALL terms, before authorization/AND.
$fuzzy=[rankedRecord(1,'rescuer rescuer','animals'),rankedRecord(2,'prescue','','animals')];parity($fuzzy,['rescue','animal']);check(count(ranked($fuzzy,['rescue','animal']))===2);
$partial=[rankedRecord(1,'rescue'),rankedRecord(2,'rescuer','animals')];parity($partial,['rescue','animal']);check(ranked($partial,['rescue','animal'])===[]);
parity($fuzzy,['rescue'],'suggest');check(count(ranked($fuzzy,['rescue'],'suggest'))===1);
// Exact missing terms use fuzzy DF in the first pass, even without fuzzy retry.
parity([rankedRecord(1,'common'),rankedRecord(2,'rescuer')],['common','rescue']);
// Multiple matching token rows for a document accumulate weight, DF counts DOCS.
parity([rankedRecord(1,'rescuer rescueplan'),rankedRecord(2,'rescuer rescuer rescuer')],['rescue'],'suggest');
// Literal SQL wildcard characters remain literal token characters.
parity([rankedRecord(1,'ab_c ab_c'),rankedRecord(2,'abxc')],['ab_'],'suggest');
check(array_keys(ranked([$a],['rare'])[0])===['id','digest']);check(ranked([],['rare'])===[]);
$bad=(new Snapshot())->replace([$a]);$bad['generation']=str_repeat('f',64);refusal(fn()=>(new Ranker())->rank($bad,prepared(['rare'])));
foreach(['terms'=>['x'],'mode'=>'unknown','offset'=>1,'limit'=>6,'page'=>'1','extra'=>1]as$k=>$v){$q=prepared(['rare']);$q[$k]=$v;refusal(fn()=>(new Ranker())->rank((new Snapshot())->replace([$a]),$q));}
$many=[];for($i=1;$i<=1000;$i++)$many[]=rankedRecord($i,'stable');check(count(ranked($many,['stable']))===1000);
$overflow=rankedRecord(1,'ab1 ab2 ab3 '.implode(' ',array_map(fn($n)=>'ab'.$n,range(4,1001))));refusal(fn()=>ranked([$overflow],['ab'],'suggest'));
// Real current projector removes ranked candidates before a future reader pages.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchCandidateProjector.php';
$ranked=ranked($base,['rare','common']);$docs=[];foreach($base as$r)$docs[$r['document']['publicId']]=$r['document'];unset($docs[$b['document']['publicId']]);
$p=new Weact\NativeSearchCandidateProjector(static function($ids)use($docs){$out=[];foreach($ids as$id)if(isset($docs[$id]))$out[]=$docs[$id];return$out;},fn()=>[]);$current=$p->project($ranked,new DateTimeImmutable('2026-10-11T02:00:00Z'));check(count($current)===2&&$current[0]['id']!==$b['id']);
// CP223 integrates the ranker into the actual current-projected reader.
// Both must now select the rare-term document on the same IDF corpus.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchIndexReader.php';
$docs=[];foreach($base as$r)$docs[$r['document']['publicId']]=$r['document'];
$p=new Weact\NativeSearchCandidateProjector(static function($ids)use($docs){$out=[];foreach($ids as$id)if(isset($docs[$id]))$out[]=$docs[$id];return$out;},fn()=>[]);
$integrated=(new Weact\NativeSearchIndexReader($p))->search((new Snapshot())->replace($base),prepared(['rare','common']),new DateTimeImmutable('2026-10-11T02:00:00Z'));
check($integrated['items'][0]['title']===$b['document']['title']&&ranked($base,['rare','common'])[0]['id']===$b['id']);
// Authorization does not spuriously trigger fuzzy: the vendor's no_matches
// decision precedes post_ok; a withdrawn exact candidate remains exact-only.
$revoked=[rankedRecord(1,'rescue'),rankedRecord(2,'rescuer')];check(oracle($revoked,['rescue'],'results',[1])['ids']===[]);
$candidates=ranked($revoked,['rescue']);check(count($candidates)===1&&$candidates[0]['id']===$revoked[0]['id']);
$projector=new Weact\NativeSearchCandidateProjector(fn()=>[],fn()=>[]);check($projector->project($candidates)===[]);
// DF counts documents, not matching rows; duplicate field terms become one row.
parity([rankedRecord(1,'rare','rare','rare'),rankedRecord(2,'','','rare rare rare rare')],['rare']);
parity([rankedRecord(1,'구조 구조','동물'),rankedRecord(2,'구조','','동물 동물 동물')],['구조','동물']);
// Sorting is stable and deterministic in the independent module, but native
// SQL rows have no documented equal-TF native-ID order; ties are not claimed.
$tied=[rankedRecord(2,'same'),rankedRecord(1,'same')];check(identities(ranked($tied,['same']))===[$tied[1]['id'],$tied[0]['id']]);check(oracle($tied,['same'])['ids']!==identities(ranked($tied,['same'])));
// Randomized deterministic corpus: same candidate set and vendor weight order,
// ignoring only exact equal-score tie differences documented above.
mt_srand(221);for($trial=0;$trial<24;$trial++){
 $records=[];for($i=1;$i<=18;$i++){$fields=[];for($field=0;$field<3;$field++){$words=[];foreach(['rare','common','rarely','uncommon','구조','구조대']as$token)for($n=mt_rand(0,4);$n>0;$n--)$words[]=$token;$fields[]=implode(' ',$words);} $records[]=rankedRecord($i,$fields[0],$fields[1],$fields[2]);}
 $terms=$trial%3===0?['rare','common']:($trial%3===1?['구조']:['absent']);$qm=$trial%2?'suggest':'results';$vendor=oracle($records,$terms,$qm);$got=identities(ranked($records,$terms,$qm));$wanted=$vendor['ids'];$sortedGot=$got;$sortedWanted=$wanted;sort($sortedGot);sort($sortedWanted);check($sortedGot===$sortedWanted);
 $weights=[];foreach($records as$i=>$r)$weights[$r['id']]=$vendor['weights'][$i+1]??0;for($i=1;$i<count($got);$i++)check($weights[$got[$i-1]]>=$weights[$got[$i]]);
}
// Raw token rows may exist with no output. Empty index records are not counted
// as indexed documents in IDF (vendor COUNT(DISTINCT(doc)) counts term rows).
parity([rankedRecord(1,''),rankedRecord(2,'rare')],['rare']);
// Fully malformed snapshot and query reject before any partial candidates.
$valid=(new Snapshot())->replace([$a]);foreach(['recordCount'=>0,'totalBytes'=>0,'private'=>'hidden','records'=>[$a,$a]]as$k=>$v){$bad=$valid;$bad[$k]=$v;refusal(fn()=>(new Ranker())->rank($bad,prepared(['rare'])));}
$bad=$valid;$bad['records'][0]['document']['title']='tampered';refusal(fn()=>(new Ranker())->rank($bad,prepared(['rare'])));
foreach([['rare','rare'],[str_repeat('x',321)],['two words'],["bad\0"],array_fill(0,33,'rare')]as$terms){$q=prepared(['rare']);$q['terms']=$terms;refusal(fn()=>(new Ranker())->rank($valid,$q));}
$q=prepared(['rare']);$q['terms']=[];check((new Ranker())->rank($valid,$q)===[]);
refusal(fn()=>(new Ranker())->rank($bad,$q));
check(ini_get('memory_limit')==='128M');
check(!defined('ABSPATH')&&!function_exists('wp_remote_post'));
echo "Native search ranker assertions passed: $checks\n";
