import {createOwnedCmsReadyHandler} from '@/server/owned-cms-ready-http';
import {ownedCmsReadinessRuntime} from '@/server/owned-cms-readiness-runtime';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const GET=createOwnedCmsReadyHandler({probe:()=>ownedCmsReadinessRuntime.probe()});
