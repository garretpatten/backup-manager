import { createHash } from 'node:crypto';
import {
  copyExportFilesToExternalDrive,
  copyFileToExternalDrive,
  DEFAULT_DRIVE_EXPORTS_SUBPATH,
  formatExportDirName,
  moveZipToExportDir,
  resetExternalDriveMountCache,
  resolveDriveExportRoot,
  resolveDriveServiceExportDir,
  resolveExternalDriveLabel,
  resolveExternalDriveMount,
  resolveLocalExportDir,
  storeArchive,
  writeArchiveManifest,
} from '../../src/export-dir.js';
import { driveServiceFolderFor, serviceFolderFor } from '../../src/service-folders.js';
import { MockFileSystem, MockLogger } from '../test-helpers.js';

describe('export-dir helpers', () => {
  const date = new Date('2024-06-15T08:30:45Z');

  describe('formatExportDirName', () => {
    it('returns a dated Exports directory name', () => {
      expect(formatExportDirName(date)).toBe('Exports_2024-06-15');
    });
  });

  describe('resolveExternalDriveLabel', () => {
    it('returns the configured drive label', () => {
      expect(resolveExternalDriveLabel({ EXTERNAL_DRIVE_LABEL: 'Backup Drive' })).toBe(
        'Backup Drive',
      );
    });

    it('returns null when no label is configured', () => {
      expect(resolveExternalDriveLabel({})).toBeNull();
      expect(resolveExternalDriveLabel({ EXTERNAL_DRIVE_LABEL: '' })).toBeNull();
      expect(resolveExternalDriveLabel({ EXTERNAL_DRIVE_LABEL: '   ' })).toBeNull();
    });
  });

  describe('resolveLocalExportDir', () => {
    it('places the dated export dir under an Exports parent in homeDir by default', () => {
      expect(resolveLocalExportDir('/home/user', date)).toBe(
        '/home/user/Exports/Exports_2024-06-15',
      );
    });

    it('honors an absolute EXPORTS_DIR override', () => {
      expect(resolveLocalExportDir('/home/user', date, { EXPORTS_DIR: '/data/exports' })).toBe(
        '/data/exports/Exports_2024-06-15',
      );
    });

    it('expands a ~-relative EXPORTS_DIR against homeDir', () => {
      expect(resolveLocalExportDir('/home/user', date, { EXPORTS_DIR: '~/Backups/Exports' })).toBe(
        '/home/user/Backups/Exports/Exports_2024-06-15',
      );
    });

    it('treats a bare ~ EXPORTS_DIR as homeDir', () => {
      expect(resolveLocalExportDir('/home/user', date, { EXPORTS_DIR: '~' })).toBe(
        '/home/user/Exports_2024-06-15',
      );
    });

    it('falls back to ~/Exports when EXPORTS_DIR is blank', () => {
      expect(resolveLocalExportDir('/home/user', date, { EXPORTS_DIR: '   ' })).toBe(
        '/home/user/Exports/Exports_2024-06-15',
      );
    });
  });

  describe('resolveExternalDriveMount', () => {
    let fs: MockFileSystem;

    beforeEach(() => {
      fs = new MockFileSystem();
      resetExternalDriveMountCache();
    });

    it('finds the drive by the configured label under common mount points', async () => {
      fs.directories.add('/run/media/garret/Backup Drive');

      expect(
        await resolveExternalDriveMount(fs, {
          USER: 'garret',
          EXTERNAL_DRIVE_LABEL: 'Backup Drive',
        }),
      ).toBe('/run/media/garret/Backup Drive');
    });

    it('finds the drive under /Volumes on macOS', async () => {
      fs.directories.add('/Volumes/Backup Drive');

      expect(await resolveExternalDriveMount(fs, { EXTERNAL_DRIVE_LABEL: 'Backup Drive' })).toBe(
        '/Volumes/Backup Drive',
      );
    });

    it('returns null when no label is configured', async () => {
      fs.directories.add('/Volumes/T7 Shield');

      expect(await resolveExternalDriveMount(fs, {})).toBeNull();
    });

    it('returns null when the labeled drive is not mounted', async () => {
      expect(
        await resolveExternalDriveMount(fs, { EXTERNAL_DRIVE_LABEL: 'Backup Drive' }),
      ).toBeNull();
    });

    it('ignores a file that matches the volume label', async () => {
      fs.files.set('/Volumes/Backup Drive', 'not-a-directory');

      expect(
        await resolveExternalDriveMount(fs, { EXTERNAL_DRIVE_LABEL: 'Backup Drive' }),
      ).toBeNull();
    });

    it('skips user-scoped mount points when no user is known', async () => {
      fs.directories.add('/run/media/garret/Backup Drive');

      expect(
        await resolveExternalDriveMount(fs, { EXTERNAL_DRIVE_LABEL: 'Backup Drive' }),
      ).toBeNull();
    });

    it('falls back to LOGNAME for cron runs that do not set USER', async () => {
      fs.directories.add('/run/media/garret/Backup Drive');

      expect(
        await resolveExternalDriveMount(fs, {
          LOGNAME: 'garret',
          EXTERNAL_DRIVE_LABEL: 'Backup Drive',
        }),
      ).toBe('/run/media/garret/Backup Drive');
    });

    it('prefers USER and USERNAME over LOGNAME', async () => {
      fs.directories.add('/run/media/alice/Backup Drive');
      fs.directories.add('/run/media/bob/Backup Drive');

      expect(
        await resolveExternalDriveMount(fs, {
          USER: 'alice',
          USERNAME: 'bob',
          LOGNAME: 'carol',
          EXTERNAL_DRIVE_LABEL: 'Backup Drive',
        }),
      ).toBe('/run/media/alice/Backup Drive');
    });
  });

  describe('resolveDriveExportRoot', () => {
    it('resolves the exports root under the default Garret/Exports subpath', () => {
      expect(resolveDriveExportRoot('/run/media/garret/Backup Drive')).toBe(
        '/run/media/garret/Backup Drive/Garret/Exports',
      );
    });

    it('keeps the default drive subpath free of personal values', () => {
      expect(DEFAULT_DRIVE_EXPORTS_SUBPATH).toEqual(['Garret', 'Exports']);
    });

    it('honors an env override for the drive subpath', () => {
      expect(
        resolveDriveExportRoot('/run/media/garret/Backup Drive', {
          EXTERNAL_DRIVE_EXPORT_SUBPATH: 'Backup/Archives',
        }),
      ).toBe('/run/media/garret/Backup Drive/Backup/Archives');
    });

    it('tolerates leading and trailing slashes in the override', () => {
      expect(
        resolveDriveExportRoot('/run/media/garret/Backup Drive', {
          EXTERNAL_DRIVE_EXPORT_SUBPATH: '/Garret/Exports/',
        }),
      ).toBe('/run/media/garret/Backup Drive/Garret/Exports');
    });
  });

  describe('resolveDriveServiceExportDir', () => {
    it('places a service folder under the drive exports root', () => {
      expect(
        resolveDriveServiceExportDir('/run/media/garret/Backup Drive', 'Google Calendar'),
      ).toBe('/run/media/garret/Backup Drive/Garret/Exports/Google Calendar');
    });

    it('honors an env override for the drive subpath', () => {
      expect(
        resolveDriveServiceExportDir('/run/media/garret/Backup Drive', 'Notion', {
          EXTERNAL_DRIVE_EXPORT_SUBPATH: 'Backup/Archives',
        }),
      ).toBe('/run/media/garret/Backup Drive/Backup/Archives/Notion');
    });
  });

  describe('service folder routing', () => {
    it('maps every archive prefix to its service folder', () => {
      expect(serviceFolderFor('Code-Export_2024-06-15.zip')).toBe('Code');
      expect(serviceFolderFor('Notion-Export_2024-06-15.zip')).toBe('Notion');
      expect(serviceFolderFor('Obsidian-Notes_2024-06-15.zip')).toBe('Obsidian');
      expect(serviceFolderFor('Google-Calendar-Export_2024-06-15.zip')).toBe('Google Calendar');
      expect(serviceFolderFor('Google-Tasks-Export_2024-06-15.zip')).toBe('Google Tasks');
      expect(serviceFolderFor('Google-Contacts-Export_2024-06-15.zip')).toBe('Google Contacts');
      expect(serviceFolderFor('Spotify-Export_2024-06-15.zip')).toBe('Spotify');
      expect(serviceFolderFor('Todoist-Export_2024-06-15.zip')).toBe('Todoist');
      expect(serviceFolderFor('Unknown_2024-06-15.zip')).toBeUndefined();
      expect(serviceFolderFor('stray-notes.txt')).toBeUndefined();
    });

    it('routes bookmark exports to the Bookmarks folder on the drive', () => {
      expect(driveServiceFolderFor('chrome-bookmarks_2024-06-15.json')).toBe('Bookmarks');
      expect(driveServiceFolderFor('brave-bookmarks_2024-06-15.html')).toBe('Bookmarks');
      expect(driveServiceFolderFor('Notion-Export_2024-06-15.zip')).toBe('Notion');
      expect(driveServiceFolderFor('stray-notes.txt')).toBeUndefined();
    });
  });

  describe('moveZipToExportDir', () => {
    let fs: MockFileSystem;
    let logger: MockLogger;

    beforeEach(() => {
      fs = new MockFileSystem();
      logger = new MockLogger();
    });

    it('moves the zip into the export dir and removes the original', async () => {
      fs.files.set('/home/user/Notion-Export_2024-06-15.zip', 'zip-content');

      const destination = await moveZipToExportDir(
        fs,
        logger,
        '/home/user/Notion-Export_2024-06-15.zip',
        '/home/user/Exports/Exports_2024-06-15',
      );

      expect(destination).toBe(
        '/home/user/Exports/Exports_2024-06-15/Notion-Export_2024-06-15.zip',
      );
      expect(
        fs.files.get('/home/user/Exports/Exports_2024-06-15/Notion-Export_2024-06-15.zip'),
      ).toBe('zip-content');
      expect(fs.files.get('/home/user/Notion-Export_2024-06-15.zip')).toBeUndefined();
    });

    it('creates the export dir when it does not exist', async () => {
      fs.files.set('/home/user/Notion-Export_2024-06-15.zip', 'zip-content');

      await moveZipToExportDir(
        fs,
        logger,
        '/home/user/Notion-Export_2024-06-15.zip',
        '/home/user/Exports/Exports_2024-06-15',
      );

      expect(fs.directories.has('/home/user/Exports/Exports_2024-06-15')).toBe(true);
    });

    it('warns and returns the original path when the move fails', async () => {
      const destination = await moveZipToExportDir(
        fs,
        logger,
        '/home/user/missing.zip',
        '/home/user/Exports/Exports_2024-06-15',
      );

      expect(destination).toBe('/home/user/missing.zip');
      expect(logger.messages.some((m) => m.level === 'WARN')).toBe(true);
    });
  });

  describe('copyFileToExternalDrive', () => {
    let fs: MockFileSystem;
    let logger: MockLogger;

    beforeEach(() => {
      fs = new MockFileSystem();
      logger = new MockLogger();
    });

    it('copies the file into the destination dir', async () => {
      fs.files.set(
        '/home/user/Exports/Exports_2024-06-15/Notion-Export_2024-06-15.zip',
        'zip-content',
      );

      const ok = await copyFileToExternalDrive(
        fs,
        logger,
        '/home/user/Exports/Exports_2024-06-15/Notion-Export_2024-06-15.zip',
        '/run/media/garret/Backup Drive/Exports/Exports_2024-06-15',
      );

      expect(ok).toBe(true);
      expect(
        fs.files.get(
          '/run/media/garret/Backup Drive/Exports/Exports_2024-06-15/Notion-Export_2024-06-15.zip',
        ),
      ).toBe('zip-content');
    });

    it('warns and returns false when the copy fails', async () => {
      const ok = await copyFileToExternalDrive(
        fs,
        logger,
        '/home/user/Exports/Exports_2024-06-15/missing.zip',
        '/run/media/garret/Backup Drive/Exports/Exports_2024-06-15',
      );

      expect(ok).toBe(false);
      expect(logger.messages.some((m) => m.level === 'WARN')).toBe(true);
    });
  });

  describe('copyExportFilesToExternalDrive', () => {
    let fs: MockFileSystem;
    let logger: MockLogger;

    beforeEach(() => {
      fs = new MockFileSystem();
      logger = new MockLogger();
      resetExternalDriveMountCache();
    });

    it('copies bookmark exports into the Bookmarks folder when a labeled drive is mounted', async () => {
      fs.directories.add('/Volumes/Backup Drive');
      fs.files.set('/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html', 'html');
      fs.files.set('/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.json', 'json');

      await copyExportFilesToExternalDrive(fs, { EXTERNAL_DRIVE_LABEL: 'Backup Drive' }, logger, [
        '/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html',
        '/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.json',
      ]);

      expect(
        fs.files.get(
          '/Volumes/Backup Drive/Garret/Exports/Bookmarks/brave-bookmarks_2024-06-15.html',
        ),
      ).toBe('html');
      expect(
        fs.files.get(
          '/Volumes/Backup Drive/Garret/Exports/Bookmarks/brave-bookmarks_2024-06-15.json',
        ),
      ).toBe('json');
    });

    it('honors the drive subpath env override', async () => {
      fs.directories.add('/Volumes/Backup Drive');
      fs.files.set('/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html', 'html');

      await copyExportFilesToExternalDrive(
        fs,
        {
          EXTERNAL_DRIVE_LABEL: 'Backup Drive',
          EXTERNAL_DRIVE_EXPORT_SUBPATH: 'Backup/Archives',
        },
        logger,
        ['/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html'],
      );

      expect(
        fs.files.get(
          '/Volumes/Backup Drive/Backup/Archives/Bookmarks/brave-bookmarks_2024-06-15.html',
        ),
      ).toBe('html');
    });

    it('skips the external copy with an info log when no label is configured', async () => {
      fs.directories.add('/Volumes/T7 Shield');

      await copyExportFilesToExternalDrive(fs, {}, logger, [
        '/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html',
      ]);

      expect(
        fs.files.has('/Volumes/T7 Shield/Garret/Exports/Bookmarks/brave-bookmarks_2024-06-15.html'),
      ).toBe(false);
      expect(
        logger.messages.some(
          (m) => m.level === 'INFO' && m.message.includes('EXTERNAL_DRIVE_LABEL'),
        ),
      ).toBe(true);
      expect(logger.messages.some((m) => m.level === 'WARN')).toBe(false);
    });

    it('warns and skips the copy when the labeled drive is not mounted', async () => {
      fs.files.set('/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html', 'html');

      await copyExportFilesToExternalDrive(fs, { EXTERNAL_DRIVE_LABEL: 'Backup Drive' }, logger, [
        '/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html',
      ]);

      expect(logger.messages.some((m) => m.level === 'WARN')).toBe(true);
    });
  });

  describe('storeArchive', () => {
    let fs: MockFileSystem;
    let logger: MockLogger;

    const zipName = 'Notion-Export_2024-06-15.zip';
    const zipPath = `/home/user/${zipName}`;
    const localArchivePath = `/home/user/Exports/Exports_2024-06-15/${zipName}`;

    beforeEach(() => {
      fs = new MockFileSystem();
      logger = new MockLogger();
      resetExternalDriveMountCache();
      fs.files.set(zipPath, 'zip-content');
    });

    it('moves the zip into the local export dir', async () => {
      const archivePath = await storeArchive(fs, {}, logger, zipPath, '/home/user', date);

      expect(archivePath).toBe(localArchivePath);
      expect(fs.files.get(localArchivePath)).toBe('zip-content');
      expect(fs.files.get(zipPath)).toBeUndefined();
    });

    it('honors an EXPORTS_DIR override for the local export root', async () => {
      const archivePath = await storeArchive(
        fs,
        { EXPORTS_DIR: '/data/exports' },
        logger,
        zipPath,
        '/home/user',
        date,
      );

      expect(archivePath).toBe(`/data/exports/Exports_2024-06-15/${zipName}`);
      expect(fs.files.get(`/data/exports/Exports_2024-06-15/${zipName}`)).toBe('zip-content');
    });

    it('copies the archive into its service folder when a labeled drive is mounted', async () => {
      fs.directories.add('/Volumes/Backup Drive');

      await storeArchive(
        fs,
        { EXTERNAL_DRIVE_LABEL: 'Backup Drive' },
        logger,
        zipPath,
        '/home/user',
        date,
      );

      expect(fs.files.get(`/Volumes/Backup Drive/Garret/Exports/Notion/${zipName}`)).toBe(
        'zip-content',
      );
    });

    it('honors the drive subpath env override', async () => {
      fs.directories.add('/Volumes/Backup Drive');

      await storeArchive(
        fs,
        {
          EXTERNAL_DRIVE_LABEL: 'Backup Drive',
          EXTERNAL_DRIVE_EXPORT_SUBPATH: 'Backup/Archives',
        },
        logger,
        zipPath,
        '/home/user',
        date,
      );

      expect(fs.files.get(`/Volumes/Backup Drive/Backup/Archives/Notion/${zipName}`)).toBe(
        'zip-content',
      );
    });

    it('skips the external copy without failing when no label is configured', async () => {
      fs.directories.add('/Volumes/T7 Shield');

      const archivePath = await storeArchive(fs, {}, logger, zipPath, '/home/user', date);

      expect(archivePath).toBe(localArchivePath);
      expect(fs.files.get(localArchivePath)).toBe('zip-content');
      expect(
        logger.messages.some(
          (m) => m.level === 'INFO' && m.message.includes('EXTERNAL_DRIVE_LABEL'),
        ),
      ).toBe(true);
      expect(logger.messages.some((m) => m.level === 'WARN')).toBe(false);
    });

    it('warns and keeps the local archive when the labeled drive is not mounted', async () => {
      const archivePath = await storeArchive(
        fs,
        { EXTERNAL_DRIVE_LABEL: 'Backup Drive' },
        logger,
        zipPath,
        '/home/user',
        date,
      );

      expect(archivePath).toBe(localArchivePath);
      expect(fs.files.get(localArchivePath)).toBe('zip-content');
      expect(
        logger.messages.some((m) => m.level === 'WARN' && m.message.includes('Backup Drive')),
      ).toBe(true);
    });
  });

  describe('writeArchiveManifest', () => {
    let fs: MockFileSystem;
    let logger: MockLogger;

    const manifestPath = '/home/user/Exports/Exports_2024-06-15/manifest.sha256';
    const sha = (input: string): string => createHash('sha256').update(input).digest('hex');

    beforeEach(() => {
      fs = new MockFileSystem();
      logger = new MockLogger();
    });

    it('lists every archive in the dated export dir with its SHA-256, sorted', async () => {
      fs.files.set(
        '/home/user/Exports/Exports_2024-06-15/Notion-Export_2024-06-15.zip',
        'notion-zip',
      );
      fs.files.set('/home/user/Exports/Exports_2024-06-15/Code-Export_2024-06-15.zip', 'code-zip');

      await writeArchiveManifest(fs, {}, logger, '/home/user', date);

      expect(fs.files.get(manifestPath)).toBe(
        `${sha('code-zip')}  Code-Export_2024-06-15.zip\n` +
          `${sha('notion-zip')}  Notion-Export_2024-06-15.zip\n`,
      );
      expect(
        logger.messages.some(
          (m) => m.level === 'SUCCESS' && m.message.includes('Archive manifest written'),
        ),
      ).toBe(true);
    });

    it('ignores non-archive files and recognizes an uppercase .zip suffix', async () => {
      fs.files.set('/home/user/Exports/Exports_2024-06-15/Notes_2024-06-15.ZIP', 'notes-zip');
      fs.files.set(
        '/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html',
        '<html>bookmarks</html>',
      );
      fs.files.set(
        '/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.json',
        '{"roots":{}}',
      );

      await writeArchiveManifest(fs, {}, logger, '/home/user', date);

      expect(fs.files.get(manifestPath)).toBe(`${sha('notes-zip')}  Notes_2024-06-15.ZIP\n`);
    });

    it('honors an EXPORTS_DIR override for the local export root', async () => {
      fs.files.set('/data/exports/Exports_2024-06-15/Notion-Export_2024-06-15.zip', 'notion-zip');

      await writeArchiveManifest(fs, { EXPORTS_DIR: '/data/exports' }, logger, '/home/user', date);

      expect(fs.files.get('/data/exports/Exports_2024-06-15/manifest.sha256')).toBe(
        `${sha('notion-zip')}  Notion-Export_2024-06-15.zip\n`,
      );
    });

    it('skips with a warning when the export dir holds no archives', async () => {
      fs.directories.add('/home/user/Exports/Exports_2024-06-15');
      fs.files.set(
        '/home/user/Exports/Exports_2024-06-15/brave-bookmarks_2024-06-15.html',
        '<html>bookmarks</html>',
      );

      await writeArchiveManifest(fs, {}, logger, '/home/user', date);

      expect(fs.files.has(manifestPath)).toBe(false);
      expect(
        logger.messages.some((m) => m.level === 'WARN' && m.message.includes('No archives found')),
      ).toBe(true);
    });

    it('skips with a warning when the export dir does not exist', async () => {
      await writeArchiveManifest(fs, {}, logger, '/home/user', date);

      expect(fs.files.has(manifestPath)).toBe(false);
      expect(
        logger.messages.some((m) => m.level === 'WARN' && m.message.includes('No archives found')),
      ).toBe(true);
    });
  });
});
