<?php
declare(strict_types=1);
namespace Weact;

/** Client work starts from the same public menus; REST owns per-resource authorization. */
final class ClientWorkspace
{
    public static function register(): void
    {
        add_action('admin_menu',static function(){
            add_menu_page('위액트 업무 대시보드','업무 대시보드','read','weact-workspace',[self::class,'render'],'dashicons-layout',2);
        });
        add_action('admin_enqueue_scripts',static function($hook){
            if($hook!=='toplevel_page_weact-workspace')return;
            $directory=dirname(__DIR__).'/assets/';
            $base=plugins_url('assets/',dirname(__DIR__).'/weact-core.php');
            wp_enqueue_style('weact-client-workspace',$base.'client-workspace.css',[],substr(hash_file('sha256',$directory.'client-workspace.css'),0,12));
            wp_enqueue_script('weact-table-core',$base.'vendor/tanstack-table-core.js',[],substr(hash_file('sha256',$directory.'vendor/tanstack-table-core.js'),0,12),true);
            wp_enqueue_script('weact-client-workspace',$base.'client-workspace.js',['weact-table-core'],substr(hash_file('sha256',$directory.'client-workspace.js'),0,12),true);
        });
    }

    public static function render(): void
    {
        if(!ClientPolicy::isClient() && !Cms::canManage()){wp_die('이 업무에 접근할 권한이 없습니다.');return;}
        ?>
        <div class="wrap" id="weact-workspace" data-api="<?= esc_attr(rest_url('weact/v1/manage/')) ?>" data-nonce="<?= esc_attr(wp_create_nonce('wp_rest')) ?>" data-home="<?= esc_attr(home_url('/')) ?>">
            <header class="cw-header"><div><p class="cw-eyebrow">WEACT WORKSPACE</p><h1>위액트 업무 대시보드</h1><p class="cw-intro">홈페이지 메뉴를 선택해 안내와 소식을 관리하세요.</p></div><button type="button" id="cw-refresh" class="cw-button cw-secondary">새로고침</button></header>
            <p id="cw-message" class="cw-message" role="status" aria-live="polite">허용된 업무를 불러오는 중입니다.</p>
            <div class="cw-layout"><aside class="cw-sidebar"><h2>홈페이지 메뉴</h2><nav id="cw-resource-nav" aria-label="관리할 홈페이지 메뉴"></nav></aside>
            <main class="cw-main" id="cw-main"><section id="cw-dashboard" aria-labelledby="cw-dashboard-title"><h2 id="cw-dashboard-title">지금 확인할 업무</h2><div id="cw-dashboard-cards" class="cw-dashboard-cards"></div><p class="cw-dashboard-note">조회할 수 있는 업무만 표시됩니다. 현황의 출처와 기준 시각을 함께 확인해 주세요.</p></section>
                <section id="cw-resource" hidden aria-labelledby="cw-resource-title"><div class="cw-resource-heading"><div><p id="cw-placement" class="cw-placement"></p><h2 id="cw-resource-title"></h2><p id="cw-resource-description" class="cw-resource-description"></p></div><div id="cw-resource-actions" class="cw-actions"></div></div>
                    <div id="cw-direct" class="cw-direct" hidden></div>
                    <div id="cw-grid" hidden><form id="cw-filter" class="cw-filter" role="search"><label><span id="cw-query-label">제목·본문 검색</span><input type="search" id="cw-q" name="q" maxlength="120" autocomplete="off" placeholder="검색어를 입력하세요"></label><label>공개 상태<select id="cw-status" name="status"><option value="">전체 상태</option><option value="publish">공개</option><option value="draft">임시저장</option><option value="pending">검토 중</option><option value="private">비공개</option><option value="future">예약</option></select></label><label>정렬<select id="cw-sort" name="sort"><option value="modified_desc">최근 수정 순</option><option value="modified_asc">오래된 수정 순</option><option value="title_asc">제목 오름차순</option><option value="title_desc">제목 내림차순</option></select></label>
                        <label id="cw-public-tab-field" hidden>공개 화면 기준<select id="cw-public-tab"><option value="">관리 전체</option><option value="available">가족을 기다려요</option><option value="preparing">만남을 준비해요</option><option value="adopted">가족을 만났어요</option><option value="honorary">명예의 전당</option></select></label>
                        <label id="cw-protection-field" hidden>보호 상태<select id="cw-protection"><option value="">전체 보호 상태</option><option value="in_care">보호 중</option><option value="deceased">사망</option></select></label>
                        <label id="cw-adoption-field" hidden>입양 상태<select id="cw-adoption"><option value="">전체 입양 상태</option><option value="available">입양 모집 중</option><option value="adopted">입양 완료</option></select></label>
                        <label id="cw-application-field" hidden>신청 상태<select id="cw-application"><option value="">전체 신청 상태</option><option value="open">접수 중</option><option value="under_review">심사 중</option><option value="closed">접수 닫힘</option></select></label>
                        <button type="submit" class="cw-button">적용</button></form>
                        <div class="cw-results-heading"><p id="cw-count"></p><button id="cw-retry" type="button" class="cw-button cw-secondary" hidden>다시 불러오기</button></div>
                        <div id="cw-grid-state" class="cw-grid-state" role="status" aria-live="polite"></div>
                        <div class="cw-table-wrap"><table id="cw-table"><caption class="screen-reader-text">선택한 메뉴의 게시글 목록</caption><thead></thead><tbody></tbody></table></div>
                        <nav class="cw-pagination" aria-label="게시글 목록 페이지"><button type="button" id="cw-prev" class="cw-button cw-secondary">이전</button><span id="cw-page-label"></span><button type="button" id="cw-next" class="cw-button cw-secondary">다음</button></nav>
                    </div>
                </section>
            </main></div>
        </div>
        <?php
    }
}
