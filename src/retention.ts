import { createBackupContext, resolveModuleRoot } from './backup-context.js';
import { formatExportDirName, resolveLocalExportsRoot } from './export-dir.js';
import { numEnv } from './env.js';
import { FileLogger } from './logger.js';
import { BackupContext, Logger } from './types.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatRunTimestamp } from './utils.js';

export const EXPORT_RETENTION_DAYS_ENV = 'EXPORT_RETENTION_DAYS';
export const LOG_RETENTION_DAYS_ENV = 'LOG_RETENTION_DAYS';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const EXPORT_DIR_DATE_PATTERN = /^Exports_(\d{4})-(\d{2})-(\d{2})$/;
const TIMESTAMPED_LOG_PATTERN = /^(.+)-(\d{8})-(\d{6})\.log$/;

export interface RetentionConfig {
  homeDir: string;
  logDir: string;
  /**
   * Age in days beyond which dated `Exports_*` directories under the local
   * export root are deleted. Missing, zero, negative, or invalid values
   * disable export pruning entirely.
   */
  exportRetentionDays?: number;
  /**
   * Age in days beyond which timestamped `logs/*.log` files are deleted.
   * Missing, zero, negative, or invalid values disable log pruning
   * entirely.
   */
  logRetentionDays?: number;
}

/**
 * Builds a local-midnight Date from calendar parts, rejecting values that
 * do not name a real calendar date (a `new Date` rollover such as
 * 2026-02-30 would otherwise silently date-shift the entry).
 */
