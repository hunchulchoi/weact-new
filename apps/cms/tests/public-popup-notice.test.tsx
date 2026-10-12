import {afterEach,describe,it,expect,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {PublicPopupNotice} from '../src/components/PublicPopupNotice';
import type {PublicPopupRecord} from '../src/contracts/popups';
const items:PublicPopupRecord[]=[{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',title:'임시 안내',message:'첫 줄\n둘째 줄',startsAt:'2026-10-12T00:00:00Z',endsAt:'2026-10-13T00:00:00Z',buttonLabel:'참여하기',buttonUrl:'/join'}];
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe('public popup notice',()=>{
 it('renders only text and the approved destination in an accessible modal, then closes',async()=>{
  const showModal=vi.fn(function(this:HTMLDialogElement){this.setAttribute('open','');}),close=vi.fn(function(this:HTMLDialogElement){this.removeAttribute('open');});Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:showModal});Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:close});
  render(<PublicPopupNotice items={items}/>);const dialog=screen.getByRole('dialog',{name:'위액트 안내'});await waitFor(()=>expect(showModal).toHaveBeenCalledOnce());
  expect(dialog.textContent).toContain('첫 줄\n둘째 줄');expect(dialog.querySelector('script')).toBeNull();expect(screen.getByRole('link',{name:'참여하기'}).getAttribute('href')).toBe('/join');
  fireEvent.click(screen.getByRole('button',{name:'안내 닫기'}));expect(screen.queryByRole('dialog')).toBeNull();
 });
 it('renders nothing when no active popup exists',()=>{const {container}=render(<PublicPopupNotice items={[]}/>);expect(container.firstChild).toBeNull();});
});
