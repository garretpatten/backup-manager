import { ProtonDriveUpload, ProtonDriveUploadConfig } from '../../src/proton-drive-upload.js';
import { BackupContext } from '../../src/types.js';
import {
  MockCommandRunner,
  MockDateProvider,
  MockFileSystem,
  MockHttpClient,
  MockLogger,
} from '../test-helpers.js';

const HOME = '/home/user';
const EXPORT_ROOT = `${HOME}/Exports`;
const DAY_DIR = `${EXPORT_ROOT}/Exports_2026-01-01`;

describe('ProtonDriveUpload', () => {
  let fs: MockFileSystem;
  let runner: MockCommandRunner;
  let logger: MockLogger;
  let env: NodeJS.ProcessEnv;

  function makeContext(): BackupContext {
    return {
      logger,
      fs,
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
      dateProvider: new MockDateProvider(new Date('2026-06-15T08:30:45Z')),
      env,
      runner,
    };
  }

  function makeConfig(overrides?: Partial<ProtonDriveUploadConfig>): ProtonDriveUploadConfig {
    return {
      homeDir: HOME,
      logDir: '/logs',
      ...overrides,
    };
  }

  function uploadCommands(): Array<{ command: string; args: string[] }> {
    return runner.commands.filter(
      (call) => call.args[0] === 'filesystem' && call.args[1] === 'upload',
    );
  }

  beforeEach(() => {
    process.exitCode = undefined;
    fs = new MockFileSystem();
    runner = new MockCommandRunner();
    logger = new MockLogger();
    env = { HOME };
  });

  describe('file discovery', () => {
    it('uploads every matching export zip into its service folder, sorted', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Notion-Export_2026-01-01.zip`, 'zip');
      await fs.writeFile(`${DAY_DIR}/Code-Export_2026-01-01.zip`, 'zip');
      await fs.writeFile(`${DAY_DIR}/Google-Contacts-Export_2026-01-01.zip`, 'zip');
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2025-12-25`, { recursive: true });
      await fs.writeFile(`${EXPORT_ROOT}/Exports_2025-12-25/Obsidian-Notes_2025-12-25.zip`, 'zip');

      await new ProtonDriveUpload(makeContext()).run(makeConfig());

      const uploads = uploadCommands();
      expect(uploads).toHaveLength(4);
      expect(uploads.map((call) => call.args)).toEqual([
        [
          'filesystem',
          'upload',
          `${DAY_DIR}/Code-Export_2026-01-01.zip`,
          '/my-files/Exports/Code',
          '--file-conflict-strategy',
          'skip',
        ],
        [
          'filesystem',
          'upload',
          `${DAY_DIR}/Google-Contacts-Export_2026-01-01.zip`,
          '/my-files/Exports/Google Contacts',
          '--file-conflict-strategy',
          'skip',
        ],
        [
          'filesystem',
          'upload',
          `${DAY_DIR}/Notion-Export_2026-01-01.zip`,
          '/my-files/Exports/Notion',
          '--file-conflict-strategy',
          'skip',
        ],
        [
          'filesystem',
          'upload',
          `${EXPORT_ROOT}/Exports_2025-12-25/Obsidian-Notes_2025-12-25.zip`,
          '/my-files/Exports/Obsidian',
          '--file-conflict-strategy',
          'skip',
        ],
      ]);
      expect(process.exitCode).toBeUndefined();
      expect(
        logger.messages.some((m) => m.message.includes('Proton Drive upload completed: 4')),
      ).toBe(true);
    });

    it('discovers the deprecated spotify and todoist export zips into their folders', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Spotify-Export_2026-01-01.zip`, 'zip');
      await fs.writeFile(`${DAY_DIR}/Todoist-Export_2026-01-01.zip`, 'zip');

      await new ProtonDriveUpload(makeContext()).run(makeConfig({ maxFilesPerCommand: 1 }));

      const uploads = uploadCommands();
      expect(uploads.map((call) => call.args[2])).toEqual([
        `${DAY_DIR}/Spotify-Export_2026-01-01.zip`,
        `${DAY_DIR}/Todoist-Export_2026-01-01.zip`,
      ]);
      expect(uploads.map((call) => call.args[3])).toEqual([
        '/my-files/Exports/Spotify',
        '/my-files/Exports/Todoist',
      ]);
    });

    it('skips non-matching entries: directories, manifests, and unknown files', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.mkdir(`${DAY_DIR}/Code-Export_2026-01-01`, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Code-Export_2026-01-01/README.md`, 'unpacked file');
      await fs.writeFile(`${DAY_DIR}/manifest.sha256`, 'digest');
      await fs.writeFile(`${DAY_DIR}/stray-notes.txt`, 'noise');

      await new ProtonDriveUpload(makeContext()).run(makeConfig());

      expect(uploadCommands()).toEqual([]);
      expect(
        logger.messages.some((m) => m.message.includes('No matching export files found')),
      ).toBe(true);
    });

    it('matches nothing when the export root does not exist and still exits 0', async () => {
      await new ProtonDriveUpload(makeContext()).run(makeConfig());

      expect(uploadCommands()).toEqual([]);
      expect(logger.messages.some((m) => m.level === 'WARN')).toBe(true);
      expect(process.exitCode).toBeUndefined();
    });
  });

  describe('CLI invocation', () => {
    it('ensures the destination and service folders exist before uploading', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Code-Export_2026-01-01.zip`, 'zip');
      runner.setResponse('proton-drive', ['filesystem', 'info', '/my-files/Exports'], {
        stdout: 'not found',
        stderr: '',
        exitCode: 1,
      });
      runner.setResponse('proton-drive', ['filesystem', 'info', '/my-files/Exports/Code'], {
        stdout: 'not found',
        stderr: '',
        exitCode: 1,
      });

      await new ProtonDriveUpload(makeContext()).run(makeConfig());

      const created = runner.commands.filter(
        (call) =>
          call.command === 'proton-drive' &&
          call.args[0] === 'filesystem' &&
          call.args[1] === 'create-folder',
      );
      expect(created.map((call) => [call.args[2], call.args[3]])).toEqual([
        ['/my-files', 'Exports'],
        ['/my-files/Exports', 'Code'],
      ]);
    });

    it('does not create the destination folder when it already exists', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Code-Export_2026-01-01.zip`, 'zip');

      await new ProtonDriveUpload(makeContext()).run(makeConfig());

      expect(runner.commands.some((call) => call.args[1] === 'create-folder')).toBe(false);
    });

    it('fails with an auth hint when the destination folder cannot be created', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Code-Export_2026-01-01.zip`, 'zip');
      runner.setResponse('proton-drive', ['filesystem', 'info', '/my-files/Exports'], {
        stdout: '',
        stderr: '',
        exitCode: 1,
      });
      runner.setResponse('proton-drive', ['filesystem', 'create-folder', '/my-files', 'Exports'], {
        stdout: '',
        stderr: 'Error: not authenticated',
        exitCode: 1,
      });

      await expect(new ProtonDriveUpload(makeContext()).run(makeConfig())).rejects.toThrow(
        /Failed to create remote directory.*not authenticated.*auth login/,
      );
      expect(uploadCommands()).toEqual([]);
    });

    it('chunks same-service discoveries into consecutive invocations', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Code-Export_2026-01-01.zip`, 'zip');
      await fs.mkdir(`${EXPORT_ROOT}/Exports_2025-12-25`, { recursive: true });
      await fs.writeFile(`${EXPORT_ROOT}/Exports_2025-12-25/Code-Export_2025-12-25.zip`, 'zip');
      await fs.writeFile(`${DAY_DIR}/Notion-Export_2026-01-01.zip`, 'zip');

      await new ProtonDriveUpload(makeContext()).run(makeConfig({ maxFilesPerCommand: 2 }));

      const uploads = uploadCommands();
      expect(uploads).toHaveLength(2);
      expect(uploads[0].args).toEqual([
        'filesystem',
        'upload',
        `${EXPORT_ROOT}/Exports_2025-12-25/Code-Export_2025-12-25.zip`,
        `${DAY_DIR}/Code-Export_2026-01-01.zip`,
        '/my-files/Exports/Code',
        '--file-conflict-strategy',
        'skip',
      ]);
      expect(uploads[1].args).toEqual([
        'filesystem',
        'upload',
        `${DAY_DIR}/Notion-Export_2026-01-01.zip`,
        '/my-files/Exports/Notion',
        '--file-conflict-strategy',
        'skip',
      ]);
    });

    it('honors binary and remote dir config overrides', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Code-Export_2026-01-01.zip`, 'zip');
      await new ProtonDriveUpload(makeContext()).run(
        makeConfig({ binary: '/usr/local/bin/pd-cli', remoteDir: '/my-files/Backups' }),
      );

      expect(runner.commands[0]).toEqual({
        command: '/usr/local/bin/pd-cli',
        args: ['version'],
        options: undefined,
      });
      const upload = uploadCommands()[0];
      expect(upload.command).toBe('/usr/local/bin/pd-cli');
      expect(upload.args).toContain('/my-files/Backups/Code');
    });
  });

  describe('failure modes', () => {
    it('fails with install instructions when the CLI binary is missing', async () => {
      runner.setResponse('proton-drive', ['version'], {
        stdout: '',
        stderr: 'command not found',
        exitCode: 1,
      });

      await expect(new ProtonDriveUpload(makeContext()).run(makeConfig())).rejects.toThrow(
        /Proton Drive CLI not usable.*https:\/\/proton\.me\/download\/drive\/cli.*auth login/,
      );
      expect(uploadCommands()).toEqual([]);
    });

    it('fails with install instructions when the binary cannot be spawned at all', async () => {
      runner.setEffect('proton-drive', ['version'], () => {
        throw new Error('spawn proton-drive ENOENT');
      });

      await expect(new ProtonDriveUpload(makeContext()).run(makeConfig())).rejects.toThrow(
        /Proton Drive CLI not usable.*could not be executed.*https:\/\/proton\.me\/download\/drive\/cli/,
      );
      expect(uploadCommands()).toEqual([]);
    });

    it('continues uploading remaining chunks after a failed chunk and exits non-zero', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Code-Export_2026-01-01.zip`, 'zip');
      await fs.writeFile(`${DAY_DIR}/Notion-Export_2026-01-01.zip`, 'zip');
      await fs.writeFile(`${DAY_DIR}/Obsidian-Notes_2026-01-01.zip`, 'zip');
      runner.setResponse(
        'proton-drive',
        [
          'filesystem',
          'upload',
          `${DAY_DIR}/Code-Export_2026-01-01.zip`,
          '/my-files/Exports/Code',
          '--file-conflict-strategy',
          'skip',
        ],
        {
          stdout: '',
          stderr: 'quota exceeded',
          exitCode: 1,
        },
      );

      await expect(
        new ProtonDriveUpload(makeContext()).run(makeConfig({ maxFilesPerCommand: 1 })),
      ).rejects.toThrow(/Proton Drive upload failed for 1 of 3 upload invocation/);

      expect(uploadCommands()).toHaveLength(3);
      expect(
        logger.messages.some((m) => m.level === 'ERROR' && m.message.includes('quota exceeded')),
      ).toBe(true);
    });

    it('points at auth login when the CLI reports an authentication failure', async () => {
      await fs.mkdir(DAY_DIR, { recursive: true });
      await fs.writeFile(`${DAY_DIR}/Code-Export_2026-01-01.zip`, 'zip');
      runner.setResponse(
        'proton-drive',
        [
          'filesystem',
          'upload',
          `${DAY_DIR}/Code-Export_2026-01-01.zip`,
          '/my-files/Exports/Code',
          '--file-conflict-strategy',
          'skip',
        ],
        {
          stdout: '',
          stderr: 'Error: not authenticated',
          exitCode: 1,
        },
      );

      await expect(new ProtonDriveUpload(makeContext()).run(makeConfig())).rejects.toThrow(
        /upload failed.*auth login/,
      );
    });
  });

  describe('wiring', () => {
    it('scans the EXPORTS_DIR root when set', async () => {
      env.EXPORTS_DIR = '~/BackupExports';
      await fs.mkdir(`${HOME}/BackupExports/Exports_2026-01-01`, { recursive: true });
      await fs.writeFile(
        `${HOME}/BackupExports/Exports_2026-01-01/Code-Export_2026-01-01.zip`,
        'zip',
      );

      await new ProtonDriveUpload(makeContext()).run(makeConfig());

      expect(uploadCommands()[0].args).toContain(
        `${HOME}/BackupExports/Exports_2026-01-01/Code-Export_2026-01-01.zip`,
      );
    });
  });
});
