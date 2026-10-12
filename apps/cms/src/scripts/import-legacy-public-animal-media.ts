import { lstat, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Pool } from 'pg';
import {
  parseLegacyAnimalMediaBatch,
  PostgresLegacyAnimalMediaImporter,
} from '../infrastructure/postgres-legacy-animal-media';
import { parseCmsPostgresConfig } from '../infrastructure/postgres-runtime';

const MAX_IMPORT_BYTES = 32 * 1024 * 1024;
type ImportPool = { connect: () => Promise<unknown>; end: () => Promise<void> };
type Options = {
  file: string;
  dryRun?: boolean;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  openPool?: (connectionString: string) => ImportPool;
};

/** Imports a reviewed offline animal media mapping manifest into the isolated public animal media read model. */
export async function runLegacyPublicAnimalMediaImport(
  options: Options
): Promise<{ inserted: number; replayed: number; published: number; records: number; dryRun?: boolean }> {
  let bytes: Buffer;
  try {
    const info = await lstat(options.file);
    if (info.isSymbolicLink() || !info.isFile() || info.size < 1 || info.size > MAX_IMPORT_BYTES) {
      throw new Error();
    }
    bytes = await readFile(options.file);
  } catch {
    throw new Error('Legacy public animal media manifest is unavailable or outside size limits');
  }

  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new Error('Legacy public animal media manifest must be strict UTF-8 JSON');
  }

  parseLegacyAnimalMediaBatch(input);
  const config = parseCmsPostgresConfig(options.env ?? process.env);
  const open =
    options.openPool ?? ((connectionString: string) => new Pool({ connectionString }) as unknown as ImportPool);
  const pool = open(config.connectionString);
  try {
    const result = await new PostgresLegacyAnimalMediaImporter(pool as never).import(input, {
      dryRun: options.dryRun,
    });
    return {
      inserted: result.inserted,
      replayed: result.replayed,
      published: result.published,
      records: result.total,
      dryRun: options.dryRun,
    };
  } finally {
    await pool.end();
  }
}

async function cli(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const fileArg = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!fileArg) {
    process.stderr.write(
      'Usage: npm run import:legacy-public-animal-media -- [--dry-run] <reviewed-media-manifest.json>\n'
    );
    process.exitCode = 2;
    return;
  }
  try {
    process.stdout.write(
      JSON.stringify(await runLegacyPublicAnimalMediaImport({ file: fileArg, dryRun })) + '\n'
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Legacy public animal media import failed: ${msg}\n`);
    process.exitCode = 1;
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  (typeof require !== 'undefined' && require.main === module ||
    (typeof import.meta !== 'undefined' && import.meta.url && import.meta.url === pathToFileURL(process.argv[1]!).href));

if (isMain) void cli();
