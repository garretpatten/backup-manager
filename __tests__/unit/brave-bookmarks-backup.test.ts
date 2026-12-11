import {
  BraveBookmarksBackup,
  BraveBookmarksBackupConfig,
} from '../../src/brave-bookmarks-backup.js';
import { resetExternalDriveMountCache } from '../../src/export-dir.js';
import { BackupContext } from '../../src/types.js';
import {
  MockArchive,
  MockCommandRunner,
  MockDateProvider,
  MockFileSystem,
  MockHttpClient,
  MockLogger,
} from '../test-helpers.js';

function sampleBookmarksJson(): string {
  return JSON.stringify({
    checksum: 'abc123',
    version: 1,
    roots: {
      bookmark_bar: {
        id: '1',
        name: 'Bookmarks bar',
        type: 'folder',
        date_added: '13200000000000000',
        date_modified: '13200000000000000',
        children: [
          {
            id: '2',
            name: 'Example',
            type: 'url',
            url: 'https://example.com',
            date_added: '13200000000000000',
            date_modified: '13200000000000000',
          },
          {
            id: '3',
            name: 'Folder <One>',
            type: 'folder',
            date_added: '13200000000000000',
            date_modified: '13200000000000000',
            children: [
              {
                id: '4',
                name: 'Nested & Co.',
                type: 'url',
                url: 'https://nested.example.com/?a=1&b=2',
                date_added: '13200000000000000',
                date_modified: '13200000000000000',
              },
            ],
          },
        ],
      },
      other: {
        id: '5',
        name: 'Other bookmarks',
        type: 'folder',
        date_added: '13200000000000000',
        date_modified: '13200000000000000',
        children: [],
      },
      synced: {
        id: '6',
        name: 'Mobile bookmarks',
        type: 'folder',
        date_added: '13200000000000000',
        date_modified: '13200000000000000',
        children: [
          {
            id: '7',
            name: 'Mobile Link',
            type: 'url',
            url: 'https://mobile.example.com',
            date_added: '13200000000000000',
            date_modified: '13200000000000000',
          },
        ],
      },
    },
  });
}

