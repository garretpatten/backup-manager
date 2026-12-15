import {
  parseExportDirDate,
  parseLogFileNameDate,
  Retention,
  RetentionConfig,
} from '../../src/retention.js';
import { BackupContext, FileSystem } from '../../src/types.js';
import {
  MockCommandRunner,
  MockDateProvider,
  MockFileSystem,
  MockHttpClient,
  MockLogger,
} from '../test-helpers.js';

const HOME = '/home/user';
const EXPORT_ROOT = `${HOME}/Exports`;
const LOG_DIR = '/logs';
const NOW = new Date(2026, 5, 15, 8, 30, 45);
const NOW_STAMP = '20260615-083045';

/** Local-midnight Date for a calendar day, so tests are timezone-proof. */
function day(year: number, month: number, date: number): Date {
  return new Date(year, month - 1, date);
}

/** File system whose rm() fails for one path, to exercise failure resilience. */
class RmFailureFileSystem extends MockFileSystem {
  constructor(private readonly failOn: string) {
    super();
  }

  async rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void> {
    if (path === this.failOn) {
      throw new Error('simulated removal failure');
    }
    await super.rm(path, options);
  }
}

/** File system whose readdir() fails for one path, simulating a missing root. */
class MissingRootFileSystem extends MockFileSystem {
  constructor(private readonly missing: string) {
    super();
  }

  async readdir(path: string): Promise<string[]> {
    if (path === this.missing) {
      throw new Error('ENOENT: no such file or directory');
    }
    return super.readdir(path);
  }
}

