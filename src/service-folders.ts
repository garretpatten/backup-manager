/**
 * Service folder routing shared by the Proton Drive upload and the external
 * drive copy: every known export archive is placed into a per-service
 * subfolder of the remote exports directory (e.g. a
 * `Google-Calendar-Export_*.zip` goes to `Exports/Google Calendar/`), and
 * browser bookmark exports go into a `Bookmarks` folder. Folder names match
 * the existing child folders in Proton Drive.
 */
export interface ServiceArchive {
  /** Filename prefix of the export archive, with trailing `_`. */
  prefix: string;
  /** Remote service subfolder the archive is placed into. */
  folder: string;
}

export const UPLOAD_ARCHIVE_SERVICES: ReadonlyArray<ServiceArchive> = [
  { prefix: 'Code-Export_', folder: 'Code' },
  { prefix: 'Notion-Export_', folder: 'Notion' },
  { prefix: 'Obsidian-Notes_', folder: 'Obsidian' },
  { prefix: 'Google-Calendar-Export_', folder: 'Google Calendar' },
  { prefix: 'Google-Tasks-Export_', folder: 'Google Tasks' },
  { prefix: 'Google-Contacts-Export_', folder: 'Google Contacts' },
  { prefix: 'Spotify-Export_', folder: 'Spotify' },
  { prefix: 'Todoist-Export_', folder: 'Todoist' },
];

/** Service folder the browser bookmark HTML/JSON exports are placed into. */
export const DRIVE_BOOKMARKS_FOLDER = 'Bookmarks';

/** Matches the uploadable archive zips by their filename prefixes. */
export function matchesUploadPattern(name: string): boolean {
  return UPLOAD_ARCHIVE_SERVICES.some(
    (service) => name.startsWith(service.prefix) && name.endsWith('.zip'),
  );
}

/**
 * Resolves the remote service folder an export filename uploads into, or
 * `undefined` when the file is not an uploadable archive.
 */
export function serviceFolderFor(name: string): string | undefined {
  return UPLOAD_ARCHIVE_SERVICES.find((service) => name.startsWith(service.prefix))?.folder;
}

/**
 * Resolves the service folder an export filename is filed under on the
 * external drive: known archives use their service folder, browser bookmark
 * exports use `Bookmarks`, and anything else is unclassified.
 */
export function driveServiceFolderFor(name: string): string | undefined {
  return (
    serviceFolderFor(name) ?? (name.includes('bookmarks') ? DRIVE_BOOKMARKS_FOLDER : undefined)
  );
}
