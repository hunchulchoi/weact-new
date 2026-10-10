import {clientManagementEntry} from '@/server/client-management-entry';
import type {AdminQuery} from '@/server/admin-navigation';
export const dynamic='force-dynamic';
export default function ClientAccountsPage({searchParams}:{searchParams?:Promise<AdminQuery>}={}){return clientManagementEntry('accounts',searchParams);}
