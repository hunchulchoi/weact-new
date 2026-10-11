import 'server-only';
import type { CredentialJson, OwnedCredentialAccount } from '../contracts/owned-cms-credentials';
import { CmsSessionError } from '../application/cms-session-resolver';
export function accountUnavailable(): never { throw new CmsSessionError('SOURCE_UNAVAILABLE'); }
function object(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) {
        accountUnavailable();
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Reflect.ownKeys(value).some(key => typeof key !== 'string' || !descriptors[key]!.enumerable || !Object.hasOwn(descriptors[key]!, 'value'))) {
        accountUnavailable();
    }
    return value as Record<string, unknown>;
}
export function credentialText(value: unknown, scalars: number, bytes: number): string {
    if (typeof value !== 'string' || !value || value.length > scalars * 2 || !value.isWellFormed() || [...value].length > scalars || Buffer.byteLength(value) > bytes || /[\u0000-\u001f\u007f]/.test(value)) {
        accountUnavailable();
    }
    return value;
}
function digest(value: unknown): string {
    if (typeof value !== 'string' || value.length !== 71 || !/^sha256:[a-f0-9]{64}$/.test(value)) {
        accountUnavailable();
    }
    return value;
}
function json(value: unknown): CredentialJson {
    let nodes = 0;
    const ancestors = new Set<object>();
    const visit = (raw: unknown, depth: number): CredentialJson => {
        if (++nodes > 10000 || depth > 16)
            accountUnavailable();
        if (raw === null || typeof raw === 'boolean')
            return raw;
        if (typeof raw === 'number') {
            if (!Number.isFinite(raw))
                accountUnavailable();
            return raw;
        }
        if (typeof raw === 'string') {
            if (!raw.isWellFormed() || Buffer.byteLength(raw) > 65536)
                accountUnavailable();
            return raw;
        }
        if (!raw || typeof raw !== 'object' || ancestors.has(raw))
            accountUnavailable();
        ancestors.add(raw);
        let copy: CredentialJson;
        if (Array.isArray(raw)) {
            const descriptors = Object.getOwnPropertyDescriptors(raw);
            if (raw.length > 1000 || Reflect.ownKeys(raw).length !== raw.length + 1)
                accountUnavailable();
            copy = Array.from({ length: raw.length }, (_, i) => { const d = descriptors[String(i)]; if (!d || !Object.hasOwn(d, 'value'))
                accountUnavailable(); return visit(d.value, depth + 1); });
        }
        else {
            const entries = object(raw);
            if (Object.keys(entries).length > 1000)
                accountUnavailable();
            copy = Object.fromEntries(Object.keys(entries).sort().map(key => { if (key === '__proto__' || !key.isWellFormed())
                accountUnavailable(); return [key, visit(entries[key], depth + 1)]; }));
        }
        ancestors.delete(raw);
        return copy;
    };
    const copy = visit(value, 0);
    if (Buffer.byteLength(JSON.stringify(copy)) > 65536)
        accountUnavailable();
    return copy;
}
export function ownedCredentialAccountValue(value: unknown, login: string): OwnedCredentialAccount {
    const row = object(value), keys = ['actorId', 'login', 'passwordHash', 'hashProfile', 'identityVersion', 'disabled', 'roles', 'capabilities', 'policy'];
    if (Reflect.ownKeys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key)))
        accountUnavailable();
    const actorId = credentialText(row.actorId, 128, 512);
    if (credentialText(row.login, 60, 240) !== login || typeof row.passwordHash !== 'string' || !row.passwordHash || row.passwordHash.length > 255 || !/^[\x20-\x7e]+$/.test(row.passwordHash) || !['wordpress-core', 'unsupported'].includes(row.hashProfile as string) || typeof row.disabled !== 'boolean')
        accountUnavailable();
    const rolesRaw = json(row.roles), capsRaw = json(row.capabilities), policyRaw = json(row.policy);
    if (!Array.isArray(rolesRaw) || rolesRaw.length > 100 || rolesRaw.some(role => typeof role !== 'string' || credentialText(role, 128, 512) !== role) || new Set(rolesRaw).size !== rolesRaw.length)
        accountUnavailable();
    if (!capsRaw || Array.isArray(capsRaw) || typeof capsRaw !== 'object' || Object.entries(capsRaw).some(([key, flag]) => credentialText(key, 128, 512) !== key || typeof flag !== 'boolean'))
        accountUnavailable();
    if (policyRaw !== null) {
        if (typeof policyRaw !== 'object' || Array.isArray(policyRaw) || Object.keys(policyRaw).length > 16 || policyRaw.version !== 1)
            accountUnavailable();
        if (Object.hasOwn(policyRaw, 'resources')) {
            const resources = policyRaw.resources;
            if (!resources || typeof resources !== 'object' || Array.isArray(resources) || Object.keys(resources).length > 100)
                accountUnavailable();
            for (const operations of Object.values(resources)) {
                if (!operations || typeof operations !== 'object' || Array.isArray(operations))
                    accountUnavailable();
                for (const op of ['view', 'fullRead', 'create', 'edit', 'delete', 'publish'])
                    if (Object.hasOwn(operations, op) && typeof operations[op] !== 'boolean')
                        accountUnavailable();
            }
        }
        if (Object.hasOwn(policyRaw, 'accounts')) {
            const accounts = policyRaw.accounts;
            if (!accounts || typeof accounts !== 'object' || Array.isArray(accounts))
                accountUnavailable();
            for (const op of ['create', 'delete'])
                if (Object.hasOwn(accounts, op) && typeof accounts[op] !== 'boolean')
                    accountUnavailable();
        }
    }
    return { actorId, login, passwordHash: row.passwordHash, hashProfile: row.hashProfile as OwnedCredentialAccount['hashProfile'], identityVersion: digest(row.identityVersion), disabled: row.disabled, roles: rolesRaw as string[], capabilities: capsRaw as Record<string, boolean>, policy: policyRaw as OwnedCredentialAccount['policy'] };
}
