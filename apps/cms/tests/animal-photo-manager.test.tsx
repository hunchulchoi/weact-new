import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {useState} from 'react';
import {AnimalPhotoManager} from '@/components/AnimalPhotoManager';
import {animalPhotosValue} from '@/lib/animal-photo-input';
import {PostgresOwnedAnimalRepository} from '@/infrastructure/postgres-owned-animal-repository';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',sha='c'.repeat(64),photo=(id:string)=>`/api/cms/animal-media/${id}?variant=detail_960&sha=${sha}`;
describe('animal photo management',()=>{
 it('uploads separately from the editor and supports representative selection, order and removal',async()=>{
  const ensure=vi.fn(async()=>id);vi.stubGlobal('fetch',vi.fn(async()=>Response.json({assetId:other,variants:{detail_960:{sha256:sha}}},{status:201})));
  function Workspace(){const [photos,setPhotos]=useState([photo(id)]);return <AnimalPhotoManager photos={photos} animalId={null} disabled={false} onChange={setPhotos} onEnsureSaved={ensure} onBusyChange={()=>{}}/>;}
  render(<Workspace/>);await userEvent.upload(screen.getByLabelText('개체 사진 추가'),new File([new Uint8Array(12)],'photo.png',{type:'image/png'}));await waitFor(()=>expect(screen.getAllByRole('img')).toHaveLength(2));expect(ensure).toHaveBeenCalledOnce();
  fireEvent.click(screen.getAllByRole('button',{name:'대표사진으로'})[1]);expect(screen.getAllByRole('img')[0].getAttribute('src')).toBe(photo(other));
  fireEvent.click(screen.getByRole('button',{name:'사진 1 뒤로'}));expect(screen.getAllByRole('img')[0].getAttribute('src')).toBe(photo(id));
  fireEvent.click(screen.getByRole('button',{name:'사진 1 삭제'}));expect(screen.getAllByRole('img')).toHaveLength(1);expect(screen.getAllByRole('img')[0].getAttribute('src')).toBe(photo(other));
 });
 it('rejects external URLs, duplicate photos and too many photos at the input boundary',()=>{
  expect(()=>animalPhotosValue(['https://evil.test/photo'])).toThrow();expect(()=>animalPhotosValue([photo(id),photo(id)])).toThrow();expect(()=>animalPhotosValue(Array(41).fill(photo(id)))).toThrow();expect(animalPhotosValue([photo(id)])).toEqual([photo(id)]);
 });
 it('rejects another animal photo before saving and verifies the owning actor without manifest row locks',async()=>{
  const query=vi.fn(async(sql:string)=>({rows:[],rowCount:0})),release=vi.fn(),repository=new PostgresOwnedAnimalRepository({connect:async()=>({query,release})});
  await expect(repository.save('admin',{id,version:1,mutationId:id,name:'나무',species:'dog',description:'기록',photos:[photo(other)]},'2026-10-13T00:00:00Z')).rejects.toMatchObject({code:'FORBIDDEN'});
  const call=query.mock.calls.find(([sql])=>sql.includes('cms_animal_media_assets'))!;expect(call[0]).toContain('p.author_id=$3');expect(call[0]).not.toContain('FOR SHARE');expect(query.mock.calls.some(([sql])=>sql.startsWith('UPDATE'))).toBe(false);expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
 });
});
