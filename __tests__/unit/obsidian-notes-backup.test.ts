import {
  ObsidianNotesBackup,
  ObsidianNotesBackupConfig,
  resolveObsidianSourceDir,
} from '../../src/obsidian-notes-backup.js';
import { resetExternalDriveMountCache } from '../../src/export-dir.js';
import { BackupContext, FileSystem } from '../../src/types.js';
import {
  MockArchive,
  MockCommandRunner,
  MockDateProvider,
  MockFileSystem,
  MockHttpClient,
  MockLogger,
} from '../test-helpers.js';

/** Delegates to another FileSystem while recording copy/read/write calls. */
class RecordingFileSystem implements FileSystem {
  readonly calls: string[] = [];

  constructor(private readonly inner: FileSystem) {}

  async mkdir(path: string, options?: { recursive?: boolean }): Promise<void> {
    return this.inner.mkdir(path, options);
  }

  async rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void> {
    return this.inner.rm(path, options);
  }

  async copyFile(source: string, destination: string): Promise<void> {
    this.calls.push(`copyFile ${source} -> ${destination}`);
    return this.inner.copyFile(source, destination);
  }

  async rename(source: string, destination: string): Promise<void> {
    return this.inner.rename(source, destination);
  }

  async writeFile(path: string, data: string): Promise<void> {
    this.calls.push(`writeFile ${path}`);
    return this.inner.writeFile(path, data);
  }

  async appendFile(path: string, data: string): Promise<void> {
    return this.inner.appendFile(path, data);
  }

  async readFile(path: string): Promise<string> {
    this.calls.push(`readFile ${path}`);
    return this.inner.readFile(path);
  }

  async exists(path: string): Promise<boolean> {
    return this.inner.exists(path);
  }

  async readdir(path: string): Promise<string[]> {
    return this.inner.readdir(path);
  }

  async stat(path: string): Promise<{ isDirectory(): boolean; isFile(): boolean }> {
    return this.inner.stat(path);
  }

  async hashFile(path: string): Promise<string> {
    return this.inner.hashFile(path);
  }
}

function setupSourceFs(fs: MockFileSystem, homeDir: string): string {
  const sourceDir = `${homeDir}/Notes`;
  fs.directories.add(sourceDir);
  fs.directories.add(`${sourceDir}/Projects`);

  fs.files.set(`${sourceDir}/Daily Note.md`, '# Daily Note\n');
  fs.files.set(`${sourceDir}/Projects/Ideas.md`, '## Ideas\n');
  return sourceDir;
}

