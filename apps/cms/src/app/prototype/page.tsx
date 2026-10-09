import { notFound } from 'next/navigation';
import { prototypeDocuments, prototypeEnabled, prototypeResources } from '@/server/prototype';
import { PrototypeWorkspace } from '@/components/prototype-workspace';
export const dynamic = 'force-dynamic';
export default function PrototypePage() {
  if (!prototypeEnabled()) notFound();
  return <div id="main"><PrototypeWorkspace resources={prototypeResources()} documents={prototypeDocuments()} /></div>;
}