function parseDateParts(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

/**
 * Parses the date embedded in a dated export directory name
 * (`Exports_YYYY-MM-DD`). Returns null when the name does not carry a
 * real calendar date, so such entries are never pruned.
 */
export function parseExportDirDate(name: string): Date | null {
  const match = name.match(EXPORT_DIR_DATE_PATTERN);
  if (!match) {
    return null;
  }
  return parseDateParts(Number(match[1]), Number(match[2]), Number(match[3]));
}

/**
 * Parses the date embedded in a timestamped log file name
 * (`*-YYYYMMDD-HHMMSS.log`). Returns null when the name is not a
 * timestamped log or its date part is not a real calendar date, so such
 * files are never pruned.
 */
export function parseLogFileNameDate(name: string): Date | null {
  const match = name.match(TIMESTAMPED_LOG_PATTERN);
  if (!match) {
    return null;
  }
  const stamp = match[2];
  return parseDateParts(
    Number(stamp.slice(0, 4)),
    Number(stamp.slice(4, 6)),
    Number(stamp.slice(6, 8)),
  );
}

function ageInDays(entryDate: Date, now: Date): number {
  return (now.getTime() - entryDate.getTime()) / MS_PER_DAY;
}

function isSameCalendarDate(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function pluralDirs(count: number): string {
  return count === 1 ? 'directory' : 'directories';
}

/**
 * Opt-in, **local-only** retention for backup outputs. When enabled, it
 * prunes two things and only two things: dated `Exports_*` directories
 * under the local export root (`~/Exports` or `EXPORTS_DIR`) whose name
 * date is older than `EXPORT_RETENTION_DAYS`, and timestamped
 * `logs/*.log` files whose name date is older than `LOG_RETENTION_DAYS`.
 * An entry's age comes from its name, never from filesystem timestamps,
 * so copies and restores cannot reset it.
 *
 * Safety contract:
 *
 * - Deletion never reaches beyond the local disk. No delete command is
 *   ever issued to the Proton Drive CLI, and the external drive copy is
 *   never even probed — this module resolves only the local exports root
 *   and the module's own `logs/` directory.
 * - The current run's dated directory and today's log files are always
 *   kept, even when a window is active.
 * - Entries without a parsable date in their name (`backups.lock`,
 *   `cron.log`, `backups-last-run.json`, a stray `Exports_partial`) are
 *   never pruned.
 * - A missing, zero, negative, or invalid setting disables that area's
 *   pruning entirely, preserving the default keep-everything behavior.
 * - Removals are reported per entry, a failed removal is a warning, and
 *   pruning never fails the backup run it is part of.
 */
export class Retention {
  constructor(private readonly context: BackupContext) {}

  async run(config: RetentionConfig): Promise<void> {
    const now = this.context.dateProvider.now();
    const runTs = formatRunTimestamp(now);
    const logFile = path.join(config.logDir, `retention-${runTs}.log`);

    await this.context.fs.mkdir(config.logDir, { recursive: true });
    const logger = new FileLogger(this.context.logger, this.context.fs, logFile);

    logger.info('Starting retention pass');
    logger.info(`Log: ${logFile}`);
    logger.info(
      'Scope: local export root and logs only; Proton Drive and external drive copies are never pruned',
    );

    const exportDays = config.exportRetentionDays ?? 0;
    const logDays = config.logRetentionDays ?? 0;

    if (exportDays <= 0) {
      logger.info(
        `${EXPORT_RETENTION_DAYS_ENV} is not set to a positive number; skipping export pruning`,
      );
    } else {
      try {
        await this.pruneExportDirs(
          resolveLocalExportsRoot(config.homeDir, this.context.env),
          exportDays,
          now,
          logger,
        );
      } catch (error) {
        logger.warn(`Export pruning failed: ${String(error)}`);
      }
    }

    if (logDays <= 0) {
      logger.info(
        `${LOG_RETENTION_DAYS_ENV} is not set to a positive number; skipping log pruning`,
      );
    } else {
      try {
        await this.pruneLogFiles(config.logDir, logDays, now, logger);
      } catch (error) {
        logger.warn(`Log pruning failed: ${String(error)}`);
      }
    }

    logger.success('Retention pass completed');
  }

  /**
   * Removes dated `Exports_*` directories under the local exports root
   * whose name date is older than `retentionDays`. Only entries that start
   * with `Exports_` and parse to a real calendar date are ever considered;
   * anything else in the root is left alone.
   */
  private async pruneExportDirs(
    exportsRoot: string,
    retentionDays: number,
    now: Date,
    logger: Logger,
  ): Promise<void> {
    logger.info(
      `Pruning local export directories older than ${retentionDays} day(s) in ${exportsRoot}`,
    );

    // A missing or unreadable root is a nothing-to-do case, not a failure:
    // no backups have run on this machine yet, and pruning must never fail
    // the run.
    const entries = await this.context.fs.readdir(exportsRoot).catch(() => null);
    if (entries === null) {
      logger.info(`Local export root missing or unreadable; nothing to prune: ${exportsRoot}`);
      return;
    }

    // Defense in depth: the current run's dated directory is never pruned,
    // regardless of how its parsed date compares to the window.
    const currentDirName = formatExportDirName(now);
    let removed = 0;
    let failed = 0;
    for (const entry of [...entries].sort()) {
      if (!entry.startsWith('Exports_')) continue;
      if (entry === currentDirName) continue;
      const entryDate = parseExportDirDate(entry);
      if (!entryDate) {
        logger.info(`Skipping export entry without a parsable date: ${entry}`);
        continue;
      }
      if (ageInDays(entryDate, now) <= retentionDays) continue;
      const dirPath = path.join(exportsRoot, entry);
      const stats = await this.context.fs.stat(dirPath).catch(() => null);
      if (!stats?.isDirectory()) continue;
      try {
        await this.context.fs.rm(dirPath, { recursive: true, force: true });
        logger.info(`Removed expired export directory: ${dirPath}`);
        removed++;
      } catch (error) {
        logger.warn(`Failed to remove expired export directory ${dirPath}: ${String(error)}`);
        failed++;
      }
    }
    this.reportSummary(
      'Export pruning',
      removed,
      failed,
      `No export directories older than ${retentionDays} day(s) to remove`,
      pluralDirs,
      logger,
    );
  }

  /**
   * Removes timestamped `*-YYYYMMDD-HHMMSS.log` files in the module logs
   * directory whose name date is older than `retentionDays`. Files without
   * a timestamp in their name — `backups-last-run.json`, `backups.lock`,
   * `cron.log` — are permanent fixtures and are never considered.
   */
  private async pruneLogFiles(
    logDir: string,
    retentionDays: number,
    now: Date,
    logger: Logger,
  ): Promise<void> {
    logger.info(`Pruning log files older than ${retentionDays} day(s) in ${logDir}`);
    const entries = await this.context.fs.readdir(logDir).catch(() => [] as string[]);

    // Defense in depth: today's log files are never pruned, even when a
    // window is active; this also protects this run's own log file.
    let removed = 0;
    let failed = 0;
    for (const entry of [...entries].sort()) {
      if (!TIMESTAMPED_LOG_PATTERN.test(entry)) continue;
      const entryDate = parseLogFileNameDate(entry);
      if (!entryDate) {
        logger.info(`Skipping timestamped log file without a parsable date: ${entry}`);
        continue;
      }
      if (isSameCalendarDate(entryDate, now)) continue;
      if (ageInDays(entryDate, now) <= retentionDays) continue;
      const filePath = path.join(logDir, entry);
      const stats = await this.context.fs.stat(filePath).catch(() => null);
      if (!stats?.isFile()) continue;
      try {
        await this.context.fs.rm(filePath, { force: true });
        logger.info(`Removed expired log file: ${filePath}`);
        removed++;
      } catch (error) {
        logger.warn(`Failed to remove expired log file ${filePath}: ${String(error)}`);
        failed++;
      }
    }
    this.reportSummary(
      'Log pruning',
      removed,
      failed,
      `No log files older than ${retentionDays} day(s) to remove`,
      (count) => (count === 1 ? 'file' : 'files'),
      logger,
    );
  }

  private reportSummary(
    label: string,
    removed: number,
    failed: number,
    nothingMessage: string,
    noun: (count: number) => string,
    logger: Logger,
  ): void {
    if (failed > 0) {
      logger.warn(
        `${label} removed ${removed} expired ${noun(removed)}, ${failed} removal(s) failed`,
      );
    } else if (removed > 0) {
      logger.success(`${label} removed ${removed} expired ${noun(removed)}`);
    } else {
      logger.info(nothingMessage);
    }
  }
}

async function main(): Promise<void> {
  const { context } = await createBackupContext();

  const config: RetentionConfig = {
    homeDir: process.env.HOME || process.env.USERPROFILE || '.',
    logDir: path.join(resolveModuleRoot(), 'logs'),
    exportRetentionDays: numEnv(process.env, EXPORT_RETENTION_DAYS_ENV, 0),
    logRetentionDays: numEnv(process.env, LOG_RETENTION_DAYS_ENV, 0),
  };

  await new Retention(context).run(config);
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

export { main };