describe('Retention', () => {
  let fs: MockFileSystem;
  let runner: MockCommandRunner;
  let logger: MockLogger;
  let env: NodeJS.ProcessEnv;

  function makeContext(fileSystem?: FileSystem): BackupContext {
    return {
      logger,
      fs: fileSystem ?? fs,
      http: new MockHttpClient(),
      git: {
        clone: async () => undefined,
        remoteUpdate: async () => undefined,
        pushMirror: async () => undefined,
        checkout: async () => undefined,
        getDefaultBranch: async () => null,
      },
      sync: { syncRepo: async () => ({ status: 'failed', output: 'unused' }) },
      archive: {
        zipDirectory: async () => undefined,
        verify: async () => undefined,
      },
      dateProvider: new MockDateProvider(NOW),
      env,
      runner,
    };
  }

  function makeConfig(overrides?: Partial<RetentionConfig>): RetentionConfig {
    return {
      homeDir: HOME,
      logDir: LOG_DIR,
      ...overrides,
    };
  }

  function messages(): string[] {
    return logger.messages.map((m) => m.message);
  }

  function logged(message: string): boolean {
    return messages().some((m) => m.includes(message));
  }

  beforeEach(() => {
    process.exitCode = undefined;
    fs = new MockFileSystem();
    runner = new MockCommandRunner();
    logger = new MockLogger();
    env = { HOME };
  });

  describe('date parsing', () => {
    it('parses dated export directory names', () => {
      expect(parseExportDirDate('Exports_2026-06-15')?.getTime()).toBe(day(2026, 6, 15).getTime());
      expect(parseExportDirDate('Exports_partial')).toBeNull();
      expect(parseExportDirDate('notes.txt')).toBeNull();
      // Date rollovers do not name a real calendar date and never prune.
      expect(parseExportDirDate('Exports_2026-02-30')).toBeNull();
      expect(parseExportDirDate('Exports_2026-13-01')).toBeNull();
    });

    it('parses timestamped log file names', () => {
      expect(parseLogFileNameDate('code-backup-20260101-080000.log')?.getTime()).toBe(
        day(2026, 1, 1).getTime(),
      );
      expect(parseLogFileNameDate('errors-20261206-180002.log')?.getTime()).toBe(
        day(2026, 12, 6).getTime(),
      );
      // Only timestamped .log files are ever candidates.
      expect(parseLogFileNameDate('cron.log')).toBeNull();
      expect(parseLogFileNameDate('backups-last-run.json')).toBeNull();
      expect(parseLogFileNameDate('backups.lock')).toBeNull();
      expect(parseLogFileNameDate('weird-20261301-120000.log')).toBeNull();
    });
  });

  describe('disabled by default', () => {
    it('is a no-op when neither retention window is configured', async () => {
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2026-01-01`, { recursive: true });

      await new Retention(makeContext()).run(makeConfig());

      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-01-01`)).toBe(true);
      expect(logged('EXPORT_RETENTION_DAYS is not set to a positive number')).toBe(true);
      expect(logged('LOG_RETENTION_DAYS is not set to a positive number')).toBe(true);
      expect(logged('Retention pass completed')).toBe(true);
      expect(process.exitCode).toBeUndefined();
    });

    it('is a no-op when both windows are explicitly zero', async () => {
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2026-01-01`, { recursive: true });

      await new Retention(makeContext()).run(
        makeConfig({ exportRetentionDays: 0, logRetentionDays: 0 }),
      );

      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-01-01`)).toBe(true);
      expect(logged('skipping export pruning')).toBe(true);
      expect(logged('skipping log pruning')).toBe(true);
    });

    it('prunes only exports when only that window is set', async () => {
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2026-01-01`, { recursive: true });
      await fs.writeFile(`${LOG_DIR}/code-backup-20250101-080000.log`, 'log');

      await new Retention(makeContext()).run(
        makeConfig({ exportRetentionDays: 30, logRetentionDays: 0 }),
      );

      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-01-01`)).toBe(false);
      expect(await fs.exists(`${LOG_DIR}/code-backup-20250101-080000.log`)).toBe(true);
      expect(logged('LOG_RETENTION_DAYS is not set to a positive number')).toBe(true);
    });
  });

  describe('export directory pruning', () => {
    beforeEach(async () => {
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2026-05-01`, { recursive: true });
      await fs.writeFile(`${EXPORT_ROOT}/Exports_2026-05-01/Notion-Export_2026-05-01.zip`, 'zip');
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2026-05-17`, { recursive: true });
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2026-06-14`, { recursive: true });
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2026-06-15`, { recursive: true });
      await fs.mkdir(`${EXPORT_ROOT}/Exports_partial`, { recursive: true });
      await fs.writeFile(`${EXPORT_ROOT}/Exports_2026-01-01`, 'not a directory');
    });

    it('removes only dated directories older than the window', async () => {
      await new Retention(makeContext()).run(makeConfig({ exportRetentionDays: 30 }));

      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-05-01`)).toBe(false);
      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-05-17`)).toBe(true);
      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-06-14`)).toBe(true);
      expect(logged('Removed expired export directory: ')).toBe(true);
      expect(logged('Export pruning removed 1 expired directory')).toBe(true);
      expect(process.exitCode).toBeUndefined();
    });

    it('keeps the current run dated directory even with an aggressive window', async () => {
      await new Retention(makeContext()).run(makeConfig({ exportRetentionDays: 1 }));

      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-06-15`)).toBe(true);
      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-06-14`)).toBe(false);
      expect(await fs.exists(`${EXPORT_ROOT}/Exports_partial`)).toBe(true);
      expect(logged('Export pruning removed 3 expired directories')).toBe(true);
    });

    it('never touches entries without a parsable date or that are not directories', async () => {
      await new Retention(makeContext()).run(makeConfig({ exportRetentionDays: 30 }));

      expect(await fs.exists(`${EXPORT_ROOT}/Exports_partial`)).toBe(true);
      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-01-01`)).toBe(true);
      expect(logged('Skipping export entry without a parsable date: Exports_partial')).toBe(true);
    });

    it('honors the EXPORTS_DIR relocation of the local export root', async () => {
      env.EXPORTS_DIR = '~/custom-exports';
      await fs.mkdir('/home/user/custom-exports/Exports_2026-01-01', { recursive: true });

      await new Retention(makeContext()).run(makeConfig({ exportRetentionDays: 30 }));

      expect(await fs.exists('/home/user/custom-exports/Exports_2026-01-01')).toBe(false);
      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-05-01`)).toBe(true);
    });

    it('reports a missing export root without failing', async () => {
      const missingRootFs = new MissingRootFileSystem(EXPORT_ROOT);

      await new Retention(makeContext(missingRootFs)).run(
        makeConfig({ exportRetentionDays: 30, logRetentionDays: 30 }),
      );

      expect(logged('Local export root missing or unreadable; nothing to prune')).toBe(true);
      expect(logged('Retention pass completed')).toBe(true);
      expect(process.exitCode).toBeUndefined();
    });
  });

  describe('log file pruning', () => {
    beforeEach(async () => {
      await fs.writeFile(`${LOG_DIR}/code-backup-20260101-080000.log`, 'old');
      await fs.writeFile(`${LOG_DIR}/errors-20260102-090000.log`, 'old');
      await fs.writeFile(`${LOG_DIR}/code-backup-20260614-080000.log`, 'recent');
      await fs.writeFile(`${LOG_DIR}/code-backup-20260615-080000.log`, 'today');
      await fs.writeFile(`${LOG_DIR}/backups-last-run.json`, 'state');
      await fs.writeFile(`${LOG_DIR}/backups.lock`, 'lock');
      await fs.writeFile(`${LOG_DIR}/cron.log`, 'cron');
      await fs.writeFile(`${LOG_DIR}/weird-20261301-120000.log`, 'bad date');
    });

    it('removes only timestamped logs older than the window', async () => {
      await new Retention(makeContext()).run(makeConfig({ logRetentionDays: 30 }));

      expect(await fs.exists(`${LOG_DIR}/code-backup-20260101-080000.log`)).toBe(false);
      expect(await fs.exists(`${LOG_DIR}/errors-20260102-090000.log`)).toBe(false);
      expect(await fs.exists(`${LOG_DIR}/code-backup-20260614-080000.log`)).toBe(true);
      expect(logged('Log pruning removed 2 expired files')).toBe(true);
      expect(process.exitCode).toBeUndefined();
    });

    it('keeps log files from the current day even with an aggressive window', async () => {
      await new Retention(makeContext()).run(makeConfig({ logRetentionDays: 1 }));

      expect(await fs.exists(`${LOG_DIR}/code-backup-20260615-080000.log`)).toBe(true);
      expect(await fs.exists(`${LOG_DIR}/code-backup-20260614-080000.log`)).toBe(false);
    });

    it('never touches files without a timestamped log name', async () => {
      await new Retention(makeContext()).run(makeConfig({ logRetentionDays: 30 }));

      expect(await fs.exists(`${LOG_DIR}/backups-last-run.json`)).toBe(true);
      expect(await fs.exists(`${LOG_DIR}/backups.lock`)).toBe(true);
      expect(await fs.exists(`${LOG_DIR}/cron.log`)).toBe(true);
      expect(await fs.exists(`${LOG_DIR}/weird-20261301-120000.log`)).toBe(true);
      expect(logged('Skipping timestamped log file without a parsable date')).toBe(true);
    });
  });

  describe('local-only scope', () => {
    it('never issues commands and never touches the external drive copy', async () => {
      env.EXTERNAL_DRIVE_LABEL = 'T7 Shield';
      const driveZip =
        '/run/media/user/T7 Shield/Garret/Exports/Notion/Notion-Export_2026-01-01.zip';
      await fs.mkdir('/run/media/user/T7 Shield/Garret/Exports/Notion', { recursive: true });
      await fs.writeFile(driveZip, 'drive copy');
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2026-01-01`, { recursive: true });

      await new Retention(makeContext()).run(
        makeConfig({ exportRetentionDays: 30, logRetentionDays: 30 }),
      );

      // No Proton Drive CLI call of any kind, no mount probing, no drive writes.
      expect(runner.commands).toEqual([]);
      expect(await fs.exists(driveZip)).toBe(true);
      expect(await fs.exists('/run/media/user/T7 Shield/Garret/Exports/Notion')).toBe(true);
      expect(await fs.exists(`${EXPORT_ROOT}/Exports_2026-01-01`)).toBe(false);
      expect(logged('Proton Drive and external drive copies are never pruned')).toBe(true);
    });
  });

  describe('failure resilience', () => {
    it('warns about a failed removal, prunes the rest, and never fails the run', async () => {
      const failingFs = new RmFailureFileSystem(`${EXPORT_ROOT}/Exports_2026-05-01`);
      await failingFs.mkdir(`${EXPORT_ROOT}/Exports_2026-05-01`, { recursive: true });
      await failingFs.mkdir(`${EXPORT_ROOT}/Exports_2026-05-02`, { recursive: true });

      await new Retention(makeContext(failingFs)).run(makeConfig({ exportRetentionDays: 30 }));

      expect(await failingFs.exists(`${EXPORT_ROOT}/Exports_2026-05-01`)).toBe(true);
      expect(await failingFs.exists(`${EXPORT_ROOT}/Exports_2026-05-02`)).toBe(false);
      expect(logged('Failed to remove expired export directory')).toBe(true);
      expect(logged('simulated removal failure')).toBe(true);
      expect(logged('Export pruning removed 1 expired directory, 1 removal(s) failed')).toBe(true);
      expect(logged('Retention pass completed')).toBe(true);
      expect(process.exitCode).toBeUndefined();
    });
  });

  it('writes its own timestamped log file', async () => {
    await new Retention(makeContext()).run(makeConfig());

    const logPath = `${LOG_DIR}/retention-${NOW_STAMP}.log`;
    expect(await fs.exists(logPath)).toBe(true);
    expect((await fs.readFile(logPath)).includes('Starting retention pass')).toBe(true);
  });
});
