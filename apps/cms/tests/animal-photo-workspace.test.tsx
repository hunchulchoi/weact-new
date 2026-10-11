import {afterEach,describe,expect,it,vi} from 'vitest';
import {fireEvent,render,screen} from '@testing-library/react';
import {AnimalWorkspace} from '../src/components/AnimalWorkspace';
import type {DomainAnimalDetail} from '../src/contracts/domain-animals';

const id='12345678-1234-4234-8234-123456789012';
const detail:DomainAnimalDetail={id,version:7,name:'하늘',species:'dog',sex:'female',protection:'in_care',adoption:'available',application:'open',publication:'draft',isPublic:false,publicTab:null,updatedAt:'2026-10-10T06:00:00Z',canEdit:false,notes:{breed:null,size:null,birthDate:null,rescueDate:null,rescueLocation:null,rescueProject:null,health:'비공개 건강 기록',personality:null,care:null,rescueBackground:null}};
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
const setup=()=>render(<AnimalWorkspace actorLabel="담당자" initialPage={{items:[{...detail,canEdit:false}],total:1,offset:0,limit:24,hasMore:false}}/>);

describe('native animal photo workspace authority fence',()=>{
 it.each([401,403] as const)('clears private detail/list/history when native photo metadata authority is denied (%s)',async status=>{
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('/photos?')?Response.json({error:{code:'AUTH_REQUIRED'}},{status}):Response.json(detail)));
  setup();fireEvent.click(screen.getByRole('button',{name:'하늘 상세 보기'}));await screen.findByRole('heading',{name:'하늘'});fireEvent.click(screen.getByRole('button',{name:'사진 불러오기'}));
  await screen.findByRole('alert');expect(screen.queryByText('하늘')).toBeNull();expect(screen.queryByText('비공개 건강 기록')).toBeNull();expect(screen.queryByRole('region',{name:'상태 변경 이력'})).toBeNull();
  expect(screen.getByRole('alert').textContent).toBe(status===401?'로그인이 필요합니다.':'개체 자료를 열람할 권한이 없습니다.');
 });
});
