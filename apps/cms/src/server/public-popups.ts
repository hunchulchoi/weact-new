import 'server-only';
import {cache} from 'react';
import {PostgresPublicPopupReader, type PublicPopup} from '@/infrastructure/postgres-public-popup-reader';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

export const DEMO_POPUP: PublicPopup = {
  id: '00000000-0000-4000-8000-000000000001',
  title: '시연용 데모 페이지입니다',
  message: 'WEACT 소식은 공식 페이지에서 확인하세요.\n\n본 사이트는 신규 기능 및 화면 구성을 시연하기 위한 데모 페이지입니다. 구조 동물 입양 신청, 후원 안내 및 최신 위액트 소식은 공식 홈페이지에서 확인하실 수 있습니다.',
  imageUrl: '/brand/weact-share.png',
  startsAt: null,
  endsAt: null,
  buttonLabel: 'WEACT 공식 홈페이지 바로가기',
  buttonUrl: 'https://weactkorea.org',
};

/** A request scoped read keeps admin routes out of the public popup query path. Falls back to demo popup when no active popups exist in DB. */
export const loadActivePublicPopups=cache(async():Promise<PublicPopup[]>=>{
 try{
   const active=await new PostgresPublicPopupReader(cmsPostgresRuntime().pool).active();
   if(active.length>0)return active;
 }catch{/* database unavailable or empty */}
 return [DEMO_POPUP];
});
