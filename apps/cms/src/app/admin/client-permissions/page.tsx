import {clientManagementEntry} from '@/server/client-management-entry';
import type {AdminQuery} from '@/server/admin-navigation';
export const dynamic='force-dynamic';
export default function ClientPermissionsPage({searchParams}:{searchParams?:Promise<AdminQuery>}={}){return clientManagementEntry('permissions',searchParams);}