describe('BraveBookmarksBackup', () => {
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
    archive = new MockArchive();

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

    runner.setResponse('pgrep', ['-i', 'brave'], { stdout: '', stderr: '', exitCode: 1 });

    resetExternalDriveMountCache();
  });

  it('finds Linux bookmarks path, writes HTML and JSON copies', async () => {
    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/BraveSoftware/Brave-Browser/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);

    const config: BraveBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new BraveBookmarksBackup(context).run(config);

    expect(
      logger.messages.some((m) =>
        m.message.includes('Brave bookmarks backup completed successfully'),
      ),
    ).toBe(true);
    expect(
      fs.files.get('/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.json'),
    ).toBe(sampleBookmarksJson());

    const html =
      fs.files.get('/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html') ?? '';
    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>');
    expect(html).toContain('<TITLE>Bookmarks</TITLE>');
    expect(html).toContain('<H1>Bookmarks</H1>');
    expect(html).toContain(
      '<DT><H3 ADD_DATE="1555526400" LAST_MODIFIED="1555526400">Bookmarks bar</H3>',
    );
    expect(html).toContain(
      '<DT><A HREF="https://example.com" ADD_DATE="1555526400" LAST_MODIFIED="1555526400">Example</A>',
    );
    expect(html).toContain(
      '<DT><H3 ADD_DATE="1555526400" LAST_MODIFIED="1555526400">Folder &lt;One&gt;</H3>',
    );
    expect(html).toContain(
      '<DT><A HREF="https://nested.example.com/?a=1&amp;b=2" ADD_DATE="1555526400" LAST_MODIFIED="1555526400">Nested &amp; Co.</A>',
    );
    expect(html).toContain(
      '<DT><H3 ADD_DATE="1555526400" LAST_MODIFIED="1555526400">Mobile bookmarks</H3>',
    );
    expect(html).toContain(
      '<DT><A HREF="https://mobile.example.com" ADD_DATE="1555526400" LAST_MODIFIED="1555526400">Mobile Link</A>',
    );
    expect(html).toContain('</DL><p>');

    expect(fs.files.has('/home/user/brave-bookmarks_2024-06-15.html')).toBe(false);
    expect(fs.files.has('/home/user/brave-bookmarks_2024-06-15.json')).toBe(false);
  });

  it('falls back to the macOS path when the Linux path does not exist', async () => {
    const homeDir = '/Users/user';
    const macosBookmarks = `${homeDir}/Library/Application Support/BraveSoftware/Brave-Browser/Default/Bookmarks`;
    fs.files.set(macosBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(macosBookmarks);

    const config: BraveBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new BraveBookmarksBackup(context).run(config);

    const html =
      fs.files.get('/Users/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html') ?? '';
    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>');
    expect(logger.messages.some((m) => m.message.includes(macosBookmarks))).toBe(true);
  });

  it('warns when Brave appears to be running', async () => {
    runner.setResponse('pgrep', ['-i', 'brave'], { stdout: '1234\n5678', stderr: '', exitCode: 0 });

    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/BraveSoftware/Brave-Browser/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);

    const config: BraveBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new BraveBookmarksBackup(context).run(config);

    expect(
      logger.messages.some(
        (m) => m.level === 'WARN' && m.message.includes('Brave appears to be running'),
      ),
    ).toBe(true);
  });

  it('skips the JSON copy when copyJson is false', async () => {
    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/BraveSoftware/Brave-Browser/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);

    const config: BraveBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
      copyJson: false,
    };

    await new BraveBookmarksBackup(context).run(config);

    expect(
      fs.files.has('/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.json'),
    ).toBe(false);
    expect(
      fs.files.has('/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html'),
    ).toBe(true);
  });

  it('honors an EXPORTS_DIR override for the local export root', async () => {
    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/BraveSoftware/Brave-Browser/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);

    context.env = { EXPORTS_DIR: '/data/exports' };

    const config: BraveBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new BraveBookmarksBackup(context).run(config);

    expect(fs.files.get('/data/exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.json')).toBe(
      sampleBookmarksJson(),
    );
    expect(
      fs.files
        .get('/data/exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html')
        ?.includes('<!DOCTYPE NETSCAPE-Bookmark-file-1>'),
    ).toBe(true);
    expect(fs.files.has('/home/user/brave-bookmarks_2024-06-15.html')).toBe(false);
  });

  it('copies the exports to the external drive when a labeled drive is mounted', async () => {
    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/BraveSoftware/Brave-Browser/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);
    fs.directories.add('/Volumes/Backup Drive');

    context.env = { EXTERNAL_DRIVE_LABEL: 'Backup Drive' };

    const config: BraveBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new BraveBookmarksBackup(context).run(config);

    const driveDir = '/Volumes/Backup Drive/Garret/Exports/Bookmarks';
    expect(fs.files.get(`${driveDir}/brave-bookmarks_2024-06-15.json`)).toBe(sampleBookmarksJson());
    expect(
      fs.files
        .get(`${driveDir}/brave-bookmarks_2024-06-15.html`)
        ?.includes('<!DOCTYPE NETSCAPE-Bookmark-file-1>'),
    ).toBe(true);
  });

  it('fails fast when no bookmarks file is found', async () => {
    const config: BraveBookmarksBackupConfig = {
      homeDir: '/home/user',
      logDir: '/logs',
    };

    await expect(new BraveBookmarksBackup(context).run(config)).rejects.toThrow(
      'Brave bookmarks file not found',
    );
  });

  describe('source overrides', () => {
    const homeDir = '/home/user';
    const defaultBookmarks = `${homeDir}/.config/BraveSoftware/Brave-Browser/Default/Bookmarks`;
    const profileBookmarks = `${homeDir}/.config/BraveSoftware/Brave-Browser/Profile 1/Bookmarks`;
    const customBookmarks = '/home/user/custom/brave/Bookmarks';
    const exportedJson = `/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.json`;

    function addFile(filePath: string, content = sampleBookmarksJson()): void {
      fs.files.set(filePath, content);
      fs.existsPaths.add(filePath);
    }

    function usedSource(filePath: string): boolean {
      return logger.messages.some((m) => m.message === `Using bookmarks file: ${filePath}`);
    }

    it('keeps the default candidates when overrides are empty or whitespace', async () => {
      addFile(defaultBookmarks);
      addFile(profileBookmarks);
      context.env = { BRAVE_BOOKMARKS_PATH: '  ', BRAVE_BOOKMARKS_PROFILE: '' };

      await new BraveBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(defaultBookmarks)).toBe(true);
    });

    it('checks the BRAVE_BOOKMARKS_PATH override before the default paths', async () => {
      addFile(defaultBookmarks, '{}');
      addFile(customBookmarks);
      context.env = { BRAVE_BOOKMARKS_PATH: customBookmarks };

      await new BraveBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(customBookmarks)).toBe(true);
      expect(fs.files.get(exportedJson)).toBe(sampleBookmarksJson());
    });

    it('expands a ~-relative BRAVE_BOOKMARKS_PATH against the home directory', async () => {
      addFile(customBookmarks);
      context.env = { BRAVE_BOOKMARKS_PATH: '~/custom/brave/Bookmarks' };

      await new BraveBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(customBookmarks)).toBe(true);
    });

    it('falls back to the default paths when the BRAVE_BOOKMARKS_PATH override is missing', async () => {
      addFile(defaultBookmarks);
      context.env = { BRAVE_BOOKMARKS_PATH: '/home/user/does-not-exist/Bookmarks' };

      await new BraveBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(defaultBookmarks)).toBe(true);
    });

    it('reads the profile named by BRAVE_BOOKMARKS_PROFILE instead of Default', async () => {
      addFile(defaultBookmarks, '{}');
      addFile(profileBookmarks);
      context.env = { BRAVE_BOOKMARKS_PROFILE: 'Profile 1' };

      await new BraveBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(profileBookmarks)).toBe(true);
      expect(fs.files.get(exportedJson)).toBe(sampleBookmarksJson());
    });

    it('applies BRAVE_BOOKMARKS_PROFILE to the macOS path', async () => {
      const macHome = '/Users/user';
      const macProfile = `${macHome}/Library/Application Support/BraveSoftware/Brave-Browser/Profile 1/Bookmarks`;
      addFile(
        `${macHome}/Library/Application Support/BraveSoftware/Brave-Browser/Default/Bookmarks`,
        '{}',
      );
      addFile(macProfile);
      context.env = { BRAVE_BOOKMARKS_PROFILE: 'Profile 1' };

      await new BraveBookmarksBackup(context).run({ homeDir: macHome, logDir: '/logs' });

      expect(usedSource(macProfile)).toBe(true);
    });

    it('prefers BRAVE_BOOKMARKS_PATH over the profile override', async () => {
      addFile(profileBookmarks, '{}');
      addFile(customBookmarks);
      context.env = {
        BRAVE_BOOKMARKS_PATH: customBookmarks,
        BRAVE_BOOKMARKS_PROFILE: 'Profile 1',
      };

      await new BraveBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(customBookmarks)).toBe(true);
    });

    it('fails when the overridden profile has no bookmarks file', async () => {
      addFile(defaultBookmarks);
      context.env = { BRAVE_BOOKMARKS_PROFILE: 'Profile 9' };

      await expect(
        new BraveBookmarksBackup(context).run({ homeDir, logDir: '/logs' }),
      ).rejects.toThrow('Brave bookmarks file not found');
    });

    it('fails when the path override is missing and no default path exists', async () => {
      context.env = { BRAVE_BOOKMARKS_PATH: '/home/user/does-not-exist/Bookmarks' };

      await expect(
        new BraveBookmarksBackup(context).run({ homeDir, logDir: '/logs' }),
      ).rejects.toThrow('Brave bookmarks file not found');
    });
  });
});
