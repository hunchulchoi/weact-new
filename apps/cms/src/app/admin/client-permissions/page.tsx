import {clientManagementEntry} from '@/server/client-management-entry';
export const dynamic='force-dynamic';
export default async function ClientPermissionsPage(props:{searchParams?:Promise<Record<string,string|string[]|undefined>>}={}){return await clientManagementEntry('permissions',props.searchParams);}
