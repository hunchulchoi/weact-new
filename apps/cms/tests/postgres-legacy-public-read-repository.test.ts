import {describe,expect,it,vi} from 'vitest';
import {PostgresLegacyPublicReadRepository,type LegacyPublicSqlPool} from '@/infrastructure/postgres-legacy-public-read-repository';

const id='223e4567-e89b-42d3-a456-426614174000';
const pool=(rows:Record<string,unknown>[])=>({query:vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows,rowCount:rows.length}))}) as unknown as LegacyPublicSqlPool & {query:ReturnType<typeof vi.fn>};

describe('PostgresLegacyPublicReadRepository',()=>{
 it('lists only imported published records from PostgreSQL with the requested public tab, filters and stable paging',async()=>{
  const animal={public_id:id,slug:'weact-dog',name:'나무',species_code:'dog',sex:'female',neuter_status:'neutered',breed_label:null,size_label:null,birth_date:null,birth_precision:'unknown',age_months:24,weight_kg:17.9,adoption_status:'available',application_status:'open',is_hall_of_fame:false,health_text:null,personality_text:null,care_notes:null,rescue_background:null,rescue_date:null,rescue_location:null,rescue_project:null,adoption_changed_at:'2026-10-10 01:02:03.000000',can_apply:false,can_foster:false,videos:[],gallery:[]};
  const db=pool([{total:1,items:[animal]}]);
  const result=await new PostgresLegacyPublicReadRepository(db).animals({tab:'available',page:1,q:'나무%',species:'dog',sex:'female',minAge:12,maxAge:null,minWeight:1,maxWeight:null});
  expect(result.items).toEqual([{publicId:id,name:'나무',species:'dog',sex:'female',neuterStatus:'neutered',breedLabel:null,sizeLabel:null,birthDate:null,birthPrecision:'unknown',ageMonths:24,weightKg:17.9,adoptionStatus:'available',applicationStatus:'open',isHallOfFame:false,url:'/?animal='+id}]);
  const [sql,values]=db.query.mock.calls[0]!;
  expect(sql).toContain("publication_status = 'published'");expect(sql).toContain("application_status = 'open'");expect(sql).toContain('name ILIKE $1 ESCAPE');expect(sql).toContain('ORDER BY name,source_animal_id LIMIT $7 OFFSET $6');
  expect(values).toEqual(['%나무\\%%','dog','female',12,1,0,24]);expect(sql).not.toMatch(/wp-json|wordpress/i);
 });
 it('returns an empty public page when the canonical published import has no rows, without querying another source',async()=>{
  const db=pool([{total:0,items:[]}]);
  expect(await new PostgresLegacyPublicReadRepository(db).animals({tab:'adopted',page:2,q:'',species:null,sex:null,minAge:null,maxAge:null,minWeight:null,maxWeight:null})).toMatchObject({tab:'adopted',page:2,total:0,hasMore:false,items:[]});
  expect(db.query.mock.calls[0]?.[0]).toContain("publication_status = 'published'");expect(db.query.mock.calls[0]?.[0]).toContain("adoption_status = 'adopted'");expect(db.query.mock.calls[0]?.[1]).toEqual([24,24]);
 });
 it('fails closed on malformed imported identity or database errors',async()=>{
  const db=pool([{total:1,items:[{public_id:'not-a-uuid'}]}]);
  await expect(new PostgresLegacyPublicReadRepository(db).animals({tab:'available',page:1,q:'',species:null,sex:null,minAge:null,maxAge:null,minWeight:null,maxWeight:null})).rejects.toMatchObject({status:503});
  const broken={query:vi.fn(async()=>{throw new Error('private');})} as unknown as LegacyPublicSqlPool;
  await expect(new PostgresLegacyPublicReadRepository(broken).animals({tab:'available',page:1,q:'',species:null,sex:null,minAge:null,maxAge:null,minWeight:null,maxWeight:null})).rejects.toMatchObject({status:503});
 });
 it('reads fixed rich pages by canonical slug and published time only',async()=>{
  const db=pool([{page_slug:'about',content_id:id,version:'sha256:'+'a'.repeat(64),title:'소개',summary:'요약',document:{type:'doc',content:[]},omitted_media:0,omitted_links:0,published_at:null,modified_at:new Date('2026-10-10T01:02:03Z'),publication_status:'published'}]);
  const result=await new PostgresLegacyPublicReadRepository(db).page('about');
  expect(result).toMatchObject({page:'about',title:'소개',publication:'published'});
  expect(db.query.mock.calls[0]?.[0]).toContain("publication_status = 'published'");
  expect(db.query.mock.calls[0]?.[0]).toContain('published_at IS NULL OR published_at <= statement_timestamp()');
  expect(db.query.mock.calls[0]?.[1]).toEqual(['about']);
 });

 it('returns null for unimported pages and rejects database failures without a WordPress fallback',async()=>{
  const db=pool([]);expect(await new PostgresLegacyPublicReadRepository(db).page('about')).toBeNull();
  const broken={query:vi.fn(async(_sql:string,_values?:readonly unknown[])=>{throw new Error('db unavailable');})} as unknown as LegacyPublicSqlPool & {query:ReturnType<typeof vi.fn>};
  await expect(new PostgresLegacyPublicReadRepository(broken).page('about')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  expect(broken.query.mock.calls[0]?.[0]).not.toContain('wp-json');
 });

 it('reads only published animal detail and never returns application endpoints in the public projection',async()=>{
  const detail={public_id:id,slug:'weact-dog',name:'나무',species_code:'dog',sex:'female',neuter_status:'neutered',breed_label:null,size_label:null,birth_date:null,birth_precision:'unknown',age_months:null,weight_kg:null,adoption_status:'available',application_status:'open',adoption_changed_at:'2026-10-10 01:02:03.000000',is_hall_of_fame:false,can_apply:true,can_foster:false,adoption_application_url:'https://weactkorea.org/apply',health_text:null,personality_text:null,care_notes:null,rescue_background:null,rescue_date:null,rescue_location:null,rescue_project:null,related_contents:[],videos:[],gallery:[]};
  const db=pool([{payload:detail}]);
  const result=await new PostgresLegacyPublicReadRepository(db).animalDetail(id);
  expect(result).not.toBeNull();if(!result)throw new Error('expected published animal');
  expect(result).toMatchObject({publicId:id,name:'나무',applicationStatus:'open'});
  expect('adoption_application_url' in result).toBe(false);
  expect(db.query.mock.calls[0]?.[0]).toContain("publication_status = 'published'");
  expect(db.query.mock.calls[0]?.[1]).toEqual([id]);
 });

 it('does not expose private or missing animal details and rejects malformed imported rows closed',async()=>{
  expect(await new PostgresLegacyPublicReadRepository(pool([])).animalDetail(id)).toBeNull();
  const db=pool([{payload:{public_id:id,publication_status:'draft'}}]);
  await expect(new PostgresLegacyPublicReadRepository(db).animalDetail(id)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
 });

 it('includes only affirmative rights grants in current photo gallery reads',async()=>{
  const rows=[{owner_id:id,position:0,alt_text:'나무',width_640:640,height_640:400,object_key_640:'weact-new/animals/a/card_640.webp',sha256_640:'b'.repeat(64),width_320:320,height_320:200,object_key_320:'weact-new/animals/a/card_320.webp',sha256_320:'c'.repeat(64),asset_id:id,asset_version:2,publication_status:'published',rights_status:'authorized',rights_evidence:'permission:record-12'}];
  const db=pool(rows),result=await new PostgresLegacyPublicReadRepository(db).animalGallery(id);
  expect(result?.photos).toEqual([{position:0,alt:'나무',width:640,height:400}]);
  expect(db.query.mock.calls[0]?.[0]).toContain("rights_status IN ('authorized','self_created')");
  expect(db.query.mock.calls[0]?.[0]).toContain("publication_status = 'published'");
  expect(db.query.mock.calls[0]?.[0]).toContain('rights_evidence IS NOT NULL');
  expect(JSON.stringify(result)).not.toContain('object_key');
 });
});

it('orders the complete filtered animal set in SQL before paging and rejects arbitrary sort SQL',async()=>{const db=pool([{total:0,items:[]}]),reader=new PostgresLegacyPublicReadRepository(db),query={tab:'available' as const,page:2,q:'',species:'dog',sex:'female' as const,minAge:null,maxAge:null,minWeight:null,maxWeight:null};await reader.animals(query,'weight_desc');const sql=db.query.mock.calls[0]?.[0];expect(sql).toContain('weight_kg DESC NULLS LAST,name ASC,source_animal_id ASC LIMIT');expect(sql).toContain('ORDER BY weight_kg DESC NULLS LAST,name ASC,source_animal_id ASC) FROM page');expect(db.query.mock.calls[0]?.[1]).toEqual(['dog','female',24,24]);await expect(reader.animals(query,'name;DROP' as never)).rejects.toThrow();expect(db.query).toHaveBeenCalledOnce();});
