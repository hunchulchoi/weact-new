import {PublicSiteHeader} from './PublicSiteHeader';
import {PublicSiteFooter} from './PublicSiteFooter';
import {PublicAnimalPhoto} from './PublicAnimalPhoto';
import {loadPublicAnimalsPage} from '@/server/public-animals-page';
import {loadPublicStoriesPage} from '@/server/public-stories-page';
import type {PublicAnimalsPage} from '@/contracts/public-animals';
import type {PublicStoriesPage} from '@/contracts/public-stories';
import './public-home-page.css';

/** Same hero asset the WordPress home used (animal 가영, gallery position 0), served by the revocable public photo route. */
const HERO_PHOTO_SRC='/public/animal-photos/d7abde46-857f-5760-ba61-7913f097410d?variant=card_640&position=0';
const dateLabel=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric'});
function storyDate(value:string|null){return value===null?'날짜 미상':dateLabel.format(new Date(value));}

type Props={stories:PublicStoriesPage|null;animals:PublicAnimalsPage|null};
/** Home view consumes only already validated PostgreSQL public receipts. */
export function PublicHomeView({stories,animals}:Props){
 return <>
  <PublicSiteHeader pilotNavigation/>
  <main id="main" className="weact-home">
   <section className="weact-home__hero" aria-labelledby="weact-home-title">
    <div className="weact-home__hero-art" aria-hidden="true"><img className="weact-home__hero-image" src={HERO_PHOTO_SRC} alt="" width={640} height={640} fetchPriority="high" decoding="async" referrerPolicy="no-referrer"/><span/><span/><span/></div>
    <div className="weact-home__hero-copy">
     <p className="weact-home__eyebrow">WE ACT FOR EVERY LIFE</p>
     <h1 id="weact-home-title">우리는 생명을<br/>끝까지 지킵니다.</h1>
     <p className="weact-home__lead">구조의 순간부터 새로운 가족을 만나는 날까지.<br className="weact-home__desktop-break"/> 모든 생명이 자신만의 일상을 되찾을 수 있도록.</p>
     <a className="weact-home__button weact-home__button--light" href="/public/animals">가족을 기다리는 동물 만나기 <span aria-hidden="true">↗</span></a>
    </div>
    <p className="weact-home__hero-foot" aria-hidden="true">RESCUE <span>/</span> CARE <span>/</span> ADOPT</p>
   </section>

   <section className="weact-home__intro" aria-labelledby="weact-home-intro-title">
    <div><p className="weact-home__eyebrow">A NEW CHAPTER</p><h2 id="weact-home-intro-title">한 번의 구조가,<br/>새로운 일상의<br/>시작이 되도록.</h2></div>
    <div className="weact-home__intro-copy"><p>도움이 필요한 동물을 구조하고, 몸과 마음이 회복될 시간을 함께합니다.</p><p>그리고 구조 이후의 삶까지 생각합니다. 안전한 집과 따뜻한 손길, 평범한 매일을 함께 만들어 주세요.</p><a className="weact-home__text-link" href="/public/pages/about">위액트 소개 <span aria-hidden="true">↗</span></a></div>
   </section>

   <section className="weact-home__animals" aria-labelledby="weact-home-animals-title">
    <div className="weact-home__container">
     <div className="weact-home__section-heading"><div><p className="weact-home__eyebrow">FIND YOUR COMPANION</p><h2 id="weact-home-animals-title">우리의 다음 가족은<br/>당신일지도 몰라요.</h2><p>각자의 속도로 새로운 시작을 기다리는 친구들을 만나보세요.</p></div><a className="weact-home__text-link" href="/public/animals">모두 만나기 <span aria-hidden="true">↗</span></a></div>
     {animals&&animals.items.length>0?<div className="weact-home__animal-grid">{animals.items.slice(0,4).map(animal=><article className="weact-home__animal" key={animal.publicId}>
      <a className="weact-home__animal-photo" href={'/public/animals/'+animal.publicId} aria-label={animal.name+' 자세히 보기'}><PublicAnimalPhoto publicId={animal.publicId} variant="card_320"/><span>가족을 기다려요</span></a>
      <h3><a href={'/public/animals/'+animal.publicId}>{animal.name}</a></h3>
      <p>{animal.species==='dog'?'개':animal.species==='cat'?'고양이':animal.species==='rabbit'?'토끼':'동물'} · {animal.sex==='female'?'여아':animal.sex==='male'?'남아':'성별 확인 중'}</p>
     </article>)}</div>:<p className="weact-home__empty" role="status">{animals?'현재 가족을 기다리는 친구가 없습니다.':'친구 목록을 불러올 수 없습니다.'}</p>}
    </div>
   </section>

   <section className="weact-home__together" aria-labelledby="weact-home-together-title">
    <div><p className="weact-home__eyebrow">TOGETHER, WE ACT</p><h2 id="weact-home-together-title">당신의 방식으로<br/>함께할 수 있어요.</h2><p>집을 내어주는 일부터 하루의 시간을 나누는 일까지,<br className="weact-home__desktop-break"/> 생명을 지키는 데에는 여러 가지 방법이 있습니다.</p></div>
    <div className="weact-home__ways"><a href="/public/pages/about"><span>01 / A HOME TO HEAL</span><strong>입양과 임시보호</strong><b aria-hidden="true">↗</b></a><a href="/public/pages/volunteer"><span>02 / YOUR TIME MATTERS</span><strong>봉사로 함께하기</strong><b aria-hidden="true">↗</b></a><a href="/public/pages/donate"><span>03 / KEEP THE CARE GOING</span><strong>후원으로 이어가기</strong><b aria-hidden="true">↗</b></a></div>
   </section>

   <section className="weact-home__news" aria-labelledby="weact-home-news-title">
    <div className="weact-home__section-heading"><div><p className="weact-home__eyebrow">LIFE, AFTER RESCUE</p><h2 id="weact-home-news-title">구조 이후에도,<br/>이야기는 이어집니다.</h2></div><a className="weact-home__text-link" href="/?view=stories">활동 소식 더 보기 <span aria-hidden="true">↗</span></a></div>
    {stories&&stories.items.length>0?<div className="weact-home__story-list">{stories.items.slice(0,3).map(story=><article key={story.publicId}><a href={'/?content='+story.publicId}><span className="weact-home__story-meta">구조 소식<br/>{storyDate(story.publishedAt)}</span><span className="weact-home__story-copy"><strong>{story.title}</strong>{story.summary&&<span>{story.summary}</span>}</span><span className="weact-home__story-arrow" aria-hidden="true">↗</span></a></article>)}</div>:<p className="weact-home__empty" role="status">{stories?'새로운 활동 소식을 준비하고 있어요.':'활동 소식을 불러올 수 없습니다.'}</p>}
   </section>

   <section className="weact-home__closing"><div><h2>생명을 지키는 일,<br/>우리 함께 해요.</h2><a className="weact-home__button weact-home__button--light" href="/public/pages/donate">후원으로 함께하기 <span aria-hidden="true">↗</span></a></div></section>
  </main>
  <PublicSiteFooter/>
 </>;
}

/** The page loader has no WordPress fallback; missing Stage configuration stays visible as an empty state. */
export async function PublicHomePage(){
 const [storyResult,animalResult]=await Promise.all([
  loadPublicStoriesPage('rescue',1),
  loadPublicAnimalsPage('available',1,'',null,null,null,null,null,null),
 ]);
 return <PublicHomeView stories={storyResult.kind==='ready'?storyResult.page:null} animals={animalResult.kind==='ready'?animalResult.page:null}/>;
}
