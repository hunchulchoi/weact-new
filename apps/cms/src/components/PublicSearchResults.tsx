import type {PublicSearchPage,PublicSearchSegment} from '@/contracts/public-search';
import {publicPilotLink} from '@/lib/public-pilot-link';
import './public-search-results.css';
const labels=['위액트 안내','구조 소식','구조 동물 소식','언론 보도','공지사항','활동 보고','활동 소식'];
const encoder=new TextEncoder();
function object(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype&&Reflect.ownKeys(value).length===keys.length&&Reflect.ownKeys(value).every(key=>typeof key==='string'&&keys.includes(key));}
function array(value:unknown,max:number):value is unknown[]{return Array.isArray(value)&&value.length<=max&&Reflect.ownKeys(value).length===value.length+1&&Array.from({length:value.length},(_,i)=>Object.hasOwn(value,i)).every(Boolean);}
function text(value:unknown,bytes:number):value is string{return typeof value==='string'&&value.isWellFormed()&&encoder.encode(value).byteLength<=bytes&&!/[\u0000-\u001f\u007f]/.test(value);}
function segments(value:unknown,plain:string):boolean{return array(value,plain.length||0)&&value.every(item=>object(item,['text','highlight'])&&text(item.text,32768)&&item.text.length>0&&typeof item.highlight==='boolean')&&value.map(item=>(item as PublicSearchSegment).text).join('')===plain;}
/** The source has already reviewed native HTML. This SSR boundary accepts only
 * plain segments and fixed Cms::link destinations, including duplicate rows.
 */
function valid(value:unknown):value is PublicSearchPage{
 if(!object(value,['query','mode','page','hasMore','terms','items'])||!text(value.query,480)||!value.query||[...value.query].length>120||value.mode!=='results'||!Number.isSafeInteger(value.page)||Number(value.page)<1||Number(value.page)>1000||typeof value.hasMore!=='boolean'||!array(value.terms,32)||!array(value.items,24))return false;
 if(!value.terms.every(term=>text(term,320)&&[...term].length>=2&&!term.includes(' '))||new Set(value.terms).size!==value.terms.length||(!value.terms.length&&(value.items.length||value.hasMore)))return false;
 return value.items.every(item=>object(item,['title','excerpt','label','url','titleSegments','excerptSegments'])&&text(item.title,1200)&&text(item.excerpt,728)&&[...item.excerpt].length<=182&&typeof item.label==='string'&&labels.includes(item.label)&&typeof item.url==='string'&&/^\/\?(?:content=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|view=(?:about|volunteer|donate|stories))$/.test(item.url)&&segments(item.titleSegments,item.title)&&segments(item.excerptSegments,item.excerpt));
}
function Highlights({items}:{items:PublicSearchSegment[]}){return items.map((item,index)=>item.highlight?<mark key={index}>{item.text}</mark>:<span key={index}>{item.text}</span>);}
function pageUrl(query:string,page:number){return '/public/search?'+new URLSearchParams({q:query,page:String(page)});}
export function PublicSearchResults({page,pilotLinks=false}:{page:PublicSearchPage;pilotLinks?:boolean}){
 if(!valid(page))return <section className="weact-public-search-results"><h1>검색 결과</h1><p role="alert">검색 결과를 확인할 수 없습니다.</p></section>;
 return <section className="weact-public-search-results" aria-label="검색 결과"><header><p className="public-search-eyebrow">위액트 통합검색</p><h1>검색 결과</h1><p className="public-search-query">검색어: <strong>{page.query}</strong></p></header>
 {page.items.length?<ul className="public-search-list" aria-label="검색 결과 목록">{page.items.map((item,index)=><li key={index}><article><p className="public-search-label">{item.label}</p><h2><a href={pilotLinks?publicPilotLink(item.url):item.url} aria-label={item.title||'내용 보기'}>{item.title?<Highlights items={item.titleSegments}/>:<span>내용 보기</span>}</a></h2><p className="public-search-excerpt"><Highlights items={item.excerptSegments}/></p></article></li>)}</ul>:<p className="public-search-empty" role="status">검색 결과가 없습니다. 다른 검색어로 검색해 주세요.</p>}
 <nav className="public-search-pagination" aria-label="검색 결과 페이지">{page.page>1&&<a href={pageUrl(page.query,page.page-1)}>이전 페이지</a>}<span aria-current="page">{page.page} 페이지</span>{page.hasMore&&page.page<1000&&<a href={pageUrl(page.query,page.page+1)}>다음 페이지</a>}</nav>
 </section>;
}
