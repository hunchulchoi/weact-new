import {clientManagementEntry} from '@/server/client-management-entry';
export const dynamic='force-dynamic';
export default async function ClientAccountsPage(props:{searchParams?:Promise<Record<string,string|string[]|undefined>>}={}){return await clientManagementEntry('accounts',props.searchParams);}
