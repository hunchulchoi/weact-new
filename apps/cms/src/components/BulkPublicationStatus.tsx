'use client';
import type {BulkPublicationIntent,BulkPublicationResult} from '@/contracts/cms-bulk-publication';
import './BulkPublicationStatus.css';

const failures:Record<string,string>={CONFLICT:'자료가 변경되었습니다. 새 목록에서 다시 선택해 주세요.',AUTH_REQUIRED:'로그인이 필요합니다.',FORBIDDEN:'현재 작업 권한이 없습니다.',WRITE_DISABLED:'현재 상태 변경을 사용할 수 없습니다.',NOT_FOUND:'글을 찾을 수 없습니다.'};
export function BulkPublicationStatus({intent,snapshot,busy,onRetry,onDismiss}:{intent:BulkPublicationIntent;snapshot:BulkPublicationResult;busy:boolean;onRetry:(id:string)=>void;onDismiss:()=>void}){
 const labels={pending:'대기 중',running:'처리 중',succeeded:intent==='publish'?'공개 완료':'숨김 완료',failed:'처리 실패',skipped:'미실행',uncertain:'결과 확인 필요'};
 return <section className="bulk-publication-status" aria-label="일괄 처리 결과" aria-busy={busy}>
  <h2>{intent==='publish'?'일괄 공개':'일괄 숨김'} 처리 결과</h2>
  <p role="status" aria-live="polite">완료 {snapshot.rows.filter(row=>row.state==='succeeded').length} / 전체 {snapshot.rows.length}</p>
  <p>글마다 별도로 처리합니다. 응답을 확인하지 못한 글은 같은 요청으로 다시 확인할 수 있습니다.</p>
  {snapshot.halted&&<p role="alert">작업을 중단했습니다. 남은 글은 처리하지 않았습니다.</p>}
  <ul>{snapshot.rows.map(row=><li key={row.target.id}><strong>{row.target.title}</strong><span>{labels[row.state]}</span>
   {row.state==='running'&&<span className="bulk-publication-status__spinner" aria-hidden="true"/>}
   {row.state==='failed'&&<p>{failures[row.errorCode??'']??'요청을 처리하지 못했습니다. 새 목록에서 자료를 확인해 주세요.'}</p>}
   {row.state==='uncertain'&&!snapshot.halted&&<button type="button" className="button" disabled={busy} onClick={()=>{if(!busy)onRetry(row.target.id);}}>같은 요청 다시 확인</button>}
  </li>)}</ul>
  <button type="button" className="button" disabled={busy} onClick={()=>{if(!busy)onDismiss();}}>결과 닫기</button>
 </section>;
}
