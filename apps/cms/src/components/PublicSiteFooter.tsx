import './public-site-footer.css';
const LINKS=[
 {label:'공식 사이트',href:'https://weactkorea.org/default/'},
 {label:'후원하기',href:'https://weactkorea.org/default/donate.php'},
 {label:'개인정보 처리방침',href:'https://weactkorea.org/default/information/privacy.php'},
 {label:'문의하기',href:'https://weactkorea.org/default/board/contact.php'},
 {label:'운영자 로그인',href:'/admin'},
] as const;
export function PublicSiteFooter(){
 return <footer className="public-site-footer" aria-label="위액트 안내">
  <div className="public-site-footer__inner">
   <div className="public-site-footer__identity">
    <a className="public-site-footer__brand" href="/" aria-label="WEACT 홈"><img src="/brand/weact-logo.svg" alt="WEACT" width={149} height={81}/></a>
    <p className="public-site-footer__notice" role="note">시범 화면입니다. 입양·후원·문의 접수는 위액트 공식 사이트에서 진행해 주세요.</p>
   </div>
   <nav className="public-site-footer__links" aria-label="공식 안내">{LINKS.map(link=><a key={link.href} href={link.href} rel={link.href.startsWith('https:')?'noopener noreferrer':undefined}>{link.label}</a>)}</nav>
  </div>
 </footer>;
}
