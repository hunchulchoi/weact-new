import Link from 'next/link';
export default function HomePage() {
  return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트" />
    <h1>위액트의 이야기를<br />더 편하게 관리하세요.</h1>
    <p>홈페이지 안내와 활동 소식을 한곳에서 관리하는 화면을 준비하고 있습니다.</p>
    <div className="entry-actions"><Link className="button button-primary" href="/admin">관리자 화면</Link><a className="button" href="https://weact-new.devfor.link/">홈페이지 보기 ↗</a></div>
  </main>;
}
