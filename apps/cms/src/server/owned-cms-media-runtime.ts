import 'server-only';
import { OwnedCmsMediaService } from '../application/owned-cms-media-service';
import { OwnedCmsSessionResolver } from '../application/cms-session-resolver';
import { parseS3ObjectStoreConfig, S3ObjectStore } from '../infrastructure/s3-object-store';
import { OwnedCmsSharpImageProcessor } from '../infrastructure/owned-cms-image-processor';
import { PostgresOwnedCmsMediaRepository, type OwnedCmsMediaSqlPool } from '../infrastructure/postgres-owned-cms-media-repository';
import { cmsPostgresRuntime } from './cms-postgres-runtime';

/** Lazy server-only composition; S3 configuration is validated on first upload. */
export const ownedCmsMediaRuntime = {
  async upload(input: { token: string; draftId: string; mutationId: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; bytes: Uint8Array }) {
    const database = cmsPostgresRuntime();
    const sessions = new OwnedCmsSessionResolver({ sessions: database.sessions, identities: database.identities });
    const service = new OwnedCmsMediaService({
      authority: {
        async authorize(token, _draftId) {
          const proof = await sessions.resolve(token);
          return { actorId: proof.actorId, identityVersion: proof.identityVersion };
        },
      },
      repository: new PostgresOwnedCmsMediaRepository(database.pool as unknown as OwnedCmsMediaSqlPool),
      store: new S3ObjectStore({ config: parseS3ObjectStoreConfig() }),
      processor: new OwnedCmsSharpImageProcessor(),
    });
    return service.upload(input);
  },
  async read(input:{token:string;assetId:string;variant:'card_320'|'card_640'|'detail_960'|'detail_1600';sha256:string}) {
    const database=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:database.sessions,identities:database.identities});
    const service=new OwnedCmsMediaService({
      authority:{async authorize(token){const proof=await sessions.resolve(token);return {actorId:proof.actorId,identityVersion:proof.identityVersion};}},
      repository:new PostgresOwnedCmsMediaRepository(database.pool as unknown as OwnedCmsMediaSqlPool),
      store:new S3ObjectStore({config:parseS3ObjectStoreConfig()}),
      processor:new OwnedCmsSharpImageProcessor(),
    });
    return service.read(input);
  },
  async list(input:{token:string;draftId:string}) {
    const database=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:database.sessions,identities:database.identities});
    const service=new OwnedCmsMediaService({
      authority:{async authorize(token,draftId){const proof=await sessions.resolve(token);return {actorId:proof.actorId,identityVersion:proof.identityVersion};}},
      repository:new PostgresOwnedCmsMediaRepository(database.pool as unknown as OwnedCmsMediaSqlPool),
      store:new S3ObjectStore({config:parseS3ObjectStoreConfig()}),
      processor:new OwnedCmsSharpImageProcessor(),
    });
    return service.list(input);
  },
};