describe('ObsidianNotesBackup', () => {
  let context: BackupContext;
  let fs: MockFileSystem;
  let http: MockHttpClient;
  let logger: MockLogger;
  let runner: MockCommandRunner;
  let archive: MockArchive;

  beforeEach(() => {
    fs = new MockFileSystem();
    http = new MockHttpClient();
    logger = new MockLogger();
    runner = new MockCommandRunner();
    archive = new MockArchive(fs);
    resetExternalDriveMountCache();

    context = {
      logger,
      fs,
      http,
      git: {
        clone: async () => undefined,
        remoteUpdate: async () => undefined,
        pushMirror: async () => undefined,
        checkout: async () => undefined,
        getDefaultBranch: async () => null,
      },
      sync: { syncRepo: async () => ({ status: 'failed', output: 'unused' }) },
      archive,
      dateProvider: new MockDateProvider(new Date('2024-06-15T08:30:45Z')),
      env: {},
      runner,
    };

    runner.setResponse('zip', ['--version'], { stdout: 'zip 3.0', stderr: '', exitCode: 0 });
  });

  it('copies notes and zips the backup', async () => {
    const homeDir = '/home/user';
    setupSourceFs(fs, homeDir);

    const config: ObsidianNotesBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new ObsidianNotesBackup(context).run(config);

    expect(fs.files.get('/home/user/Obsidian-Notes_2024-06-15/Daily Note.md')).toBe(
      '# Daily Note\n',
    );
    expect(fs.files.get('/home/user/Obsidian-Notes_2024-06-15/Projects/Ideas.md')).toBe(
      '## Ideas\n',
    );
    expect(archive.calls).toHaveLength(1);
    expect(archive.calls[0].sourceDirName).toBe('Obsidian-Notes_2024-06-15');
    expect(archive.calls[0].outputFileName).toBe('Obsidian-Notes_2024-06-15.zip');
    expect(archive.calls[0].cwd).toBe(homeDir);
    expect(fs.files.get('/home/user/Obsidian-Notes_2024-06-15.zip')).toBeUndefined();
    expect(
      fs.files.get('/home/user/Exports/Exports_2024-06-15/Obsidian-Notes_2024-06-15.zip'),
    ).toBe('zip-content');
    expect(
      logger.messages.some((m) => m.message.includes('Obsidian Notes backup completed!')),
    ).toBe(true);
    expect(logger.messages.some((m) => m.message.includes('Archive: '))).toBe(true);
  });

  it('copies the archive to the external drive when a labeled drive is mounted', async () => {
    const homeDir = '/home/user';
    setupSourceFs(fs, homeDir);
    fs.directories.add('/Volumes/Backup Drive');

    const config: ObsidianNotesBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new ObsidianNotesBackup({
      ...context,
      env: { EXTERNAL_DRIVE_LABEL: 'Backup Drive' },
    }).run(config);

    expect(
      fs.files.get(
        '/Volumes/Backup Drive/Exports/Exports_2024-06-15/Obsidian-Notes_2024-06-15.zip',
      ),
    ).toBe('zip-content');
    expect(
      logger.messages.some((m) => m.level === 'WARN' && m.message.includes('external drive')),
    ).toBe(false);
  });

  it('warns but keeps the local archive when the drive is not mounted', async () => {
    const homeDir = '/home/user';
    setupSourceFs(fs, homeDir);

    const config: ObsidianNotesBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new ObsidianNotesBackup(context).run(config);

    expect(
      fs.files.get('/home/user/Exports/Exports_2024-06-15/Obsidian-Notes_2024-06-15.zip'),
    ).toBe('zip-content');
    expect(
      logger.messages.some((m) => m.level === 'INFO' && m.message.includes('EXTERNAL_DRIVE_LABEL')),
    ).toBe(true);
  });

  it('copies note files byte-for-byte instead of re-encoding text', async () => {
    const homeDir = '/home/user';
    setupSourceFs(fs, homeDir);

    const recordingFs = new RecordingFileSystem(fs);
    const recordingContext: BackupContext = { ...context, fs: recordingFs };

    await new ObsidianNotesBackup(recordingContext).run({
      homeDir,
      logDir: '/logs',
    });

    expect(recordingFs.calls).toContain(
      'copyFile /home/user/Notes/Daily Note.md -> /home/user/Obsidian-Notes_2024-06-15/Daily Note.md',
    );
    expect(recordingFs.calls).toContain(
      'copyFile /home/user/Notes/Projects/Ideas.md -> /home/user/Obsidian-Notes_2024-06-15/Projects/Ideas.md',
    );
    expect(recordingFs.calls.filter((call) => call.startsWith('readFile '))).toHaveLength(0);
    expect(
      recordingFs.calls.filter((call) => call.startsWith('writeFile /home/user/Obsidian-Notes_')),
    ).toHaveLength(0);
  });

  it('exits gracefully when the source directory does not exist', async () => {
    const config: ObsidianNotesBackupConfig = {
      homeDir: '/home/user',
      logDir: '/logs',
    };

    await new ObsidianNotesBackup(context).run(config);

    expect(archive.calls).toHaveLength(0);
    expect(
      logger.messages.some((m) => m.message.includes('Obsidian notes directory not found')),
    ).toBe(true);
  });

  it('warns with the configured path when the source directory does not exist', async () => {
    const config: ObsidianNotesBackupConfig = {
      homeDir: '/home/user',
      logDir: '/logs',
      sourceDir: '/home/user/Vault',
    };

    await new ObsidianNotesBackup(context).run(config);

    expect(archive.calls).toHaveLength(0);
    expect(
      logger.messages.some(
        (m) =>
          m.level === 'WARN' &&
          m.message.includes('Obsidian notes directory not found: /home/user/Vault'),
      ),
    ).toBe(true);
  });

  it('backs up a vault at an overridden location', async () => {
    const homeDir = '/home/user';
    fs.directories.add(`${homeDir}/Vaults/Personal`);
    fs.files.set(`${homeDir}/Vaults/Personal/Inbox.md`, '# Inbox\n');

    const config: ObsidianNotesBackupConfig = {
      homeDir,
      logDir: '/logs',
      sourceDir: `${homeDir}/Vaults/Personal`,
    };

    await new ObsidianNotesBackup(context).run(config);

    expect(fs.files.get('/home/user/Obsidian-Notes_2024-06-15/Inbox.md')).toBe('# Inbox\n');
    expect(archive.calls).toHaveLength(1);
  });

  it('fails when zip is not installed', async () => {
    runner.setResponse('zip', ['--version'], { stdout: '', stderr: 'not found', exitCode: 127 });

    const homeDir = '/home/user';
    setupSourceFs(fs, homeDir);

    const config: ObsidianNotesBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await expect(new ObsidianNotesBackup(context).run(config)).rejects.toThrow(
      'Missing required dependency: zip',
    );
  });
});

describe('resolveObsidianSourceDir', () => {
  it('defaults to ~/Notes when the env var is unset', () => {
    expect(resolveObsidianSourceDir('/home/user', {})).toBe('/home/user/Notes');
    expect(resolveObsidianSourceDir('/home/user', { OBSIDIAN_NOTES_DIR: '' })).toBe(
      '/home/user/Notes',
    );
    expect(resolveObsidianSourceDir('/home/user', { OBSIDIAN_NOTES_DIR: '  ' })).toBe(
      '/home/user/Notes',
    );
  });

  it('uses an absolute path from the env var as-is', () => {
    expect(
      resolveObsidianSourceDir('/home/user', {
        OBSIDIAN_NOTES_DIR: '/mnt/vault/Obsidian',
      }),
    ).toBe('/mnt/vault/Obsidian');
  });

  it('expands ~-relative paths from the env var', () => {
    expect(resolveObsidianSourceDir('/home/user', { OBSIDIAN_NOTES_DIR: '~' })).toBe('/home/user');
    expect(
      resolveObsidianSourceDir('/home/user', {
        OBSIDIAN_NOTES_DIR: '~/Documents/Vault',
      }),
    ).toBe('/home/user/Documents/Vault');
  });

  it('trims surrounding whitespace from the env var', () => {
    expect(
      resolveObsidianSourceDir('/home/user', {
        OBSIDIAN_NOTES_DIR: '  /mnt/vault  ',
      }),
    ).toBe('/mnt/vault');
  });
});
