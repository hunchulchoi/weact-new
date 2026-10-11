import 'server-only';
import type { OwnedCredentialAccount, OwnedCredentialAccountRepository } from '../contracts/owned-cms-credentials';
import type { SessionSqlClient } from './postgres-session-repository';
import { accountUnavailable, credentialText, ownedCredentialAccountValue } from './owned-cms-account-value';
const SQL = 'SELECT a.actor_id,a.login,a.password_hash,a.hash_profile,i.identity_version,i.disabled,a.roles,a.capabilities,a.cms_policy FROM weact_cms.cms_owned_accounts a JOIN weact_cms.cms_owned_identities i ON i.actor_id = a.actor_id WHERE a.login = $1 COLLATE "C" LIMIT 2';
/** Trusted injected query client; no connection/config/write or account import.
 * Private hash-bearing rows must remain internal to the credential verifier. */
export class PostgresOwnedCredentialAccountRepository implements OwnedCredentialAccountRepository {
    constructor(private readonly client: SessionSqlClient) { }
    async read(input: string): Promise<OwnedCredentialAccount | null> {
        try {
            const login = credentialText(input, 60, 240), result = await this.client.query(SQL, [login]);
            if (!result || typeof result !== 'object' || !Object.hasOwn(result, 'rows') || !Object.hasOwn(result, 'rowCount') || !Array.isArray(result.rows) || !Number.isInteger(result.rowCount) || result.rowCount !== result.rows.length || result.rows.length > 1)
                accountUnavailable();
            if (result.rows.length === 0)
                return null;
            const row = result.rows[0];
            const keys = ['actor_id', 'login', 'password_hash', 'hash_profile', 'identity_version', 'disabled', 'roles', 'capabilities', 'cms_policy'];
            if (!row || typeof row !== 'object' || Object.getPrototypeOf(row) !== Object.prototype || Reflect.ownKeys(row).length !== keys.length)
                accountUnavailable();
            const descriptors = Object.getOwnPropertyDescriptors(row);
            for (const key of keys)
                if (!descriptors[key] || !descriptors[key]!.enumerable || !Object.hasOwn(descriptors[key]!, 'value'))
                    accountUnavailable();
            return ownedCredentialAccountValue({ actorId: row.actor_id, login: row.login, passwordHash: row.password_hash, hashProfile: row.hash_profile, identityVersion: row.identity_version, disabled: row.disabled, roles: row.roles, capabilities: row.capabilities, policy: row.cms_policy }, login);
        }
        catch {
            accountUnavailable();
        }
    }
}
