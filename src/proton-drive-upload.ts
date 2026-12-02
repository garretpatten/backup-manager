import { createBackupContext, resolveModuleRoot } from './backup-context.js';
import { resolveLocalExportsRoot } from './export-dir.js';
import { FileLogger } from './logger.js';
import { BackupContext, CommandResult, Logger } from './types.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatRunTimestamp } from './utils.js';

export const PROTON_DRIVE_BIN_ENV = 'PROTON_DRIVE_BIN';
export const PROTON_DRIVE_EXPORTS_DIR_ENV = 'PROTON_DRIVE_EXPORTS_DIR';
export const DEFAULT_PROTON_DRIVE_BIN = 'proton-drive';
export const DEFAULT_PROTON_DRIVE_EXPORTS_DIR = '/my-files/Exports';
export const PROTON_DRIVE_DOWNLOAD_URL = 'https://proton.me/download/drive/cli';

/**
 * Files-per-invocation cap for the upload CLI. The official CLI accepts
 * several source paths per call, but argv length limits vary by platform
 * and kernel; chunking keeps a large backlog from tripping `E2BIG` while
 * still batching far more than a daily run produces.
 */
const DEFAULT_MAX_FILES_PER_COMMAND = 32;

/** Filename prefixes of the export archives that are uploaded, with `.zip`. */
const UPLOAD_ARCHIVE_PREFIXES = [
  'Code-Export_',
  'Notion-Export_',
  'Obsidian-Notes_',
  'Google-Calendar-Export_',
  'Google-Tasks-Export_',
  'Google-Contacts-Export_',
  'Spotify-Export_',
  'Todoist-Export_',
];

export interface ProtonDriveUploadConfig {
  homeDir: string;
  logDir: string;
  /** Proton Drive CLI binary (default: `proton-drive` on PATH). */
  binary?: string;
  /** Remote destination directory (default: `/my-files/Exports`). */
  remoteDir?: string;
  /**
   * Cap on how many files a single CLI invocation uploads; larger
   * discoveries are chunked into consecutive invocations.
   */
  maxFilesPerCommand?: number;
}

/**
 * Uploads export archives to Proton Drive via the official Proton Drive CLI
 * (an external, user-installed binary, like `git` or `zip`). Discovery scans
 * the local export root (`~/Exports` or `EXPORTS_DIR`) for every dated
 * `Exports_*` directory and collects the known archive zips; the upload is
 * idempotent because the CLI runs with `--file-conflict-strategy skip`, so
 * already-uploaded files are cheap no-ops on re-runs. Local exports stay
 * untouched — this module is additive, never a relocation.
 */
export class ProtonDriveUpload {
  constructor(private readonly context: BackupContext) {}

  async run(config: ProtonDriveUploadConfig): Promise<void> {
    const binary = config.binary || DEFAULT_PROTON_DRIVE_BIN;
    const remoteDir = config.remoteDir || DEFAULT_PROTON_DRIVE_EXPORTS_DIR;
    const runTs = formatRunTimestamp(this.context.dateProvider.now());
    const logFile = path.join(config.logDir, `proton-drive-upload-${runTs}.log`);
    const errorLogFile = path.join(config.logDir, `proton-drive-errors-${runTs}.log`);

    await this.context.fs.mkdir(config.logDir, { recursive: true });
    const logger = new FileLogger(this.context.logger, this.context.fs, logFile, errorLogFile);

    logger.info('Starting Proton Drive upload');
    logger.info(`Binary: ${binary}`);
    logger.info(`Remote directory: ${remoteDir}`);
    logger.info(`Log: ${logFile}`);

    await this.checkCli(binary, logger);

    const exportsRoot = resolveLocalExportsRoot(config.homeDir, this.context.env);
    const files = await this.discoverFiles(exportsRoot, logger);
    if (files.length === 0) {
      logger.warn(`No matching export files found in ${exportsRoot}`);
      return;
    }
    logger.info(`Discovered ${files.length} export file(s) to sync`);

    const chunkSize = config.maxFilesPerCommand ?? DEFAULT_MAX_FILES_PER_COMMAND;
    await this.ensureRemoteDir(binary, remoteDir, logger);
    await this.uploadAll(binary, remoteDir, files, chunkSize, logger);

    logger.success(
      `Proton Drive upload completed: ${files.length} file(s) in sync at ${remoteDir}`,
    );
  }

  /**
   * Confirms the CLI binary is present and runnable before any upload is
   * attempted, so a missing install fails with actionable instructions
   * instead of a confusing spawn error mid-upload.
   */
  private async checkCli(binary: string, logger: Logger): Promise<void> {
    logger.info('Checking Proton Drive CLI...');
    let version: CommandResult;
    try {
      version = await this.context.runner.run(binary, ['version']);
    } catch (error) {
      // A missing binary surfaces as a spawn error (ENOENT), not an exit code.
      logger.fatal(
        `Proton Drive CLI not usable: "${binary}" could not be executed (${String(error)}). ` +
          `Install the official CLI from ${PROTON_DRIVE_DOWNLOAD_URL} and put it on PATH ` +
          `(or set ${PROTON_DRIVE_BIN_ENV}), then sign in once with "${binary} auth login".`,
      );
    }
    if (version.exitCode !== 0) {
      logger.fatal(
        `Proton Drive CLI not usable: "${binary} version" failed (exit ${version.exitCode}). ` +
          `Install the official CLI from ${PROTON_DRIVE_DOWNLOAD_URL} and put it on PATH ` +
          `(or set ${PROTON_DRIVE_BIN_ENV}), then sign in once with "${binary} auth login".`,
      );
    }
    logger.success('Proton Drive CLI found');
  }

