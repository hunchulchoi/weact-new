import {describe,it,expect,afterEach} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {PublicPopupDialog} from '../src/components/PublicPopupDialog';
const popups=[{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',title:'행사 안내',message:'새소식을 확인해 주세요.\n함께해요.',startsAt:'2026-10-11T00:00:00Z',endsAt:'2026-10-20T00:00:00Z',buttonLabel:'자세히 보기',buttonUrl:'/news'}];
afterEach(()=>localStorage.clear());
describe('public popup dialog',()=>{
 it('announces active popup copy and only renders its safe link as a link',async()=>{render(<PublicPopupDialog popups={popups}/>);expect(await screen.findByRole('dialog',{name:'행사 안내'})).toBeTruthy();expect(screen.getByText(/새소식을 확인해 주세요/)).toBeTruthy();expect(screen.getByRole('link',{name:'자세히 보기'}).getAttribute('href')).toBe('/news');});
 it('renders image and external link target blank when imageUrl and external URL are provided',async()=>{
  const demo=[{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',title:'시연용 데모 페이지입니다',message:'WEACT 소식은 공식 페이지에서 확인하세요.',startsAt:null,endsAt:null,imageUrl:'/brand/weact-share.png',buttonLabel:'공식 홈페이지',buttonUrl:'https://weactkorea.org'}];
  render(<PublicPopupDialog popups={demo}/>);
  expect(await screen.findByRole('dialog',{name:'시연용 데모 페이지입니다'})).toBeTruthy();
  const img=document.querySelector('.public-popup__image');
  expect(img).toBeTruthy();
  expect(img?.getAttribute('src')).toBe('/brand/weact-share.png');
  const link=screen.getByRole('link',{name:'공식 홈페이지'});
  expect(link.getAttribute('href')).toBe('https://weactkorea.org');
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');
 });
 it('hides the dismissed popup for the rest of the KST day and remembers that choice',async()=>{render(<PublicPopupDialog popups={popups}/>);await screen.findByRole('dialog');fireEvent.click(screen.getByRole('button',{name:'오늘 하루 보지 않기'}));await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());expect(JSON.parse(localStorage.getItem('weact:public-popup-dismissed')??'{}')).toMatchObject({ids:[popups[0]!.id]});});
 it('can dismiss for this visit without persisting a full day choice',async()=>{render(<PublicPopupDialog popups={popups}/>);await screen.findByRole('dialog');fireEvent.click(screen.getByRole('button',{name:'닫기'}));await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());expect(localStorage.getItem('weact:public-popup-dismissed')).toBeNull();});
});
