import 'server-only';
import type { OwnedCredentialAccountRepository } from '../contracts/owned-cms-credentials';
import type { OwnedCredentialVerifier } from '../contracts/owned-cms-session-lifecycle';
import type { OwnedIdentityRepository } from '../contracts/owned-cms-session';
import { CmsSessionError } from './cms-session-resolver';
import { accountUnavailable, credentialText, ownedCredentialAccountValue } from '../infrastructure/owned-cms-account-value';
import { verifyWordPressPassword } from '../infrastructure/wordpress-password-hash';
/** Actual hash verification for explicitly migrated core-hash accounts. No
 * passwords/hashes/role grants are returned, and no migration occurs at login. */
export class OwnedCmsPasswordCredentialVerifier implements OwnedCredentialVerifier {
    constructor(private readonly ports: {
        accounts: OwnedCredentialAccountRepository;
        identities: OwnedIdentityRepository;
    }) { }
    async verify(value: unknown): Promise<{
        actorId: string;
        identityVersion: string;
    } | null> {
        try {
            let login: string, password: string;
            try {
                if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== 2)
                    return null;
                const descriptors = Object.getOwnPropertyDescriptors(value);
                for (const key of ['login', 'password'])
                    if (!descriptors[key] || !descriptors[key]!.enumerable || !Object.hasOwn(descriptors[key]!, 'value'))
                        return null;
                login = credentialText(descriptors.login!.value, 60, 240);
                password = descriptors.password!.value;
                if (typeof password !== 'string' || !password || password.length > 4096 || !password.isWellFormed() || Buffer.byteLength(password) > 4096)
                    return null;
            }
            catch {
                return null;
            }
            const read = async () => {
                const raw = await this.ports.accounts.read(login);
                return raw === null ? null : ownedCredentialAccountValue(raw, login);
            };
            const before = await read();
            if (!before || before.disabled || before.capabilities.read !== true || before.hashProfile !== 'wordpress-core')
                return null;
            const current = async () => {
                const identity = await this.ports.identities.read(before.actorId);
                if (identity === null)
                    return false;
                if (!identity || typeof identity !== 'object' || Object.getPrototypeOf(identity) !== Object.prototype || Reflect.ownKeys(identity).length !== 3)
                    accountUnavailable();
                const d = Object.getOwnPropertyDescriptors(identity);
                for (const key of ['actorId', 'identityVersion', 'disabled'])
                    if (!d[key] || !d[key]!.enumerable || !Object.hasOwn(d[key]!, 'value'))
                        accountUnavailable();
                if (credentialText(identity.actorId, 128, 512) !== before.actorId || typeof identity.identityVersion !== 'string' || identity.identityVersion.length !== 71 || !/^sha256:[a-f0-9]{64}$/.test(identity.identityVersion) || typeof identity.disabled !== 'boolean')
                    accountUnavailable();
                return !identity.disabled && identity.identityVersion === before.identityVersion;
            };
            if (!await current() || !await verifyWordPressPassword(password, before.passwordHash))
                return null;
            const after = await read();
            if (!after || JSON.stringify(before) !== JSON.stringify(after) || !await current())
                return null;
            return { actorId: before.actorId, identityVersion: before.identityVersion };
        }
        catch (error) {
            if (error instanceof CmsSessionError)
                throw error;
            accountUnavailable();
        }
    }
}