  /**
   * Confirms the destination folder exists in Proton Drive before uploading
   * (the CLI does not auto-create a missing upload parent). Probes it with
   * `filesystem info` and creates it via `filesystem create-folder` when
   * missing, so a fresh account works without a manual web-app step. An
   * auth failure surfaces from either command and is reported by the
   * upload's error handling.
   */
  private async ensureRemoteDir(binary: string, remoteDir: string, logger: Logger): Promise<void> {
    logger.info(`Checking remote directory: ${remoteDir}`);
    const info = await this.context.runner.run(binary, ['filesystem', 'info', remoteDir]);
    if (info.exitCode === 0) {
      return;
    }
    const parent = path.posix.dirname(remoteDir);
    const name = path.posix.basename(remoteDir);
    logger.info(`Remote directory missing; creating: ${remoteDir}`);
    const created = await this.context.runner.run(binary, [
      'filesystem',
      'create-folder',
      parent,
      name,
    ]);
    if (created.exitCode !== 0) {
      const detail = created.stderr || created.stdout || `exit code ${created.exitCode}`;
      const hint = isAuthFailure(detail)
        ? ` The CLI session may be signed out; run "${binary} auth login" once interactively.`
        : '';
      logger.fatal(`Failed to create remote directory ${remoteDir}: ${detail}.${hint}`);
    }
  }

  /**
   * Collects the known archive zips from every dated `Exports_*` directory
   * under the export root. Only files are considered — notably the
   * `Code-Export_YYYY-MM-DD/` unpacked directory and `manifest.sha256` are
   * never matched — and the result is sorted and de-duplicated for stable,
   * reproducible upload order.
   */
  private async discoverFiles(exportsRoot: string, logger: Logger): Promise<string[]> {
    const found = new Set<string>();
    const rootEntries = await this.context.fs.readdir(exportsRoot).catch(() => [] as string[]);
    for (const entry of rootEntries) {
      if (!entry.startsWith('Exports_')) continue;
      const dirPath = path.join(exportsRoot, entry);
      const dirStats = await this.context.fs.stat(dirPath).catch(() => null);
      if (!dirStats?.isDirectory()) continue;
      const children = await this.context.fs.readdir(dirPath).catch(() => [] as string[]);
      for (const child of children) {
        if (!matchesUploadPattern(child)) continue;
        const childPath = path.join(dirPath, child);
        const childStats = await this.context.fs.stat(childPath).catch(() => null);
        if (childStats?.isFile()) {
          found.add(childPath);
          logger.info(`Discovered export file: ${childPath}`);
        }
      }
    }
    return [...found].sort();
  }

  /**
   * Uploads the discovered files in chunks of at most `chunkSize` paths per
   * CLI invocation. The shipped CLI takes several local paths followed by
   * the destination parent and skips conflicts via
   * `--file-conflict-strategy skip` (files with identical content are
   * skipped automatically), which makes re-runs idempotent. A failed chunk
   * is logged and the remaining chunks still upload — one bad file must not
   * starve the rest of the cloud copy — and any failure ultimately throws
   * so the step (and the orchestrated run) exits non-zero.
   */
  private async uploadAll(
    binary: string,
    remoteDir: string,
    files: string[],
    chunkSize: number,
    logger: Logger,
  ): Promise<void> {
    const failures: string[] = [];
    for (let start = 0; start < files.length; start += chunkSize) {
      const chunk = files.slice(start, start + chunkSize);
      const result = await this.context.runner.run(binary, [
        'filesystem',
        'upload',
        ...chunk,
        remoteDir,
        '--file-conflict-strategy',
        'skip',
      ]);
      if (result.exitCode !== 0) {
        const detail = result.stderr || result.stdout || `exit code ${result.exitCode}`;
        logger.error(`Upload failed for ${chunk.length} file(s): ${detail}`);
        failures.push(detail);
        continue;
      }
      logger.info(`Uploaded ${chunk.length} file(s) to ${remoteDir}`);
      if (result.stdout) {
        logger.info(result.stdout);
      }
    }

    if (failures.length > 0) {
      const combined = failures.join(' ');
      const hint = isAuthFailure(combined)
        ? ` The CLI session may be signed out; run "${binary} auth login" once interactively.`
        : '';
      logger.fatal(
        `Proton Drive upload failed for ${failures.length} of ` +
          `${Math.ceil(files.length / chunkSize)} upload invocation(s).${hint}`,
      );
    }
  }
}

/** Matches the uploadable archive zips by their filename prefixes. */
export function matchesUploadPattern(name: string): boolean {
  return UPLOAD_ARCHIVE_PREFIXES.some((prefix) => name.startsWith(prefix) && name.endsWith('.zip'));
}

/**
 * Recognizes the CLI's session/auth errors so the failure message can point
 * at the one-time `auth login` instead of generic troubleshooting.
 */
function isAuthFailure(text: string): boolean {
  return /auth|login|credential|secret|password|session/i.test(text);
}

async function main(): Promise<void> {
  const { context } = await createBackupContext();

  const config: ProtonDriveUploadConfig = {
    homeDir: process.env.HOME || process.env.USERPROFILE || '.',
    logDir: path.join(resolveModuleRoot(), 'logs'),
  };

  await new ProtonDriveUpload(context).run(config);
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

export { main };
