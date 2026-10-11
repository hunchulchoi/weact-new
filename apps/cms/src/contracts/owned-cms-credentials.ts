/** Migrated private account state. No role/capability is inferred from a label. */
export type CredentialJson = null | boolean | number | string | CredentialJson[] | {
    [key: string]: CredentialJson;
};
export type OwnedCredentialAccount = {
    actorId: string;
    login: string;
    passwordHash: string;
    hashProfile: 'wordpress-core' | 'unsupported';
    identityVersion: string;
    disabled: boolean;
    roles: string[];
    capabilities: Record<string, boolean>;
    policy: {
        [key: string]: CredentialJson;
    } | null;
};
export interface OwnedCredentialAccountRepository {
    /** Current single exact login/account/identity receipt. Missing => null;
     * duplicate/invalid/failed query => throw. Password hash is private, never a DTO.
     * Hash/role/capability/policy changes must also rotate current identityVersion. */
    read(login: string): Promise<OwnedCredentialAccount | null>;
}
export type OwnedPasswordCredential = {
    login: string;
    password: string;
};
