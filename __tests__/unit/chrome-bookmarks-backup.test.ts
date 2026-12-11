import {
  ChromeBookmarksBackup,
  ChromeBookmarksBackupConfig,
} from '../../src/chrome-bookmarks-backup.js';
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

describe('ChromeBookmarksBackup', () => {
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

    runner.setResponse('pgrep', ['-i', 'chrome'], { stdout: '', stderr: '', exitCode: 1 });

    resetExternalDriveMountCache();
  });

  it('finds Linux bookmarks path, writes HTML and JSON copies', async () => {
    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/google-chrome/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);

    const config: ChromeBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new ChromeBookmarksBackup(context).run(config);

    expect(
      logger.messages.some((m) =>
        m.message.includes('Chrome bookmarks backup completed successfully'),
      ),
    ).toBe(true);
    expect(
      fs.files.get('/home/user/Exports/Exports_2024-06-15/chrome-bookmarks_2024-06-15.json'),
    ).toBe(sampleBookmarksJson());

    const html =
      fs.files.get('/home/user/Exports/Exports_2024-06-15/chrome-bookmarks_2024-06-15.html') ?? '';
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

    expect(fs.files.has('/home/user/chrome-bookmarks_2024-06-15.html')).toBe(false);
    expect(fs.files.has('/home/user/chrome-bookmarks_2024-06-15.json')).toBe(false);
  });

  it('falls back to the macOS path when the Linux path does not exist', async () => {
    const homeDir = '/Users/user';
    const macosBookmarks = `${homeDir}/Library/Application Support/Google/Chrome/Default/Bookmarks`;
    fs.files.set(macosBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(macosBookmarks);

    const config: ChromeBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new ChromeBookmarksBackup(context).run(config);

    const html =
      fs.files.get('/Users/user/Exports/Exports_2024-06-15/chrome-bookmarks_2024-06-15.html') ?? '';
    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>');
    expect(logger.messages.some((m) => m.message.includes(macosBookmarks))).toBe(true);
  });

  it('falls back to AccountBookmarks when the standard bookmarks file does not exist', async () => {
    const homeDir = '/home/user';
    const accountBookmarks = `${homeDir}/.config/google-chrome/Default/AccountBookmarks`;
    fs.files.set(accountBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(accountBookmarks);

    const config: ChromeBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new ChromeBookmarksBackup(context).run(config);

    const html =
      fs.files.get('/home/user/Exports/Exports_2024-06-15/chrome-bookmarks_2024-06-15.html') ?? '';
    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>');
    expect(logger.messages.some((m) => m.message.includes(accountBookmarks))).toBe(true);
  });

  it('warns when Chrome appears to be running', async () => {
    runner.setResponse('pgrep', ['-i', 'chrome'], {
      stdout: '1234\n5678',
      stderr: '',
      exitCode: 0,
    });

    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/google-chrome/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);

    const config: ChromeBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new ChromeBookmarksBackup(context).run(config);

    expect(
      logger.messages.some(
        (m) => m.level === 'WARN' && m.message.includes('Chrome appears to be running'),
      ),
    ).toBe(true);
  });

  it('skips the JSON copy when copyJson is false', async () => {
    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/google-chrome/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);

    const config: ChromeBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
      copyJson: false,
    };

    await new ChromeBookmarksBackup(context).run(config);

    expect(
      fs.files.has('/home/user/Exports/Exports_2024-06-15/chrome-bookmarks_2024-06-15.json'),
    ).toBe(false);
    expect(
      fs.files.has('/home/user/Exports/Exports_2024-06-15/chrome-bookmarks_2024-06-15.html'),
    ).toBe(true);
  });

  it('honors an EXPORTS_DIR override for the local export root', async () => {
    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/google-chrome/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);

    context.env = { EXPORTS_DIR: '/data/exports' };

    const config: ChromeBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new ChromeBookmarksBackup(context).run(config);

    expect(fs.files.get('/data/exports/Exports_2024-06-15/chrome-bookmarks_2024-06-15.json')).toBe(
      sampleBookmarksJson(),
    );
    expect(
      fs.files
        .get('/data/exports/Exports_2024-06-15/chrome-bookmarks_2024-06-15.html')
        ?.includes('<!DOCTYPE NETSCAPE-Bookmark-file-1>'),
    ).toBe(true);
    expect(fs.files.has('/home/user/chrome-bookmarks_2024-06-15.html')).toBe(false);
  });

  it('copies the exports to the external drive when a labeled drive is mounted', async () => {
    const homeDir = '/home/user';
    const linuxBookmarks = `${homeDir}/.config/google-chrome/Default/Bookmarks`;
    fs.files.set(linuxBookmarks, sampleBookmarksJson());
    fs.existsPaths.add(linuxBookmarks);
    fs.directories.add('/Volumes/Backup Drive');

    context.env = { EXTERNAL_DRIVE_LABEL: 'Backup Drive' };

    const config: ChromeBookmarksBackupConfig = {
      homeDir,
      logDir: '/logs',
    };

    await new ChromeBookmarksBackup(context).run(config);

    const driveDir = '/Volumes/Backup Drive/Garret/Exports/Bookmarks';
    expect(fs.files.get(`${driveDir}/chrome-bookmarks_2024-06-15.json`)).toBe(
      sampleBookmarksJson(),
    );
    expect(
      fs.files
        .get(`${driveDir}/chrome-bookmarks_2024-06-15.html`)
        ?.includes('<!DOCTYPE NETSCAPE-Bookmark-file-1>'),
    ).toBe(true);
  });

  it('fails fast when no bookmarks file is found', async () => {
    const config: ChromeBookmarksBackupConfig = {
      homeDir: '/home/user',
      logDir: '/logs',
    };

    await expect(new ChromeBookmarksBackup(context).run(config)).rejects.toThrow(
      'Chrome bookmarks file not found',
    );
  });

  describe('source overrides', () => {
    const homeDir = '/home/user';
    const defaultBookmarks = `${homeDir}/.config/google-chrome/Default/Bookmarks`;
    const profileBookmarks = `${homeDir}/.config/google-chrome/Profile 1/Bookmarks`;
    const customBookmarks = '/home/user/custom/chrome/Bookmarks';
    const exportedJson = `/home/user/Exports/Exports_2024-06-15/chrome-bookmarks_2024-06-15.json`;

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
      context.env = { CHROME_BOOKMARKS_PATH: '  ', CHROME_BOOKMARKS_PROFILE: '' };

      await new ChromeBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(defaultBookmarks)).toBe(true);
    });

    it('checks the CHROME_BOOKMARKS_PATH override before the default paths', async () => {
      addFile(defaultBookmarks, '{}');
      addFile(customBookmarks);
      context.env = { CHROME_BOOKMARKS_PATH: customBookmarks };

      await new ChromeBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(customBookmarks)).toBe(true);
      expect(fs.files.get(exportedJson)).toBe(sampleBookmarksJson());
    });

    it('expands a ~-relative CHROME_BOOKMARKS_PATH against the home directory', async () => {
      addFile(customBookmarks);
      context.env = { CHROME_BOOKMARKS_PATH: '~/custom/chrome/Bookmarks' };

      await new ChromeBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(customBookmarks)).toBe(true);
    });

    it('falls back to the default paths when the CHROME_BOOKMARKS_PATH override is missing', async () => {
      addFile(defaultBookmarks);
      context.env = { CHROME_BOOKMARKS_PATH: '/home/user/does-not-exist/Bookmarks' };

      await new ChromeBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(defaultBookmarks)).toBe(true);
    });

    it('reads the profile named by CHROME_BOOKMARKS_PROFILE instead of Default', async () => {
      addFile(defaultBookmarks, '{}');
      addFile(profileBookmarks);
      context.env = { CHROME_BOOKMARKS_PROFILE: 'Profile 1' };

      await new ChromeBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(profileBookmarks)).toBe(true);
      expect(fs.files.get(exportedJson)).toBe(sampleBookmarksJson());
    });

    it('applies CHROME_BOOKMARKS_PROFILE to the macOS path', async () => {
      const macHome = '/Users/user';
      const macProfile = `${macHome}/Library/Application Support/Google/Chrome/Profile 1/Bookmarks`;
      addFile(`${macHome}/Library/Application Support/Google/Chrome/Default/Bookmarks`, '{}');
      addFile(macProfile);
      context.env = { CHROME_BOOKMARKS_PROFILE: 'Profile 1' };

      await new ChromeBookmarksBackup(context).run({ homeDir: macHome, logDir: '/logs' });

      expect(usedSource(macProfile)).toBe(true);
    });

    it('prefers CHROME_BOOKMARKS_PATH over the profile override', async () => {
      addFile(profileBookmarks, '{}');
      addFile(customBookmarks);
      context.env = {
        CHROME_BOOKMARKS_PATH: customBookmarks,
        CHROME_BOOKMARKS_PROFILE: 'Profile 1',
      };

      await new ChromeBookmarksBackup(context).run({ homeDir, logDir: '/logs' });

      expect(usedSource(customBookmarks)).toBe(true);
    });

    it('fails when the overridden profile has no bookmarks file', async () => {
      addFile(defaultBookmarks);
      context.env = { CHROME_BOOKMARKS_PROFILE: 'Profile 9' };

      await expect(
        new ChromeBookmarksBackup(context).run({ homeDir, logDir: '/logs' }),
      ).rejects.toThrow('Chrome bookmarks file not found');
    });

    it('fails when the path override is missing and no default path exists', async () => {
      context.env = { CHROME_BOOKMARKS_PATH: '/home/user/does-not-exist/Bookmarks' };

      await expect(
        new ChromeBookmarksBackup(context).run({ homeDir, logDir: '/logs' }),
      ).rejects.toThrow('Chrome bookmarks file not found');
    });
  });
});
