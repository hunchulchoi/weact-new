<?php
declare(strict_types=1);
class WP_User {public int $ID=7;public string $user_login;public array $roles=['weact_client'];}
class WP_Post {public int $ID=12,$post_author=7;public string $post_type='weact_story',$post_status='draft',$post_title;}
$run='175be2fe-f2d5-45af-90e6-e9c822b6b887';$tag='nextcms_photo_'.str_replace('-','',$run);
$user=new WP_User();$user->user_login=$tag;$post=new WP_Post();$post->post_title=$tag.' draft';
$userMarker=$postMarker=$fixtureMarker=$run;$publicId='9bef9d78-ea7d-48af-9a53-08d290b3a9dd';
$wpdb=new class {public string $last_error='';public string $postmeta='fixture_postmeta';public array $ids=[12];function prepare($sql,...$args){return $sql;}function get_col($sql){return $this->ids;}};
function get_userdata($id){return $GLOBALS['user'];}
function get_user_meta($id,$key,$single){return $GLOBALS['userMarker'];}
function get_post($id){return $GLOBALS['post'];}
function get_post_meta($id,$key,$single){return match($key){'_weact_next_cms_photo_save_fixture'=>$GLOBALS['postMarker'],'_weact_next_cms_fixture_run'=>$GLOBALS['fixtureMarker'],'_weact_public_id'=>$GLOBALS['publicId'],default=>null};}
$source=file_get_contents(__DIR__.'/../../scripts/fixtures/next-cms-photo-save.php');
eval(substr(explode("\ntry{NextCmsPhotoSaveFixture::run();}",$source,2)[0],5));
$owner=Closure::bind(static function($state,$run,$tag){NextCmsPhotoSaveFixture::owner($state,$run,$tag);},null,NextCmsPhotoSaveFixture::class);
$state=['run'=>$run,'tag'=>$tag,'user'=>7,'post'=>12,'publicId'=>$publicId];$checks=0;
$accept=function()use($owner,$state,$run,$tag,&$checks){$owner($state,$run,$tag);$checks++;};
$reject=function()use($owner,$state,$run,$tag,&$checks){try{$owner($state,$run,$tag);}catch(RuntimeException $e){$checks++;return;}throw new RuntimeException('Unexpected fixture ownership acceptance');};
putenv('WEACT_NEXT_CMS_HTTP_TEST_ALLOW');$accept();
$post->post_title=$tag.' draft 검수 완료';$reject();
putenv('WEACT_NEXT_CMS_HTTP_TEST_ALLOW=1');$accept();
$post->post_title='Unrelated title';$reject();$post->post_title=$tag.' draft 검수 완료';
$post->post_author=8;$reject();$post->post_author=7;
$postMarker='foreign';$reject();$postMarker=$run;
$fixtureMarker='foreign';$reject();$fixtureMarker=$run;
$userMarker='foreign';$reject();$userMarker=$run;
$wpdb->ids=[12,13];$reject();$wpdb->ids=[12];
$user->user_login='foreign';$reject();$user->user_login=$tag;
putenv('WEACT_NEXT_CMS_HTTP_TEST_ALLOW=0');$reject();
echo "HTTP fixture title ownership $checks assertions passed\n";
