import {cmsPostgresRuntime} from '@/server/cms-postgres-runtime';
import {legacyArticleRedirect} from '@/server/legacy-article-redirect';

export const dynamic='force-dynamic';
export async function GET(request:Request){return legacyArticleRedirect(request,(sql,values)=>cmsPostgresRuntime().pool.query(sql,[...values]));}
