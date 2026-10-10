'use client';
import { useRef, useState } from 'react';
import type { CmsFilters, CmsResource, EditorDocument, EditorSaveInput } from '@/contracts/cms';
import { WorkspaceShell } from './workspace-shell';
import { WorkspacePanel } from './workspace-panel';
import { ContentGrid } from './content-grid';
import { BlogEditor } from './blog-editor';
import { filterDocuments, savePrototype } from '@/lib/prototype-store';

export function PrototypeWorkspace({ resources, documents }: { resources: CmsResource[]; documents: EditorDocument[] }) {
  const store = useRef(documents);
  const [docs, setDocs] = useState(documents);
  const [resourceId, setResourceId] = useState('stories.rescue');
  const [editing, setEditing] = useState<string | null>(null);
  const [filters, setFilters] = useState<CmsFilters>({ q: '', status: 'all', sort: 'modified_desc' });
  const [page, setPage] = useState(1);
  const resource = resources.find(r => r.id === resourceId)!;
  const document = docs.find(d => d.id === editing);
  const leave = () => !editing || window.confirm('목록으로 이동할까요? 저장하지 않은 예시 편집은 사라집니다.');
  const select = (id: string) => { if (!leave()) return; setResourceId(id); setEditing(null); setPage(1); setFilters({ q: '', status: 'all', sort: 'modified_desc' }); };
  const save = async (input: EditorSaveInput) => {
    const old = store.current.find(d => d.id === input.id);
    if (!old) throw new Error('예시 글을 찾을 수 없습니다.');
    const updated = savePrototype(old, input);
    store.current = store.current.map(d => d.id === input.id ? updated : d);
    setDocs(store.current);
    return updated;
  };
  const create = () => {
    const base = docs.find(d => d.resource === resourceId);
    if (!base) return;
    const next = { ...base, id: `prototype:${crypto.randomUUID()}`, title: '', html: '<p></p>', status: 'draft' as const, version: 'fixture:1', compatibility: { editable: true, warnings: [] } };
    store.current = [...store.current, next]; setDocs(store.current); setEditing(next.id);
  };
  return <>
    <p className="prototype-note" role="status">화면 검토용 예시입니다. 실제 자료는 연결되지 않았습니다. 저장은 이 탭에서만 유지되며 새로고침하면 초기화됩니다.</p>
    <WorkspaceShell resources={resources} selectedResourceId={resourceId} onSelect={select} actorLabel="화면 검토">
      {document ? <div className="prototype-editor">
        <button className="button" type="button" onClick={() => { if (leave()) setEditing(null); }}>목록으로</button>
        <BlogEditor key={document.id} initialDocument={document} allowPublish={true} onSave={save} />
      </div> : <WorkspacePanel resource={resource}>
        <ContentGrid resource={resource} result={filterDocuments(docs, resourceId, filters, page)} loading={false} error={null}
          filters={filters} onFiltersChange={f => { setFilters(f); setPage(1); }} onPageChange={setPage} onRetry={() => {}}
          onEdit={setEditing} onCreate={create} />
      </WorkspacePanel>}
    </WorkspaceShell>
  </>;
}
