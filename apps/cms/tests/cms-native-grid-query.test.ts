import {expect,it} from 'vitest';
import {cmsNativeGridQuery,cmsNativeGridRows} from '@/lib/cms-native-grid-query';
const query=(s:string)=>cmsNativeGridQuery(new URLSearchParams(s));
const items=[{id:'b',title:'보리 행사',message:'산책',publication:'enabled',updatedAt:'2026-10-01T00:00:00Z',startsAt:null},{id:'a',title:'나무 행사',message:'산책',publication:'draft',updatedAt:'2026-10-02T00:00:00Z',startsAt:'2026-10-03T00:00:00Z'}];
it('filters the complete authorized server list before applying deterministic sorting',()=>{expect(cmsNativeGridRows(items,query('resource=popups&q=산책&status=draft&sort=title_desc')).map(i=>i.id)).toEqual(['a']);expect(cmsNativeGridRows(items,query('resource=popups&sort=updated_desc')).map(i=>i.id)).toEqual(['a','b']);expect(items.map(i=>i.id)).toEqual(['b','a']);});
it('keeps undated records last for both start directions',()=>{for(const sort of ['start_asc','start_desc'])expect(cmsNativeGridRows(items,query('resource=schedules&sort='+sort)).map(i=>i.id)).toEqual(['a','b']);});
it.each(['resource=popups&sort=title;DROP','resource=popups&q=a&q=b','resource=popups&actor=someone','resource=animal_drafts&sort=start_asc','resource=story_drafts&status=enabled','resource=unknown','resource=popups&q=%00'])('rejects invalid query %s',s=>expect(()=>query(s)).toThrow());

it.each(['resource=popups&page=0','resource=popups&page=-1','resource=popups&page=01','resource=popups&perPage=51','resource=popups&page=3&page=4'])('rejects invalid pagination %s',s=>expect(()=>query(s)).toThrow());
