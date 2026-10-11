import Link from 'next/link';
export default function HomePage() {
  return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트" />
    <h1>위액트의 이야기를<br />더 편하게 관리하세요.</h1>
    <p>개체 현황과 활동 소식을 확인하고 홈페이지 안내를 관리합니다.</p>
    <div className="entry-actions"><Link className="button button-primary" href="/admin/login">Next CMS 로그인</Link><a className="button" href="https://weact-new.devfor.link/">홈페이지 보기 ↗</a></div>
  </main>;
}
