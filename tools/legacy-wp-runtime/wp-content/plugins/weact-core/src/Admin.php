<?php
declare(strict_types=1);
namespace Weact;

final class Admin
{
    public static function register(): void
    {
        add_action('admin_menu',function(){
            add_menu_page('개체 관리','WEACT 개체','weact_manage','weact-animals',[self::class,'render'],'dashicons-heart',3);
        });
        add_action('admin_enqueue_scripts',function($hook){
            if($hook!=='toplevel_page_weact-animals' || !current_user_can('weact_manage'))return;
            $base=plugins_url('assets/',dirname(__DIR__).'/weact-core.php');
            wp_enqueue_style('weact-admin',$base.'admin.css',[],(string)filemtime(dirname(__DIR__).'/assets/admin.css'));
            wp_enqueue_script('weact-admin',$base.'admin.js',[],(string)filemtime(dirname(__DIR__).'/assets/admin.js'),true);
            wp_add_inline_script('weact-admin','window.WEACTAdmin='.wp_json_encode([
                'api'=>rest_url('weact/v1/'),'nonce'=>wp_create_nonce('wp_rest'),'role'=>weact_role(),
                'simple'=>AdminChrome::isClient(),'operations'=>self::operations(),
                'workspace'=>admin_url('admin.php?page=weact-workspace'),
            ],JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT).';','before');
        });
    }
    /** Per-person 'adopt' permissions for the current viewer; full for native staff. */
    public static function operations($user=null): array
    {
        $ops=['view'=>true,'create'=>true,'edit'=>true,'delete'=>true];
        if(class_exists(ClientPolicy::class) && ClientPolicy::isClient($user)){
            foreach(ClientPolicy::OPS as$op)$ops[$op]=ClientPolicy::allows('adopt',$op,$user);
        }
        return $ops;
    }
    public static function render(): void
    {
        if(!current_user_can('weact_manage'))wp_die('접근 권한이 없습니다.',403);
        nocache_headers();
        echo self::markup(weact_role(),AdminChrome::isClient(),self::operations());
    }
    private static function field(string $name,string $label,string $type='text',array $options=[],string $help='',bool $required=false): string
    {
        $attr=' id="weact-'.$name.'" name="'.$name.'"'.($required?' required':'');
        $html='<label class="wa-field" for="weact-'.$name.'"><span>'.$label.($required?' <b>필수</b>':'').'</span>';
        if($type==='select'){
            $html.='<select'.$attr.'>';
            foreach($options as $value=>$text)$html.='<option value="'.$value.'">'.$text.'</option>';
            $html.='</select>';
        }elseif($type==='textarea')$html.='<textarea'.$attr.' rows="4" maxlength="'.($name==='reason'?'500':'16000').'"></textarea>';
        else $html.='<input'.$attr.' type="'.$type.'"'.($type==='number'?' min="0" step="'.($name==='weight_kg'?'0.001':'1').'"':($type==='text'?' maxlength="'.($name==='name'?'120':($name==='rescue_location'?'255':($name==='rescue_project'?'191':(str_starts_with($name,'video_label_')?'255':'64')))).'"':'')).'>';
        return $html.($help?'<small>'.$help.'</small>':'').'</label>';
    }
    public static function markup(string $role,bool $simple=false,array $ops=[]): string
    {
        if(!in_array($role,['operator','admin'],true))throw new \DomainException('Admin screen forbidden');
        $ops+=['view'=>true,'create'=>true,'edit'=>true,'delete'=>true];
        if(!$ops['view'] && !$ops['create'] && !$ops['edit'])throw new \DomainException('Admin screen forbidden');
        $field=[self::class,'field'];
        $title=$simple?'간편 개체 관리':'개체 관리';
        $lead=$simple?'이름·사진·공개 상태만 빠르게 다룹니다. 자세한 항목은 아래에서 펼칠 수 있어요.':'매일의 돌봄이 새로운 가족과의 만남으로 이어지도록.';
        $html='<div id="weact-admin" class="wa-app'.($simple?' wa-simple':'').'" data-ops="'.implode(',',array_keys(array_filter($ops))).'"><header class="wa-header"><div><span class="wa-kicker">'.($simple?'WEACT · 클라이언트 관리자':'WEACT · 돌봄 기록').'</span><h1>'.$title.'</h1><p>'.$lead.'</p></div>'.($ops['create']?'<button type="button" id="wa-new" class="wa-primary">새 개체 등록</button>':'').'</header><p id="wa-message" role="status" aria-live="polite"></p>';
        $publicTabs=[''=>'관리 전체','available'=>'가족을 기다려요 (공개)','preparing'=>'만남을 준비해요 (공개)','adopted'=>'가족을 만났어요 (공개)','honorary'=>'명예의 전당 (공개)'];
        $html.='<section id="wa-list" aria-label="개체 목록"><form id="wa-search"><label for="wa-query">이름 검색</label><input id="wa-query" type="search" maxlength="120"><label for="wa-public-tab">공개 화면 기준</label><select id="wa-public-tab">';
        foreach($publicTabs as$value=>$text)$html.='<option value="'.$value.'">'.$text.'</option>';
        $html.='</select><button>검색</button><p class="wa-hint">관리 전체는 비공개 초안과 진행 중 상태까지 포함한 운영 목록입니다. 공개 기준을 고르면 방문자 화면과 같은 조건으로 이름순으로 확인합니다.</p></form><div id="wa-records" class="wa-records"></div><button type="button" id="wa-more" hidden>24개 더 보기</button></section>';
        $html.='<section id="wa-editor" hidden><button type="button" id="wa-back">← 목록으로</button><form id="wa-form"><div class="wa-edit-heading"><div><span class="wa-kicker" id="wa-saved-state">새 기록 · 비공개 초안</span><h2 id="wa-editor-title">새 개체 등록</h2></div><span id="wa-dirty" aria-live="polite"></span></div><div class="wa-columns"><div class="wa-main">';
        $html.='<fieldset><legend>01 · 기본 정보</legend><div class="wa-fields">';
        $html.=$field('name','이름','text',[],'공개 화면에 표시할 이름',true).$field('species_code','종','select',['dog'=>'개','cat'=>'고양이','rabbit'=>'토끼','goat'=>'염소'],'',true);
        $html.=$field('sex','성별','select',['unknown'=>'알 수 없음','female'=>'암컷','male'=>'수컷']).$field('neuter_status','중성화','select',['unknown'=>'알 수 없음','intact'=>'미완료','neutered'=>'완료','scheduled'=>'예정']);
        $html.=$field('breed_label','품종').$field('size_label','체격');
        if(!$simple){
            $html.=$field('birth_date','생년월일','date',[],'연도만 알면 1월 1일, 월까지만 알면 1일 입력').$field('birth_precision','생일 정확도','select',['unknown'=>'알 수 없음','exact'=>'정확함','month'=>'월까지 확인','year'=>'연도까지 확인','estimated'=>'추정']);
            $html.=$field('age_observed_months','관찰 나이 (개월)','number',[],'생일을 모르면 관찰 당시 나이와 날짜를 함께 입력').$field('age_observed_on','나이 관찰일','date');
        }
        $html.=$field('weight_kg','몸무게 (kg)','number',[],'0보다 큰 kg 값; 소수점 3자리까지');
        if(!$simple)$html.=$field('weight_measured_on','몸무게 측정일','date');
        $html.='</div></fieldset>';
        if($simple){
            $html.='<details class="wa-more"><summary>구조·돌봄 이야기 (선택)</summary><fieldset><legend>02 · 구조와 돌봄</legend><div class="wa-fields">';
            $html.=$field('rescue_date','구조일','date').$field('rescue_location','구조 장소').$field('rescue_project','구조 프로젝트');
            $html.='</div>'.$field('rescue_background','구조 배경','textarea').$field('health_text','건강 상태','textarea').$field('personality_text','성격','textarea').$field('care_notes','돌봄 안내','textarea').'</fieldset></details>';
        }else{
            $html.='<fieldset><legend>02 · 구조와 돌봄</legend><div class="wa-fields">';
            $html.=$field('rescue_date','구조일','date').$field('rescue_location','구조 장소').$field('rescue_project','구조 프로젝트');
            $html.='</div>'.$field('rescue_background','구조 배경','textarea').$field('health_text','건강 상태','textarea').$field('personality_text','성격','textarea').$field('care_notes','돌봄 안내','textarea').'</fieldset>';
        }
        if($ops['edit'])$html.='<fieldset><legend>'.($simple?'02':'03').' · 사진</legend><p>JPEG·PNG·WebP, 파일당 최대 20MB. 첫 번째 사진이 대표 사진입니다. 사진 설명과 순서를 저장해 주세요.</p><label id="wa-drop" class="wa-drop">사진을 끌어 놓거나 파일 선택<input id="wa-files" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><div id="wa-uploads" aria-live="polite"></div><ol id="wa-gallery" class="wa-gallery"></ol><button type="button" id="wa-gallery-save">사진 순서·설명 저장</button></fieldset>';
        if(!$simple){
            $html.='<fieldset><legend>04 · 관련 영상</legend><p>최대 3개의 YouTube·Vimeo 링크를 연결할 수 있습니다. 공개 화면에서는 방문자가 선택할 때 영상을 불러옵니다.</p><div class="wa-fields">';
            for($i=0;$i<3;$i++)$html.=$field('video_url_'.$i,'영상 '.($i+1).' 링크','url',[],'HTTPS YouTube·Vimeo 영상 주소').$field('video_label_'.$i,'영상 '.($i+1).' 설명');
            $html.='</div></fieldset>';
            $html.='<fieldset><legend>05 · 상태 변경 이력</legend><ol id="wa-history" class="wa-history"></ol></fieldset>';
        }else{
            $html.='<details class="wa-more"><summary>상태 변경 이력 보기</summary><fieldset><legend>이력</legend><ol id="wa-history" class="wa-history"></ol></fieldset></details>';
        }
        $html.='</div><aside class="wa-sidebar"><fieldset><legend>공개와 신청</legend>';
        if($ops['edit']){
            $protection=['in_care'=>'보호 중'];if($role==='admin')$protection['deceased']='사망 (비공개 전환)';
            $html.=$field('protection_status','보호 상태','select',$protection,$simple?'':'사망 기록은 관리자만 수정할 수 있습니다.');
        }else{
            $html.='<input type="hidden" name="protection_status" id="weact-protection_status" value="in_care">';
        }
        if(!$simple)$html.=$field('is_hall_of_fame','명예의 전당 분류','select',['0'=>'일반 분류','1'=>'명예의 전당'], '입양·보호·신청 상태는 각각 별도로 설정합니다.');
        else $html.='<input type="hidden" name="is_hall_of_fame" id="weact-is_hall_of_fame" value="0">';
        if($ops['edit']){
            $html.=$field('adoption_status','입양 상태','select',['available'=>'가족 기다리는 중','adopted'=>'입양 완료']);
            $html.=$field('application_status','신청 상태','select',['closed'=>'닫힘','open'=>'접수 중','under_review'=>'심사 중']);
            $html.=$field('publication_status','공개 상태','select',['draft'=>'초안 · 비공개','published'=>'공개','hidden'=>'숨김','archived'=>'보관']);
        }else{
            foreach(['adoption_status'=>'available','application_status'=>'closed','publication_status'=>'draft'] as$axis=>$initial)$html.='<input type="hidden" name="'.$axis.'" id="weact-'.$axis.'" value="'.$initial.'">';
        }
        $html.=$field('adoption_application_url','입양 신청 링크','url',[],'HTTPS 링크만 허용');
        if(!$simple)$html.=$field('foster_application_url','임시보호 신청 링크','url');
        else $html.='<input type="hidden" name="foster_application_url" id="weact-foster_application_url" value="">';
        if($ops['edit'])$html.=$field('reason','변경 사유','textarea',[],'상태가 바뀔 때 필수. 이력에 기록됩니다.');
        $html.='<div class="wa-actions">'.($ops['edit'] || $ops['create']?'<button class="wa-primary" type="submit" id="wa-save">'.($ops['edit']?'저장':'등록').'</button>':'').($ops['edit']?'<button type="button" id="wa-draft">임시 저장</button><button type="button" id="wa-preview">미리보기</button>':'').'</div>'.($ops['edit']?'<p class="wa-hint">공개 전 사진 처리와 사용 권리 확인이 필요합니다.</p>':'<p class="wa-hint">등록은 비공개 초안으로 저장됩니다. 사진과 공개 상태는 편집 권한이 있는 관리자가 이어서 확인합니다.</p>').'</fieldset></aside></div></form></section>';
        $html.='<dialog id="wa-preview-dialog" aria-labelledby="wa-preview-title"><div class="wa-preview-top"><span class="wa-kicker">비공개 미리보기</span><button type="button" id="wa-preview-close">닫기</button></div><h2 id="wa-preview-title"></h2><div id="wa-preview-body"></div></dialog></div>';
        return $html;
    }
}
