<?php
declare(strict_types=1);
namespace Weact;

/** Operator-owned presentation choices; tab membership remains the story domain. */
final class CmsBoard
{
    public const TABS=CmsCategory::TABS;
    public const LAYOUTS=['gallery','board','feed'];
    public const DEFAULTS=['rescue'=>'gallery','animal_updates'=>'feed','press'=>'feed','notice'=>'board','report'=>'board'];
    private const OPTION='weact_board_layouts';
    public static function register(): void
    {
        add_action('admin_menu',static function(){
            add_submenu_page('edit.php?post_type=weact_story','게시판 표시 설정','게시판 표시 설정',
                'edit_weact_contents','weact-board-settings',[self::class,'render']);
        });
        add_action('admin_post_weact_board_layouts',[self::class,'save']);
    }
    public static function canManage(): bool { return Cms::canManage(); }
    public static function sanitize($value): array
    {
        if(!is_array($value) || count($value)!==count(self::TABS)
            || array_diff(array_keys($value),array_keys(self::TABS)) || array_diff(array_keys(self::TABS),array_keys($value)))throw new \DomainException('Invalid CMS board tabs');
        $out=[];foreach(self::TABS as$key=>$label){
            if(!is_string($value[$key]) || !in_array($value[$key],self::LAYOUTS,true))throw new \DomainException('Invalid CMS board layout');
            $out[$key]=$value[$key];
        }
        return $out;
    }
    public static function layouts(): array
    {
        $value=get_option(self::OPTION,[]);
        try{return self::sanitize($value);}
        catch(\DomainException $e){
            // Previous six-tab choices remain readable; removed all has no display setting.
            $sixKeys=['all','rescue','animal_updates','press','notice','report'];
            if(is_array($value) && count($value)===6 && !array_diff(array_keys($value),$sixKeys)
                && !array_diff($sixKeys,array_keys($value))){
                foreach($value as$layout)if(!is_string($layout) || !in_array($layout,self::LAYOUTS,true))return self::DEFAULTS;
                unset($value['all']);
                return self::sanitize($value);
            }
            // Four-tab choices remain readable without changing operator storage.
            $keys=['all','story','notice','report'];
            if(!is_array($value) || count($value)!==4 || array_diff(array_keys($value),$keys)
                || array_diff($keys,array_keys($value)))return self::DEFAULTS;
            foreach($value as$layout)if(!is_string($layout) || !in_array($layout,self::LAYOUTS,true))return self::DEFAULTS;
            return ['rescue'=>$value['story'],'animal_updates'=>$value['story'],
                'press'=>self::DEFAULTS['press'],'notice'=>$value['notice'],'report'=>$value['report']];
        }
    }
    public static function layout(string $tab): string
    {
        $key=CmsCategory::normalizeTab($tab);
        if($key==='all')$key='rescue';
        return self::layouts()[$key];
    }
    public static function save(): void
    {
        if(!self::canManage()){wp_die('게시판 설정 권한이 없습니다.','권한 없음',['response'=>403]);return;}
        check_admin_referer('weact_board_layouts');
        try{$layouts=self::sanitize(wp_unslash($_POST['layouts']??null));}
        catch(\DomainException $e){wp_die('각 탭의 표시 방식을 선택해 주세요.','잘못된 설정',['response'=>400]);return;}
        update_option(self::OPTION,$layouts,false);
        if(get_option(self::OPTION)!==$layouts){wp_die('설정을 저장하지 못했습니다. 다시 시도해 주세요.','저장 실패',['response'=>500]);return;}
        wp_safe_redirect(admin_url('edit.php?post_type=weact_story&page=weact-board-settings&updated=1'),303);
    }
    public static function render(): void
    {
        if(!self::canManage()){wp_die('게시판 설정 권한이 없습니다.','권한 없음',['response'=>403]);return;}
        $layouts=self::layouts();$names=['gallery'=>'갤러리형','board'=>'게시판형','feed'=>'피드형'];
        ?>
        <div class="wrap"><h1>게시판 표시 설정</h1>
        <p>활동 소식의 각 탭에 어울리는 표시 방식을 선택해 주세요. 글의 분류와 페이지 이동은 선택한 방식에서도 동일하게 적용됩니다.</p>
        <?php if(($_GET['updated']??'')==='1'): ?><div class="notice notice-success is-dismissible"><p>게시판 표시 설정을 저장했습니다.</p></div><?php endif; ?>
        <form method="post" action="<?= esc_url(admin_url('admin-post.php')) ?>">
        <input type="hidden" name="action" value="weact_board_layouts"><?php wp_nonce_field('weact_board_layouts'); ?>
        <table class="form-table" role="presentation"><tbody>
        <?php foreach(self::TABS as$key=>$label): ?><tr><th scope="row"><label for="weact-layout-<?= esc_attr($key) ?>"><?= esc_html($label) ?></label></th><td>
        <select id="weact-layout-<?= esc_attr($key) ?>" name="layouts[<?= esc_attr($key) ?>]">
        <?php foreach($names as$value=>$name): ?><option value="<?= esc_attr($value) ?>"<?= $layouts[$key]===$value?' selected':'' ?>><?= esc_html($name) ?></option><?php endforeach; ?>
        </select> <a href="<?= esc_url(add_query_arg(['view'=>'stories','tab'=>$key],home_url('/'))) ?>" target="_blank" rel="noopener noreferrer">이 탭 보기 ↗</a></td></tr><?php endforeach; ?>
        </tbody></table>
        <p><strong>갤러리형</strong>: 사진 카드와 제목 · <strong>게시판형</strong>: 제목과 분류, 날짜 목록 · <strong>피드형</strong>: 사진과 요약을 이어서 표시</p>
        <?php submit_button('표시 설정 저장'); ?>
        </form></div>
        <?php
    }
}
