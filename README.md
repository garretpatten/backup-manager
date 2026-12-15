<!-- markdownlint-disable MD033 MD041 -->

<p align="center">
    <img src="https://img.shields.io/badge/backup--manager-1d4ed8?style=for-the-badge&logo=github&logoColor=white&labelColor=0f172a" alt="backup-manager project badge" />
</p>

<h1 align="center">Backup Manager</h1>

<p align="center"><strong>Backup tooling for personal code, notes, bookmarks, and Google services.</strong></p>

<p align="center">
  TypeScript backup jobs run individually or through one orchestrator, on macOS/Linux,<br />
  exporting dated local archives and optional external-drive copies.
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/garretpatten/backup-manager?style=flat-square" alt="License" /></a>
  <img src="https://img.shields.io/badge/runtime-Node.js%2024%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 24 or newer" />
  <img src="https://img.shields.io/badge/language-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
</p>

<p align="center">
  <a href="https://github.com/garretpatten/backup-manager/actions/workflows/tests.yaml"
      ><img src="https://img.shields.io/github/actions/workflow/status/garretpatten/backup-manager/tests.yaml?branch=master&label=tests&logo=github&style=flat-square" alt="Tests workflow status"
  /></a>
  <a href="https://github.com/garretpatten/backup-manager/actions/workflows/quality-checks.yaml"
      ><img src="https://img.shields.io/github/actions/workflow/status/garretpatten/backup-manager/quality-checks.yaml?branch=master&label=quality&logo=github&style=flat-square" alt="Quality checks workflow status"
  /></a>
  <a href="https://github.com/garretpatten/backup-manager/actions/workflows/security-guardrails.yaml"
      ><img src="https://img.shields.io/github/actions/workflow/status/garretpatten/backup-manager/security-guardrails.yaml?branch=master&label=security&logo=github&style=flat-square" alt="Security guardrails workflow status"
  /></a>
</p>

<!-- markdownlint-enable MD033 MD041 -->

---

## Overview

Backup Manager backs up code repositories, Notion workspaces, browser bookmarks,
Obsidian notes, and Google Calendar, Tasks, Contacts, and Photos into dated local
archives. Each service backup is an independent job with its own shell wrapper and
`npm run backup:*` entry point; `run-all` orchestrates them in one unattended pass.
The implementation is TypeScript with all I/O behind mockable interfaces, so the
backup logic is unit-testable without real API calls or git operations.

This project graduated from the `backups` module of
[garretpatten/system-scripts](https://github.com/garretpatten/system-scripts), which
now consumes it as a git submodule at `backups/` with the same `npm run backup:*`
entry points. Checked out standalone, this repository is self-contained; mounted as
a submodule, configuration (`.env`) is read from the consuming repository root and
logs land in the submodule's `logs/` directory, exactly as before the extraction.

## Features

- **Code backups**: local zipped clones of all non-archived GitHub repositories and
  full mirrors pushed to GitLab, with cleanup of stale GitLab mirrors
- **Notion export**: all accessible pages and databases as Markdown in nested
  folders mirroring the workspace, zipped per run
- **Browser bookmarks**: Brave and Chrome bookmarks converted to Netscape HTML with
  dated JSON copies
- **Obsidian notes**: the Obsidian vault (default `~/Notes/`, configurable via
  `OBSIDIAN_NOTES_DIR`) zipped with its folder structure intact
- **Google Calendar, Tasks, and Contacts**: complete JSON exports via read-only
  OAuth scopes, zipped per run, with a one-time interactive authorization flow that
  stores the refresh token for unattended runs
- **Google Photos**: Takeout archive download with resume and verification, merged
  into a flat, deduplicated library tracked by a SHA-256 state manifest
- **Spotify export** (deprecated, disabled by default): user profile plus
  every playlist with its tracks and metadata as JSON, zipped per run, with a
  one-time OAuth authorization helper
- **Todoist export** (deprecated, disabled by default): every task, project,
  and label as JSON via the REST v1 API, zipped per run and failing loudly
  on fetch errors
- **Proton Drive upload** (optional, disabled by default): uploads the export
  archives to an `Exports` folder in Proton Drive via the official Proton
  Drive CLI, idempotently skipping files that are already uploaded
- **Retention** (optional): prunes dated `Exports_*` directories and
  timestamped `logs/` files older than a configured number of days — local
  copies only, Proton Drive and external-drive copies are never pruned, and
  nothing is deleted unless the retention days are set
- **Orchestration**: `run-all` executes the steps listed in `backups.json`
  sequentially, skips disabled steps and steps missing credentials, and
  reports per-step status with combined logging

## Project structure

- **`src/`** — TypeScript source code
  - `local-backup.ts` — Local GitHub repository backup
  - `gitlab-mirror.ts` — GitHub to GitLab mirror
  - `gitlab-mirror-cleanup.ts` — Remove stale GitLab mirrors
  - `notion-backup.ts` — Notion Markdown export
  - `brave-bookmarks-backup.ts` — Brave bookmarks HTML/JSON export
  - `chrome-bookmarks-backup.ts` — Chrome bookmarks HTML/JSON export
  - `obsidian-notes-backup.ts` — Obsidian notes zip backup
  - `google-calendar-backup.ts` — Google Calendar export
  - `google-tasks-backup.ts` — Google Tasks export
  - `google-contacts-backup.ts` — Google Contacts export
  - `google-photos-backup.ts` — Google Photos Takeout backup (download,
    extract, merge)
  - `spotify-backup.ts` — Spotify profile and playlist export (deprecated)
  - `spotify-auth.ts` — Spotify OAuth 2.0 token refresh and one-time
    authorization helper (deprecated)
  - `todoist-backup.ts` — Todoist tasks/projects/labels export (deprecated)
  - `proton-drive-upload.ts` — Upload export archives to Proton Drive via
    the official Proton Drive CLI
  - `retention.ts` — Opt-in local pruning of expired export directories
    and timestamped logs
  - `run-all.ts` — Config-driven orchestrator running the steps listed in
    `backups.json`
  - `status.ts` — Last-run status report for `npm run status`
  - `run-state.ts` — Last-run state file (`logs/backups-last-run.json`)
    read/write and staleness thresholds
  - `run-lock.ts` — Orchestrated-run lockfile with stale-lock detection
  - `backup-config.ts` — `backups.json` resolution, parsing, and validation
  - `backup-steps.ts` — Registry of orchestrated step descriptors (name,
    required credentials, kind, config assembly)
  - `github.ts`, `gitlab.ts`, `notion.ts`, `spotify.ts`, `todoist.ts` — API clients
  - `google-calendar.ts`, `google-tasks.ts`, `google-contacts.ts` — Google API clients
  - `google-auth.ts` — Shared Google OAuth 2.0 token refresh
  - `google-photos-download.ts`, `google-photos-takeout.ts`,
    `google-photos-state.ts`, `google-photos-merge.ts`,
    `google-photos-media-fs.ts` — Google Photos Takeout pipeline modules
  - `logger.ts`, `env.ts`, `fs.ts`, `http.ts`, `git.ts`, `archive.ts`,
    `export-dir.ts` — shared abstractions
- **`__tests__/unit/`** — Vitest unit tests with mocked I/O
- **`code/`** — Backward-compatible shell wrappers
  - `code-backup-local.sh` — Thin wrapper around `local-backup.ts`
  - `code-backup-gitlab.sh` — Thin wrapper around `gitlab-mirror.ts`
  - `code-backup-gitlab-cleanup.sh` — Thin wrapper around `gitlab-mirror-cleanup.ts`
- **`notion/`** — Backward-compatible shell wrapper
  - `notion-backup.sh` — Thin wrapper around `notion-backup.ts`
- **`brave-bookmarks/`** — Backward-compatible shell wrapper
  - `brave-bookmarks-backup.sh` — Thin wrapper around `brave-bookmarks-backup.ts`
- **`chrome-bookmarks/`** — Backward-compatible shell wrapper
  - `chrome-bookmarks-backup.sh` — Thin wrapper around `chrome-bookmarks-backup.ts`
- **`obsidian-notes/`** — Backward-compatible shell wrapper
  - `obsidian-notes-backup.sh` — Thin wrapper around `obsidian-notes-backup.ts`
- **`google-calendar/`** — Backward-compatible shell wrapper
  - `google-calendar-backup.sh` — Thin wrapper around
    `google-calendar-backup.ts`
- **`google-tasks/`** — Backward-compatible shell wrapper
  - `google-tasks-backup.sh` — Thin wrapper around `google-tasks-backup.ts`
- **`google-contacts/`** — Backward-compatible shell wrapper
  - `google-contacts-backup.sh` — Thin wrapper around `google-contacts-backup.ts`
- **`google-photos/`** — Google Photos Takeout backup
  - `google-photos-backup.sh` — Thin wrapper around `google-photos-backup.ts`
- **`spotify/`** — Deprecated Spotify backup wrappers
  - `spotify-backup.sh` — Thin wrapper around `spotify-backup.ts`
  - `spotify-auth.sh` — Thin wrapper around `spotify-auth.ts`
- **`todoist/`** — Deprecated Todoist backup wrapper
  - `todoist-backup.sh` — Thin wrapper around `todoist-backup.ts`
- **`proton-drive/`** — Proton Drive upload wrapper
  - `proton-drive-upload.sh` — Thin wrapper around `proton-drive-upload.ts`
- **`retention/`** — Retention wrapper
  - `retention-prune.sh` — Thin wrapper around `retention.ts`
- **`run-all.sh`** — Thin wrapper around `run-all.ts`
- **`backups.json`** — Committed orchestrator configuration: the ordered
  list of backup steps and their enable state

## Running Tests

The test suite uses Vitest with mocked HTTP, file-system, git, and archive
clients so no real API calls or git operations are performed.

```bash
npm test
```

Run the TypeScript compiler in check-only mode:

```bash
npm run typecheck
```

---

## Requirements

The backups module is implemented in TypeScript and runs on Node.js. The original
shell entry points are now thin wrappers around the TypeScript implementation.

- Node.js 20+
- `npm` (or `pnpm`/`yarn`)
- Bash shell (version 4.0+) for the wrapper scripts

**Code backups also require:**

- `git`
- `zip` (local backup only)

**Notion and Google backups also require:**

- `zip`

**Proton Drive upload also requires (optional; only for `npm run
proton:upload` and `npm run backup:all-with-proton`):**

- the official [Proton Drive CLI](https://proton.me/download/drive/cli)
  binary on `PATH`, with a one-time `proton-drive auth login`

### Installing Dependencies

**Node.js dependencies:**

```bash
npm install
```

**System dependencies (macOS using Homebrew):**

```bash
brew install git curl zip
```

**Ubuntu/Debian:**

```bash
sudo apt update
sudo apt install git curl zip
```

**CentOS/RHEL:**

```bash
sudo yum install git curl zip
```

---

## Export Archives & External Drive Copy

All export-producing backups write their output files into a dated directory
instead of directly into the home directory: the zip-producing backups
(`code`, `notion`, `obsidian-notes`, `google-calendar`, `google-tasks`,
`google-contacts`, and — when enabled — the deprecated `spotify` and
`todoist`) write their zips, and the bookmarks backups write their HTML/JSON
exports:

- **Local**: `~/Exports/Exports_YYYY-MM-DD/` by default. Set `EXPORTS_DIR`
  (absolute or `~`-relative) to relocate the local export root.
- **External drive**: set `EXTERNAL_DRIVE_LABEL` to the volume label of an
  external drive (e.g. `T7 Shield`) and each export file is also copied into
  a per-service subfolder of `<mount>/<subpath>/` (`/Volumes/<label>/...` on
  macOS, `/run/media/<user>/<label>/...` on Linux): service folders such as
  `Notion/` or `Google Calendar/` for the archive zips, and `Bookmarks/` for
  the browser bookmark exports. The subpath defaults to `Garret/Exports`;
  set `EXTERNAL_DRIVE_EXPORT_SUBPATH` (e.g. `Backup/Archives`) to override
  it.

When `EXTERNAL_DRIVE_LABEL` is unset, the external copy is skipped with an
informational log and only the local export files are written. When the label
is set, the drive is located by volume label at the usual mount points; the
label directory must exist as a directory at one of those locations and is
trusted as-is. The mount is probed once per process run and the result is
reused by all backups in that run. If the drive is not attached, the local
export files are still written and the external copy is skipped with a
warning. If the external copy fails, the backup continues — the local export
files are the source of truth. Dated `Exports_*` directories are never
cleaned up automatically unless you opt in to the optional retention step
(see [Retention](#retention-retentionretention-prunesh)), which prunes only
the local copies — never Proton Drive or the external drive.

Every produced zip is verified with `zip -T` before the backup step reports
success, so a corrupted archive fails the step loudly instead of surfacing at
restore time. After each archive lands, the dated export directory's
`manifest.sha256` is rewritten to list every archive with its SHA-256 digest
in `sha256sum -c` compatible form, so a later restore can re-verify content
independently of this tool:

```bash
cd ~/Exports/Exports_YYYY-MM-DD && sha256sum -c manifest.sha256
```

---

## Proton Drive Upload (`proton-drive/proton-drive-upload.sh`)

Uploads the local export archives to an `Exports` folder at the root of your
Proton Drive (`/my-files/Exports`) using the official
[Proton Drive CLI](https://proton.me/blog/proton-drive-cli). This is an
additive step on top of the backups: the local exports remain where they are
today, and nothing is uploaded unless you run the upload.

### Proton Drive Upload Features

- Discovers every known export archive in the dated `Exports_*` directories
  under the export root: `Code-Export_*.zip`, `Notion-Export_*.zip`,
  `Obsidian-Notes_*.zip`, `Google-Calendar-Export_*.zip`,
  `Google-Tasks-Export_*.zip`, `Google-Contacts-Export_*.zip`,
  `Spotify-Export_*.zip`, and `Todoist-Export_*.zip`
- Uploads each archive into its service subfolder of `/my-files/Exports`
  (`Code`, `Notion`, `Obsidian`, `Google Calendar`, `Google Tasks`,
  `Google Contacts`, `Spotify`, `Todoist`), chunked into consecutive
  invocations for large same-service backlogs
- Is idempotent: files that already exist at the destination are skipped
  (`--file-conflict-strategy skip`), so re-runs are cheap no-ops
- Ensures the destination and service folders exist (probed via
  `filesystem info`, created via `filesystem create-folder` when missing), so
  a fresh account works without a manual web-app step
- Continues with the remaining files when one upload fails and exits
  non-zero, so a partial cloud copy is never mistaken for success
- Exits `0` without uploading anything when no matching export files exist

### Proton Drive Upload Prerequisites

- The official **Proton Drive CLI** binary, downloaded from
  <https://proton.me/download/drive/cli> and available on `PATH` (or pointed
  to via `PROTON_DRIVE_BIN`). Runs on macOS, Windows, and Linux.
- One-time interactive sign-in: `proton-drive auth login` (browser-based;
  the session is stored in the OS secret store — Keychain on macOS,
  Credential Manager on Windows, libsecret on Linux).
- Headless Linux: libsecret needs a secret service (GNOME Keyring/KWallet)
  and typically a D-Bus session — wrap cron runs in `dbus-run-session --`
  or use the CLI's `PROTON_DRIVE_CREDENTIALS_STORE=pass` mode.

### Proton Drive Upload Usage

```bash
# Standalone upload of all discovered export files, any time after a backup
npm run proton:upload

# Or via the wrapper
./proton-drive/proton-drive-upload.sh
```

To run all backups and then upload in one pass, see
[Run All Backups](#run-all-backups) — `npm run backup:all-with-proton`.

### Proton Drive Upload Output

- **Remote**: `/my-files/Exports/<service>/` in your Proton Drive, one
  subfolder per service (override the parent with `PROTON_DRIVE_EXPORTS_DIR`)
- **Logs**: `logs/proton-drive-upload-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/proton-drive-errors-YYYYMMDD-HHMMSS.log`

---

## Retention (`retention/retention-prune.sh`)

Opt-in pruning of dated export directories and timestamped run logs. Both
retention windows are **off by default**: an unset, empty, zero, negative, or
invalid setting never deletes anything. The `retention` step ships enabled in
the committed `backups.json` but stays inert until a window is set in `.env`
— the per-machine windows are the deletion gate, so other deployments remain
safe by default.

Retention is deliberately **local-only**. It prunes exactly two things:

- dated `Exports_*` directories under the local export root (`~/Exports` or
  `EXPORTS_DIR`) whose name date is older than `EXPORT_RETENTION_DAYS` days
- timestamped `logs/*.log` files whose name date is older than
  `LOG_RETENTION_DAYS` days

and nothing else:

- It never deletes anything from **Proton Drive** — no delete command is
  issued at all — and never touches the **external drive copy** (e.g. the
  T7 Shield): the drive is not even probed.
- The current run's dated directory and today's log files are always kept,
  even when a window is active.
- An entry's age comes from its name (`Exports_YYYY-MM-DD`,
  `*-YYYYMMDD-HHMMSS.log`), never from filesystem timestamps, so copies and
  restores cannot reset it. With a daily cron pass this keeps the most
  recent N daily runs.
- Files that do not carry a parsable date — `backups-last-run.json`,
  `backups.lock`, `cron.log`, a stray `Exports_partial` — are never pruned
  and are skipped with an informational log.
- Every removal is reported, and a removal that fails is logged as a
  warning and never fails the backup run it is part of.

### Retention trade-off

An aggressive window deletes the only **local** copy of old exports. Once the
Proton Drive upload (or the external-drive copy) is the second copy, that is
exactly the point — it is what keeps `~/Exports` bounded. But with retention
enabled and no cloud or drive copy, an export older than the window exists
nowhere. Choose `EXPORT_RETENTION_DAYS` accordingly, and prefer enabling the
`proton-upload` step alongside it so the day's exports reach Proton Drive
before any local directory is pruned.

### Retention Usage

Standalone, any time (manual or its own cron entry):

```bash
npm run retention:prune

# Or via the wrapper
./retention/retention-prune.sh
```

The `retention` step ships enabled in the committed `backups.json`, so once a
window is set in `.env` it runs at the end of `npm run backup:all` — after
`proton-upload` in the default step order, so local pruning happens only after
the day's exports have been uploaded. A deployment that wants it off (a
submodule consumer, for example) sets `"enabled": false` for it in a
project-root `backups.json` copy.

### Retention Output

- **Logs**: `logs/retention-YYYYMMDD-HHMMSS.log`

---

## Environment Variables

Copy `.env.example` to `.env` in the project root and fill in your tokens:

```bash
cp .env.example .env
```

All backup scripts automatically load `.env` from the project root when present.
You can also export variables in your shell instead.

### Code backups

```bash
# Optional: access private GitHub repos
GITHUB_TOKEN="your_github_token"

# Optional: auto-detected if GITHUB_TOKEN is provided
GITHUB_USERNAME="your-username"

# Optional: use SSH for GitHub clones (default: false)
USE_GITHUB_SSH="false"
```

### GitLab mirror

```bash
# Required
GITLAB_TOKEN="your_gitlab_pat"
GITLAB_NAMESPACE="your-username"

# Optional
AUTO_CREATE_GITLAB_PROJECTS="true"
GITLAB_VISIBILITY="private"
GITLAB_HOST="https://gitlab.com"
BACKUP_ROOT="$HOME/GitHub-GitLab-Backup"
```

### Notion backup

```bash
# Required
NOTION_API_TOKEN="your_notion_integration_token"
```

To create a Notion integration token, visit
**Notion Settings & members → Integrations → Develop your own → New integration**.
After creating the integration, you must share each page or database you want to
export with the integration from its **Share** menu. The Notion API can only
access content explicitly shared with the integration.

### Google Calendar, Google Tasks, and Google Contacts backups

All Google backups share the same OAuth 2.0 credentials:

```bash
# Required
GOOGLE_CLIENT_ID="your_google_oauth_client_id"
GOOGLE_CLIENT_SECRET="your_google_oauth_client_secret"

# Required for `npm run backup:all`; filled in automatically by the first
# interactive run of an individual Google backup (see below)
GOOGLE_REFRESH_TOKEN=""

# Optional
GOOGLE_CALENDAR_SHOW_DELETED="false"
GOOGLE_TASKS_SHOW_COMPLETED="true"
GOOGLE_TASKS_SHOW_DELETED="true"
GOOGLE_TASKS_SHOW_HIDDEN="true"
```

Create an OAuth 2.0 **Desktop app** client in the
[Google Cloud Console](https://console.cloud.google.com/apis/credentials) and
enable the **Google Calendar API**, **Google Tasks API**, and **People API**
for the project.

You do not need to create a refresh token yourself. The first time you run a
Google backup individually (`npm run backup:google-calendar`,
`npm run backup:google-tasks`, or `npm run backup:google-contacts`), the
script starts a local listener, prints a
Google consent URL to open in your browser, and exchanges the authorization
for a refresh token that is saved to `.env`. The consent requests these
read-only scopes:

- `https://www.googleapis.com/auth/calendar.readonly`
- `https://www.googleapis.com/auth/contacts.other.readonly`
- `https://www.googleapis.com/auth/contacts.readonly`
- `https://www.googleapis.com/auth/tasks.readonly`

(`contacts.other.readonly` covers the auto-saved "Other contacts" that
`contacts.readonly` alone cannot read.)

**Note:** The OAuth app itself may be configured with broader permissions,
but these backups deliberately request only the read-only scopes above and
perform no writes to Google Calendar, Google Tasks, or Google Contacts. Do not
broaden `GOOGLE_BACKUP_SCOPES` in `src/google-auth.ts` to match the app.

**Existing installs — one-time re-authorization:** the saved
`GOOGLE_REFRESH_TOKEN` was granted before the contacts scopes were added, so
People API calls fail with `403 ... insufficient scopes` until you
re-authorize once. Remove `GOOGLE_REFRESH_TOKEN` from `.env` and run
`npm run backup:google-contacts` in an interactive terminal; the consent flow
re-requests all four scopes and saves the new token automatically.

Subsequent runs — including `npm run backup:all` and cron jobs — reuse the
saved token and run unattended. Until the token is saved, an orchestrated run
skips the Google steps as `SKIPPED (no credentials)` rather than starting the
interactive flow. If the refresh token is revoked or expires, `backup:all`
automatically re-runs the browser authorization flow (up to three attempts)
and saves the new token to `.env`. If you are not present to approve the
prompt, the authorization times out and the backup fails gracefully so the
rest of the orchestrated backups continue.

### Spotify backup (deprecated)

The Spotify module is ported from the retired standalone
[spotify-backup-tool](https://github.com/garretpatten/spotify-backup-tool) and
is disabled by default (`"enabled": false` in `backups.json`). Create an app
in the [Spotify developer dashboard](https://developer.spotify.com/dashboard)
to get the client credentials; use `http://127.0.0.1` as the redirect URI
(the helper binds an ephemeral loopback port).

```bash
# Required
SPOTIFY_CLIENT_ID="your_spotify_app_client_id"
SPOTIFY_CLIENT_SECRET="your_spotify_app_client_secret"

# Required; obtained by the one-time authorization helper below
SPOTIFY_REFRESH_TOKEN=""

# Optional tuning (defaults shown; the API caps playlists at 50, tracks at 100)
PLAYLIST_LIMIT="50"
TRACK_LIMIT="100"
```

You do not need to create a refresh token yourself. Run `npm run
auth:spotify` (or `./spotify/spotify-auth.sh`) once in an interactive
terminal: the helper starts a local listener, prints a Spotify consent URL
to open in your browser, and saves the refresh token to `.env`. The consent
requests only read scopes:

- `playlist-read-private`
- `playlist-read-collaborative`
- `user-library-read`
- `user-read-email`
- `user-read-private`

**Note:** a refresh token can rot (expire or be revoked) while the module
sits disabled — re-run the auth helper when you enable the step. Unlike the
Google modules, the orchestrated run never starts the interactive flow; a
dead token fails the step loudly instead.

### Todoist backup (deprecated)

The Todoist module is restored from `system-scripts` history and is disabled
by default (`"enabled": false` in `backups.json`).

```bash
# Required
TODOIST_API_TOKEN="your_todoist_api_token"
```

Create the token at **Todoist Settings → Integrations → Developer**. The
client speaks the current REST v1 API (`https://api.todoist.com/api/v1`,
cursor pagination, up to 200 items per page), but it has not been smoke-tested
against a live account since the restore — verify a standalone run works
before enabling the step in `backups.json`.

### Google Photos backup

The Google Photos backup does **not** use OAuth or the Photos Library API.
Google removed the `photoslibrary.readonly` scope in March 2025, so the only
sanctioned way to export an existing library is
[Google Takeout](https://takeout.google.com). This backup automates everything
after you request the export:

```bash
# Required for --mode download or --mode full: the download links from your
# Takeout export email ("Your Google data is ready"), comma-separated
GOOGLE_PHOTOS_TAKEOUT_URLS="https://takeout.googleapis.com/...,https://takeout.googleapis.com/..."

# Optional: defaults shown
GOOGLE_PHOTOS_SLICES_DIR="$HOME/Downloads/google-photos-takeout"
GOOGLE_PHOTOS_TARGET_DIR="$HOME/Pictures/Google Photos"
```

No API keys are required, and this backup is **not** part of `npm run
backup:all` because Takeout exports are generated by hand and expire after
about a week.

### Export archives

These variables control where export-producing backups store their output
files — zips and bookmarks HTML/JSON alike (see
[Export Archives & External Drive Copy](#export-archives--external-drive-copy)):

```bash
# Optional: local export root for dated Exports_* directories
# (absolute or ~-relative; default: ~/Exports)
EXPORTS_DIR=""

# Optional: volume label of an external drive to copy export files to.
# When unset, the external copy is skipped.
EXTERNAL_DRIVE_LABEL=""

# Optional: subpath on the external drive; each export file is copied into a
# per-service subfolder of it (default: Garret/Exports); ignored when
# EXTERNAL_DRIVE_LABEL is unset
EXTERNAL_DRIVE_EXPORT_SUBPATH=""
```

### Proton Drive upload

Optional configuration for `npm run proton:upload` and the `proton-upload`
orchestrated step (see
[Proton Drive Upload](#proton-drive-upload-proton-driveproton-drive-uploadsh)):

```bash
# Optional: Proton Drive CLI binary (default: proton-drive on PATH)
PROTON_DRIVE_BIN="proton-drive"

# Optional: remote upload destination (default: /my-files/Exports)
PROTON_DRIVE_EXPORTS_DIR="/my-files/Exports"
```

No tokens or secrets are stored in `.env` — authentication lives in the CLI's
OS secret store after the one-time `proton-drive auth login`. The local export
root that is scanned follows `EXPORTS_DIR` (below).

### Retention

Optional configuration for `npm run retention:prune` and the `retention`
orchestrated step (see
[Retention](#retention-retentionretention-prunesh)):

```bash
# Optional: age in days beyond which dated Exports_* directories are
# deleted from the LOCAL export root. Unset, empty, zero, negative, or
# invalid disables export pruning. The current run's dated directory is
# always kept, and neither the Proton Drive copy nor the external drive
# copy is ever pruned.
EXPORT_RETENTION_DAYS=""

# Optional: age in days beyond which timestamped logs/*.log files are
# deleted. Unset, empty, zero, negative, or invalid disables log pruning.
# Today's log files are always kept.
LOG_RETENTION_DAYS=""
```

### Orchestrator

Used by `npm run status`, which reports the last orchestrated run and warns
when backups may have stopped running:

```bash
# Optional: hours after which the last fully successful run is considered
# stale (default: 26 — one daily cron pass with slack)
BACKUP_STALENESS_HOURS="26"
```

---

## Local Code Backup (`code/code-backup-local.sh`)

Creates a local, zipped directory of all your non-archived GitHub repositories.

### Local Backup Features

- Fetches all non-archived repositories from your GitHub account
- Clones new repositories or updates existing ones to their latest default branch
- Creates a zip backup: `~/Exports/Exports_YYYY-MM-DD/Code-Export_YYYY-MM-DD.zip`
- Excludes `.git` directories and system files from the zip archive

### Local Backup Usage

```bash
./code/code-backup-local.sh
```

Or via npm:

```bash
npm run backup:code-local
```

### Local Backup Output

- **Local repositories**: `~/Code-Export_YYYY-MM-DD/`
- **Backup archive**: `~/Exports/Exports_YYYY-MM-DD/Code-Export_YYYY-MM-DD.zip`
- **Logs**: `logs/code-backup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/errors-YYYYMMDD-HHMMSS.log`

---

## GitLab Code Mirror (`code/code-backup-gitlab.sh`)

Mirrors all non-archived GitHub repositories to GitLab.

### GitLab Mirror Features

- Lists all non-archived GitHub repos you can access
- Creates/updates a local mirror clone (bare repo) for each
- Ensures a same-named GitLab project exists under your namespace
- Pushes all branches and tags to GitLab (GitHub's internal `refs/pull/*`
  refs are excluded)
- Self-heals GitLab protected branches that reject the mirror's force push
  (temporarily enables "Allowed to force push" for the push, then restores it)
- Automatically cleans up mirrors for repos that are archived or deleted on GitHub

### GitLab Mirror Usage

```bash
./code/code-backup-gitlab.sh
```

Or via npm:

```bash
npm run backup:code-gitlab
```

### How It Works

1. Fetches all non-archived repositories from GitHub
2. For each repository:
   - Creates/updates a local bare mirror clone
   - Checks if a GitLab project exists (creates it if
     `AUTO_CREATE_GITLAB_PROJECTS=true`)
   - Pushes all branches and tags to GitLab as a mirror (excluding GitHub's
     internal `refs/pull/*` refs)
3. Runs cleanup to remove mirrors for repos that are archived or no longer
   exist on GitHub

### Output

- **Local mirrors**: `$BACKUP_ROOT/mirrors/` (bare repos, reused across runs)
- **Logs**: `logs/gh-gl-backup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/gh-gl-errors-YYYYMMDD-HHMMSS.log`

---

## GitLab Mirror Cleanup (`code/code-backup-gitlab-cleanup.sh`)

Removes GitLab mirrors when their corresponding GitHub repository is archived or deleted.

### GitLab Mirror Cleanup Features

- Lists all GitHub repos, including archived ones
- Lists all projects in the configured GitLab namespace
- Deletes GitLab projects whose matching GitHub repo is archived or missing
- Skips cleanup if no GitHub repos are found, preventing accidental mass deletion

### GitLab Mirror Cleanup Usage

Run manually:

```bash
./code/code-backup-gitlab-cleanup.sh
```

Or via npm:

```bash
npm run backup:code-gitlab-cleanup
```

The cleanup also runs automatically as the final step of `backup:code-gitlab`.

### Cleanup Behavior

1. Fetches all repositories from GitHub (active and archived)
2. Fetches all projects in the configured GitLab namespace
3. For each GitLab project:
   - Keeps the project if a non-archived GitHub repo with the same name
     (raw or slugified, e.g. "My Repo" -> "my-repo") exists
   - Deletes the project if the matching GitHub repo is archived
   - Deletes the project if no matching GitHub repo exists

### Cleanup Output

- **Logs**: `logs/gh-gl-cleanup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/gh-gl-cleanup-errors-YYYYMMDD-HHMMSS.log`

---

## Notion Workspace Export (`notion/notion-backup.sh`)

Exports all pages and databases the integration can access as Markdown files in
nested folders that mirror the workspace structure.

### Notion Export Features

- Discovers pages and databases shared with the integration
- Builds a nested folder structure based on parent/child relationships
- Exports each page as a Markdown file with headings, lists, checkboxes, code
  blocks, quotes, and other basic blocks
- Exports each database as a Markdown file listing its entries and properties
- Ignores toggle block wrappers (their children are exported inline)
- Fails loudly: pages or databases that cannot be exported are logged as
  errors and the run exits non-zero instead of writing empty exports
- Creates a zip backup: `~/Exports/Exports_YYYY-MM-DD/Notion-Export_YYYY-MM-DD.zip`

### Notion Export Limitations

- The integration must be added to every page or database you want to export.
  Private content that is not shared with the integration will not be included.
- Advanced or proprietary Notion block types are rendered as comments or simple
  placeholders.
- Export speed is intentionally throttled to respect Notion API rate limits.

### Notion Export Usage

```bash
./notion/notion-backup.sh
```

Or via npm:

```bash
npm run backup:notion
```

### Notion Export Output

- **Backup archive**: `~/Exports/Exports_YYYY-MM-DD/Notion-Export_YYYY-MM-DD.zip`
- **Logs**: `logs/notion-backup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/notion-errors-YYYYMMDD-HHMMSS.log`

---

## Brave Bookmarks Export (`brave-bookmarks/brave-bookmarks-backup.sh`)

Converts the Brave Browser bookmarks file to Netscape Bookmark File Format HTML
and optionally keeps a dated JSON copy of the original profile data.

The step ships as `"enabled": false` in `backups.json`: the source lives in a
desktop browser profile, which headless backup hosts do not have. Run it via
the standalone wrapper on machines that do, or enable the step in a
project-level `backups.json` copy.

### Brave Bookmarks Export Features

- Detects the Brave bookmarks file on Linux or macOS
- Warns if Brave appears to be running (the file may be locked or stale)
- Converts the Chromium bookmarks JSON to valid Netscape HTML
- Preserves folder hierarchy and basic metadata (name, URL, dates)
- Leaves the original Brave profile data untouched
- Creates a dated JSON copy of the original file alongside the HTML export

### Brave Bookmarks Export Usage

```bash
./brave-bookmarks/brave-bookmarks-backup.sh
```

Or via npm:

```bash
npm run backup:brave-bookmarks
```

### Brave Bookmarks Export Output

- **HTML export**: `~/Exports/Exports_YYYY-MM-DD/brave-bookmarks_YYYY-MM-DD.html`
- **JSON copy**: `~/Exports/Exports_YYYY-MM-DD/brave-bookmarks_YYYY-MM-DD.json`
- **Logs**: `logs/brave-bookmarks-backup-YYYYMMDD-HHMMSS.log`

### Brave Bookmarks Source Overrides

By default the export reads the `Default` profile at
`~/.config/BraveSoftware/Brave-Browser/Default/Bookmarks` (Linux) or
`~/Library/Application Support/BraveSoftware/Brave-Browser/Default/Bookmarks`
(macOS). Two optional `.env` variables change where it looks:

- `BRAVE_BOOKMARKS_PROFILE` — back up another profile directory, for example
  `Profile 1`. The name replaces `Default` in the built-in Linux and macOS
  paths.
- `BRAVE_BOOKMARKS_PATH` — an explicit bookmarks file, absolute or
  `~`-relative, checked before the built-in paths (which stay as fallbacks).
  Useful for custom or non-standard installs.

```text
BRAVE_BOOKMARKS_PROFILE="Profile 1"
# or
BRAVE_BOOKMARKS_PATH="~/.var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser/Default/Bookmarks"
```

When neither is set, the source paths are exactly the defaults above.

---

## Chrome Bookmarks Export (`chrome-bookmarks/chrome-bookmarks-backup.sh`)

Converts the Google Chrome bookmarks file to Netscape Bookmark File Format HTML
and optionally keeps a dated JSON copy of the original profile data.

The step ships as `"enabled": false` in `backups.json`: the source lives in a
desktop browser profile, which headless backup hosts do not have. Run it via
the standalone wrapper on machines that do, or enable the step in a
project-level `backups.json` copy.

### Chrome Bookmarks Export Features

- Detects the Chrome bookmarks file on Linux or macOS
- Warns if Chrome appears to be running (the file may be locked or stale)
- Converts the Chromium bookmarks JSON to valid Netscape HTML
- Preserves folder hierarchy and basic metadata (name, URL, dates)
- Leaves the original Chrome profile data untouched
- Creates a dated JSON copy of the original file alongside the HTML export

### Chrome Bookmarks Export Usage

```bash
./chrome-bookmarks/chrome-bookmarks-backup.sh
```

Or via npm:

```bash
npm run backup:chrome-bookmarks
```

### Chrome Bookmarks Export Output

- **HTML export**: `~/Exports/Exports_YYYY-MM-DD/chrome-bookmarks_YYYY-MM-DD.html`
- **JSON copy**: `~/Exports/Exports_YYYY-MM-DD/chrome-bookmarks_YYYY-MM-DD.json`
- **Logs**: `logs/chrome-bookmarks-backup-YYYYMMDD-HHMMSS.log`

### Chrome Bookmarks Source Overrides

By default the export reads the `Default` profile at
`~/.config/google-chrome/Default/Bookmarks` (Linux, falling back to
`AccountBookmarks`) or
`~/Library/Application Support/Google/Chrome/Default/Bookmarks` (macOS,
falling back to `AccountBookmarks`). Two optional `.env` variables change
where it looks:

- `CHROME_BOOKMARKS_PROFILE` — back up another profile directory, for example
  `Profile 1`. The name replaces `Default` in the built-in Linux and macOS
  paths, including the `AccountBookmarks` fallbacks.
- `CHROME_BOOKMARKS_PATH` — an explicit bookmarks file, absolute or
  `~`-relative, checked before the built-in paths (which stay as fallbacks).
  Useful for custom or non-standard installs.

```text
CHROME_BOOKMARKS_PROFILE="Profile 1"
# or
CHROME_BOOKMARKS_PATH="~/snap/chromium/common/chromium/Default/Bookmarks"
```

When neither is set, the source paths are exactly the defaults above.

---

## Obsidian Notes Export (`obsidian-notes/obsidian-notes-backup.sh`)

Backs up the Obsidian notes vault, which defaults to `~/Notes/` and can be
relocated via `OBSIDIAN_NOTES_DIR`.

### Obsidian Notes Export Features

- Copies the entire vault directory preserving folder structure
- Creates a zip backup: `~/Exports/Exports_YYYY-MM-DD/Obsidian-Notes_YYYY-MM-DD.zip`
- Exits gracefully with a helpful message when the vault is not found

### Obsidian Notes Export Requirements

The Obsidian notes vault defaults to:

```text
$HOME/Notes/
```

To point the backup at a vault stored elsewhere, set `OBSIDIAN_NOTES_DIR` in
`.env` to an absolute path or a `~`-relative path:

```text
OBSIDIAN_NOTES_DIR="~/Documents/MyVault"
```

If the configured directory is not found, the script logs a warning naming the
configured path and exits without creating an archive.

### Obsidian Notes Export Usage

```bash
./obsidian-notes/obsidian-notes-backup.sh
```

Or via npm:

```bash
npm run backup:obsidian-notes
```

### Obsidian Notes Export Output

- **Backup archive**: `~/Exports/Exports_YYYY-MM-DD/Obsidian-Notes_YYYY-MM-DD.zip`
- **Logs**: `logs/obsidian-notes-backup-YYYYMMDD-HHMMSS.log`

---

## Google Calendar Export (`google-calendar/google-calendar-backup.sh`)

Exports all calendars visible to the authenticated user — including secondary
and shared calendars with at least reader access — together with their events.

### Google Calendar Export Features

- Guides you through a one-time Google authorization on first run and saves
  the refresh token to `.env`
- Discovers all calendars via the Calendar API (handles pagination)
- Exports every event per calendar, expanding recurring events into instances
- Optionally includes deleted/cancelled events
  (`GOOGLE_CALENDAR_SHOW_DELETED="true"`)
- Writes pretty-printed JSON files to a temporary directory
- Fails loudly: calendars whose events cannot be exported are logged as
  errors and the run exits non-zero instead of writing empty exports
- Creates a zip backup: `~/Exports/Exports_YYYY-MM-DD/Google-Calendar-Export_YYYY-MM-DD.zip`

### Google Calendar Export Usage

```bash
./google-calendar/google-calendar-backup.sh
```

Or via npm:

```bash
npm run backup:google-calendar
```

### Google Calendar Export Output

- **Backup archive**: `~/Exports/Exports_YYYY-MM-DD/Google-Calendar-Export_YYYY-MM-DD.zip`
- **Logs**: `logs/google-calendar-backup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/google-calendar-errors-YYYYMMDD-HHMMSS.log`

The zip contains a `calendars.json` index plus one directory per calendar with
`calendar.json` (metadata) and `events.json` (all events).

---

## Google Tasks Export (`google-tasks/google-tasks-backup.sh`)

Exports all task lists and tasks belonging to the authenticated user.

### Google Tasks Export Features

- Guides you through a one-time Google authorization on first run and saves
  the refresh token to `.env`
- Discovers all task lists via the Tasks API (handles pagination)
- Exports every task per list, including completed, deleted, and hidden tasks
  (configurable via `GOOGLE_TASKS_SHOW_COMPLETED`, `GOOGLE_TASKS_SHOW_DELETED`,
  and `GOOGLE_TASKS_SHOW_HIDDEN`)
- Writes pretty-printed JSON files to a temporary directory
- Fails loudly: task lists whose tasks cannot be exported are logged as
  errors and the run exits non-zero instead of writing empty exports
- Creates a zip backup: `~/Exports/Exports_YYYY-MM-DD/Google-Tasks-Export_YYYY-MM-DD.zip`

### Google Tasks Export Usage

```bash
./google-tasks/google-tasks-backup.sh
```

Or via npm:

```bash
npm run backup:google-tasks
```

### Google Tasks Export Output

- **Backup archive**: `~/Exports/Exports_YYYY-MM-DD/Google-Tasks-Export_YYYY-MM-DD.zip`
- **Logs**: `logs/google-tasks-backup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/google-tasks-errors-YYYYMMDD-HHMMSS.log`

The zip contains a `task-lists.json` index plus one directory per task list
with `task-list.json` (metadata) and `tasks.json` (all tasks).

---

## Google Contacts Export (`google-contacts/google-contacts-backup.sh`)

Exports every contact in the authenticated user's Google account, including
the labels (contact groups) index and the auto-saved "Other contacts".

### Google Contacts Export Features

- Guides you through a one-time Google authorization on first run and saves
  the refresh token to `.env`
- Exports every contact with all People API fields, including group
  memberships, so per-contact label membership is recoverable
- Exports the contact groups (labels) index and the "Other contacts"
  auto-saved by Gmail and Chat interactions
- Includes contact photos as metadata only: the photo URLs inside the JSON
  are captured, but the image bytes are not downloaded, and People API photo
  URLs are short-lived
- Writes pretty-printed JSON files to a temporary directory
- Fails loudly: collections that cannot be exported are logged as errors and
  the run exits non-zero instead of writing an empty export
- Creates a zip backup: `~/Exports/Exports_YYYY-MM-DD/Google-Contacts-Export_YYYY-MM-DD.zip`

### Google Contacts Export Usage

```bash
./google-contacts/google-contacts-backup.sh
```

Or via npm:

```bash
npm run backup:google-contacts
```

### Google Contacts Export Output

- **Backup archive**: `~/Exports/Exports_YYYY-MM-DD/Google-Contacts-Export_YYYY-MM-DD.zip`
- **Logs**: `logs/google-contacts-backup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/google-contacts-errors-YYYYMMDD-HHMMSS.log`

The zip contains three flat JSON files (no per-contact or per-label
directories):

- `contacts.json` — every contact from `people/me/connections`, all fields
  including group memberships
- `contact-groups.json` — the labels / contact groups index
- `other-contacts.json` — the auto-saved "Other contacts"

---

## Google Photos Backup (`google-photos/google-photos-backup.sh`)

Downloads a [Google Takeout](https://takeout.google.com) export of your Google
Photos library and merges it into a flat, deduplicated local directory. This is
a user-initiated backup (not part of `npm run backup:all`) because Takeout
export archives must be requested by hand and expire after about a week.

### Google Photos Backup Features

- Downloads every Takeout slice URL with resume support (`Range` requests keep
  `.part` progress across interrupted runs), exponential-backoff retries, and
  `Content-Length` verification
- Skips slices that are already fully downloaded
- Extracts `.zip`/`.tgz` slices via the system `tar`/`unzip` binaries
- Merges media into the target library, deduplicating by SHA-256 content hash —
  both within a run and against previous runs via a state manifest — so a
  repeat export months later only copies new photos
- Resolves filename collisions with `_1`, `_2` suffixes (same behavior as
  `media-scripts/flatten-photos.sh`)
- Records titles, capture timestamps, camera make/model, descriptions, and
  source albums in `.google-photos-state.json` inside the target directory
- Supports full, download-only, and merge-only runs plus dry-run previews

### Google Photos Backup Prerequisites

If you have never used Google Takeout before, follow these steps once per
export (roughly every six months):

1. Sign in to [takeout.google.com](https://takeout.google.com) with the Google
   account that holds your photos.
2. Click **Deselect all**, then scroll down and check **Google Photos**.
3. Click the button **All photo albums included** and make sure every album is
   checked, then click **OK**.
4. Click **Next step**. Choose:
   - **Send download link via email** as the delivery method
   - **Export once** as the frequency
   - **.zip** as the file type
   - **50 GB** as the archive size (largest available — fewer slices to
     download)
5. Click **Create export**. Google builds the archive in the background — for
   large libraries this takes hours to days. You can close the page; you will
   get an email when it is ready.
6. When the **"Your Google data is ready"** email arrives, open it and copy
   every download link it contains (right-click each download button and pick
   **Copy link address**). The same links are listed at
   [takeout.google.com](https://takeout.google.com) under **Previous exports**.
   They expire about a week after the export finishes.
7. Paste the links, comma-separated, into `GOOGLE_PHOTOS_TAKEOUT_URLS` in the
   project's `.env` file (copy the line from `.env.example` and fill in the
   URLs between the quotes).

Run the backup (below) before the links expire. To download manually instead,
place the archive files from the email into the slices directory yourself and
use `--mode merge`.

Remember the request again roughly every six months; the pipeline handles the
rest incrementally.

### Google Photos Backup Usage

```bash
# Full pipeline using GOOGLE_PHOTOS_TAKEOUT_URLS from .env (recommended)
npm run backup:google-photos

# One-shot with links passed inline instead of .env
./google-photos/google-photos-backup.sh --urls "https://takeout.googleapis.com/...,https://takeout.googleapis.com/..."

# Download slices only (run merge later, e.g. when disks are slower)
./google-photos/google-photos-backup.sh --mode download

# Merge archives already downloaded manually into the slices directory
./google-photos/google-photos-backup.sh --mode merge

# Preview without touching the target directory
./google-photos/google-photos-backup.sh --mode merge --dry-run

# Also keep the Takeout .json metadata files next to the media
./google-photos/google-photos-backup.sh --mode merge --keep-json
```

`GOOGLE_PHOTOS_TAKEOUT_URLS` must be set in `.env` (or passed via `--urls`)
for download runs; the directories can also be adjusted with
`GOOGLE_PHOTOS_SLICES_DIR` and
`GOOGLE_PHOTOS_TARGET_DIR` in `.env` (defaults:
`~/Downloads/google-photos-takeout` and `~/Pictures/Google Photos`).

### Google Photos Backup Output

- **Photo library**: `<target>/` — a flat, deduplicated copy of every photo and
  video in the library, plus the `.google-photos-state.json` manifest
- **Archives**: `<slices>/` — downloaded Takeout slices (kept for re-merge)
- **Logs**: `logs/google-photos-backup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/google-photos-errors-YYYYMMDD-HHMMSS.log`

### Google Photos Backup Caveats

- Takeout preserves original filenames and original quality; note that Google
  strips GPS data from photo EXIF metadata in the JSON sidecars
- Live albums are not kept in sync: album names are recorded in the state
  manifest metadata only, not recreated on disk
- Edited photos and motion photos arrive as separate files and are handled as
  independent content by the deduplication logic
- Exports expire after about a week; download slices before the links expire

---

## Spotify Backup (`spotify/spotify-backup.sh`)

> **Deprecated and disabled by default.** The step is registered in the
> orchestrator but ships as `"enabled": false` in `backups.json`; `npm run
backup:all` reports it as `SKIPPED (disabled)`. The standalone commands
> below bypass `backups.json` and always run.

Exports the user profile and every playlist of the authenticated user —
metadata plus full track listings — as JSON files, zipped into the dated
export directory. Ported from the retired standalone
[spotify-backup-tool](https://github.com/garretpatten/spotify-backup-tool)
onto this repository's interfaces with zero runtime dependencies (no
`spotify-web-api-node`, `archiver`, `dotenv`, or `fs-extra`).

### Spotify Backup Features

- Guides you through a one-time Spotify authorization via
  `npm run auth:spotify` (or `./spotify/spotify-auth.sh`) and saves the
  refresh token to `.env`; the first standalone `npm run backup:spotify`
  run also offers the same flow when no token is saved
- Exports the user profile as `profile.json`
- Exports every playlist (public and private, including collaborative ones
  visible to the account) with its tracks and metadata, one JSON file per
  playlist under `public/` or `private/`
- Preserves the original tool's track projection: name, artists, album
  (with release date and cover images), external URLs, duration, explicit
  flag, popularity, preview URL, and track/disc numbers
- Continues exporting the remaining playlists when one playlist fails and
  exits non-zero, so a partial export is never mistaken for success
- Creates a zip backup: `~/Exports/Exports_YYYY-MM-DD/Spotify-Export_YYYY-MM-DD.zip`

### Spotify Backup Usage

```bash
./spotify/spotify-backup.sh
```

Or via npm:

```bash
npm run backup:spotify
```

To (re)authorize first:

```bash
./spotify/spotify-auth.sh
# or
npm run auth:spotify
```

### Spotify Backup Output

- **Backup archive**: `~/Exports/Exports_YYYY-MM-DD/Spotify-Export_YYYY-MM-DD.zip`
- **Logs**: `logs/spotify-backup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/spotify-errors-YYYYMMDD-HHMMSS.log`

The zip contains `profile.json` plus `public/` and `private/` directories
with one JSON file per playlist.

---

## Todoist Backup (`todoist/todoist-backup.sh`)

> **Deprecated and disabled by default.** The step is registered in the
> orchestrator but ships as `"enabled": false` in `backups.json`; `npm run
backup:all` reports it as `SKIPPED (disabled)`. The standalone commands
> below bypass `backups.json` and always run.

Exports every Todoist task, project, and label as JSON files, zipped into
the dated export directory. Restored from `system-scripts` git history
(the module was removed there in commit `e1a6d2c`).

### Todoist Backup Features

- Paginates through the REST v1 API (`https://api.todoist.com/api/v1`) with
  the maximum page size of 200 and cursor-based continuation
- Writes `tasks.json`, `projects.json`, and `labels.json` into a dated
  export directory
- Fails loudly: a failed tasks, projects, or labels fetch fails the whole
  run — the old module swallowed project and label errors and wrote empty
  arrays, so a dead token produced an empty, successful-looking backup
- Stores the zip via the shared export-directory convention instead of
  dropping it in the home directory like the old module did
- Creates a zip backup: `~/Exports/Exports_YYYY-MM-DD/Todoist-Export_YYYY-MM-DD.zip`

### Todoist Backup Usage

```bash
./todoist/todoist-backup.sh
```

Or via npm:

```bash
npm run backup:todoist
```

### Todoist Backup Output

- **Backup archive**: `~/Exports/Exports_YYYY-MM-DD/Todoist-Export_YYYY-MM-DD.zip`
- **Logs**: `logs/todoist-backup-YYYYMMDD-HHMMSS.log`
- **Errors**: `logs/todoist-errors-YYYYMMDD-HHMMSS.log`

### Todoist Backup Caveats

- The restored client speaks the current cursor-based REST v1 pagination,
  but it has not been smoke-tested against a live Todoist account since the
  restore. Run it standalone once and check the output before enabling the
  step in `backups.json`.

---

## Run All Backups

To run every orchestrated backup in one unattended pass:

```bash
./run-all.sh
```

Or via npm:

```bash
npm run backup:all
npm run backups
```

To run all backups **and then upload the exports to Proton Drive** in one
pass (see [Proton Drive Upload](#proton-drive-upload-proton-driveproton-drive-uploadsh)):

```bash
npm run backup:all-with-proton
```

The orchestrator is config-driven: the step list, execution order, and
enable/disable state come from `backups.json` (below), while each step's
credentials and module settings come from `.env` and the environment. It runs
the steps sequentially, captures each backup's output in a combined log, and
reports the status of every step in a summary: `OK`, `FAILED`,
`SKIPPED (disabled)`, or `SKIPPED (no credentials)`. The run exits non-zero
when any executed step fails. The `code-gitlab` step includes the automatic
mirror cleanup.

### Orchestrator operability

- **Proton upload override**: `npm run backup:all-with-proton` passes
  `--upload-proton`, which runs the disabled-by-default `proton-upload`
  post step on that invocation only — after every backup step, even when
  some of them failed — and reports it in the summary. The run exits
  non-zero when any backup failed or the upload failed, so a cron caller
  can detect an incomplete cloud copy.
- **Dry-run preflight**: `./run-all.sh --dry-run` (or
  `npm run backup:all -- --dry-run`) lists every step as the run would
  handle it — `WOULD RUN`, `SKIPPED (disabled)`, or `SKIPPED (no
credentials)` — without executing anything, writing logs or state, or
  taking the run lock. A broken `backups.json` fails the preflight loudly
  before anything is listed, which is exactly what cron scheduling wants
  to know in advance.
- **Last-run state**: every orchestrated run writes
  `logs/backups-last-run.json` — the finish timestamp, the overall
  outcome, each step's status, and the timestamp of the last fully
  successful run (carried forward across failing runs).
- **Status**: `npm run status` prints the last run's timestamp, per-step
  outcome, and a staleness warning when the last fully successful run is
  older than `BACKUP_STALENESS_HOURS` (default 26). It exits non-zero
  when no run has been recorded, the last run failed, or backups are
  stale, so it doubles as a cron watchdog — a laptop that sleeps through
  its backup window surfaces as a stale warning instead of silence.
- **Locking**: a running orchestrated pass holds `logs/backups.lock`, and
  a second concurrent run refuses to start with a clear message. A lock
  left behind by a crashed run is detected (dead pid, or older than 24
  hours) and recovered automatically, so a crash cannot block future
  runs.

### backups.json

The committed `backups.json` at the repository root is the single
configuration mechanism for the orchestrator — an ordered list of steps, each
with an `enabled` flag:

```json
{
  "version": 1,
  "modules": [
    { "name": "code-local", "enabled": true },
    { "name": "code-gitlab", "enabled": true }
  ]
}
```

- **Ordering**: steps run in the order listed. The file is the only source of
  execution order; environment variables remain for credentials and
  per-module settings only.
- **Disabling a step**: set `"enabled": false` for an optional or deprecated
  step. The step never runs, its credentials are never checked, and the
  summary reports `SKIPPED (disabled)`.
- **Resolution**: `backups.json` is resolved exactly like `.env` (see
  `resolveProjectRoot()` in `src/backup-context.ts`): a copy at the project
  root — the consuming repository when this repo is mounted as a submodule,
  for example `system-scripts/backups` — wins wholesale over the committed
  module-root file, with no per-key merging. Submodule consumers thereby get
  a per-deployment enable state without dirtying the submodule working tree.
- **Validation**: the orchestrator fails loudly before running anything when
  the file is malformed, uses an unknown `version`, is missing at both
  resolution locations, lists a step name that is not in the registry (a typo
  or version drift), or omits a registered step — explicit listing is
  required, so there are no silent defaults.

### Orchestrated steps and credentials

The thirteen orchestrated steps and the credentials each requires:

| Step               | Required credentials                                                        |
| ------------------ | --------------------------------------------------------------------------- |
| `code-local`       | none (`GITHUB_TOKEN` optional for private repositories)                     |
| `code-gitlab`      | `GITLAB_TOKEN`, `GITLAB_NAMESPACE`                                          |
| `notion`           | `NOTION_API_TOKEN`                                                          |
| `brave-bookmarks`  | none                                                                        |
| `chrome-bookmarks` | none                                                                        |
| `obsidian-notes`   | none                                                                        |
| `google-calendar`  | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`          |
| `google-tasks`     | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`          |
| `google-contacts`  | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`          |
| `spotify`          | `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN`       |
| `todoist`          | `TODOIST_API_TOKEN`                                                         |
| `proton-upload`    | none (post step; the CLI binary and its sign-in are the prerequisites)      |
| `retention`        | none (post step; set the retention days in `.env` — unset or zero disables) |

The `spotify` and `todoist` steps are deprecated modules: both are
registered above but ship disabled (`"enabled": false`) in the committed
`backups.json`, so an orchestrated run reports them as `SKIPPED (disabled)`
without checking credentials. Flip the flag in your project-root
`backups.json` to re-enable either one; the standalone
`npm run backup:spotify` and `npm run backup:todoist` scripts bypass
`backups.json` entirely and always run.

The `proton-upload` and `retention` steps are the registry's two **post
steps**: both run after every backup step, even when some of them failed.
`proton-upload` ensures the exports of the backups that did succeed still
reach Proton Drive; it ships disabled, so plain `npm run backup:all` never
uploads anything — the step runs only via the `--upload-proton` invocation
override (`npm run backup:all-with-proton`) or by setting `"enabled": true`
for it in your project-root `backups.json`. `retention` (see
[Retention](#retention-retentionretention-prunesh)) ships **enabled** in the
committed `backups.json` and prunes expired local export directories and
logs — local-only, never Proton Drive or the external drive — but only where
`.env` sets `EXPORT_RETENTION_DAYS` and/or `LOG_RETENTION_DAYS`; it is
listed after `proton-upload` in the default step order so local pruning
happens after the day's uploads.

An enabled step whose credentials are unset or empty is skipped with a
warning — `SKIPPED (no credentials)` — instead of failing with confusing API
errors. That includes the Google steps, which need the saved
`GOOGLE_REFRESH_TOKEN` (run an individual Google backup once interactively to
create it; a revoked or expired token still triggers the automatic
re-authorization flow described above).

The two skip conditions are distinct signals for a cron operator:
`SKIPPED (disabled)` is intentional, while `SKIPPED (no credentials)` is a
misconfiguration to fix.

### Steps that are not orchestrated

`backups.json` lists the thirteen orchestrated steps only. These are not
registry steps, by design:

- `google-photos` — user-initiated: Takeout exports are requested by hand and
  expire after about a week, so a cron step would always fail.
- `gitlab-mirror-cleanup` — a composite tail of the `code-gitlab` step (also
  runnable standalone via `npm run backup:code-gitlab-cleanup`).

---

## Logging

All scripts create detailed logs in `logs/`:

**Local Backup:**

- `code-backup-YYYYMMDD-HHMMSS.log`
- `errors-YYYYMMDD-HHMMSS.log`

**GitLab Mirror:**

- `gh-gl-backup-YYYYMMDD-HHMMSS.log`
- `gh-gl-errors-YYYYMMDD-HHMMSS.log`

**GitLab Mirror Cleanup:**

- `gh-gl-cleanup-YYYYMMDD-HHMMSS.log`
- `gh-gl-cleanup-errors-YYYYMMDD-HHMMSS.log`

**Notion Export:**

- `notion-backup-YYYYMMDD-HHMMSS.log`
- `notion-errors-YYYYMMDD-HHMMSS.log`

**Brave Bookmarks Export:**

- `brave-bookmarks-backup-YYYYMMDD-HHMMSS.log`

**Chrome Bookmarks Export:**

- `chrome-bookmarks-backup-YYYYMMDD-HHMMSS.log`

**Obsidian Notes Export:**

- `obsidian-notes-backup-YYYYMMDD-HHMMSS.log`

**Google Calendar Export:**

- `google-calendar-backup-YYYYMMDD-HHMMSS.log`
- `google-calendar-errors-YYYYMMDD-HHMMSS.log`

**Google Tasks Export:**

- `google-tasks-backup-YYYYMMDD-HHMMSS.log`
- `google-tasks-errors-YYYYMMDD-HHMMSS.log`

**Google Contacts Export:**

- `google-contacts-backup-YYYYMMDD-HHMMSS.log`
- `google-contacts-errors-YYYYMMDD-HHMMSS.log`

**Google Photos Backup:**

- `google-photos-backup-YYYYMMDD-HHMMSS.log`
- `google-photos-errors-YYYYMMDD-HHMMSS.log`

**Spotify Export:**

- `spotify-backup-YYYYMMDD-HHMMSS.log`
- `spotify-errors-YYYYMMDD-HHMMSS.log`

**Todoist Export:**

- `todoist-backup-YYYYMMDD-HHMMSS.log`
- `todoist-errors-YYYYMMDD-HHMMSS.log`

**Proton Drive Upload:**

- `proton-drive-upload-YYYYMMDD-HHMMSS.log`
- `proton-drive-errors-YYYYMMDD-HHMMSS.log`

**Retention:**

- `retention-YYYYMMDD-HHMMSS.log`

**Orchestrator:**

- `backups-YYYYMMDD-HHMMSS.log`
- `backups-last-run.json` — machine-readable record of the last orchestrated
  run, read by `npm run status`
- `backups.lock` — run lock held only while an orchestrated run is executing

Logs include:

- Timestamped entries
- Color-coded output levels (INFO, SUCCESS, WARNING, ERROR)
- Detailed error messages
- Progress tracking
- Summary statistics

---

## Troubleshooting

### Common Issues

1. **"Missing required dependencies"**
   - Install missing tools using the commands above

2. **"Failed to fetch repositories from GitHub API"**
   - Check your internet connection
   - Verify GitHub API access
   - For private repos, ensure `GITHUB_TOKEN` is set correctly

3. **"Could not determine default branch"**
   - Repository might be empty or have no branches
   - Check repository permissions

4. **"Failed to clone/update repository"**
   - Check repository permissions
   - Verify SSH keys or authentication tokens
   - Check error log for specific details

5. **GitLab: "Could not find GitLab namespace"**
   - Verify `GITLAB_NAMESPACE` is set correctly
   - Ensure your GitLab token has proper permissions
   - Check that the namespace exists (username or group)

6. **GitLab: "Failed to push mirror"**
   - Verify `GITLAB_TOKEN` has `write_repository` scope
   - Check that the GitLab project exists or auto-create is enabled
   - Protected branches: GitLab protects a project's default branch by default
     and blocks force pushes to it. A mirror push must force-update a branch
     whenever its history has been rewritten upstream, so the script
     temporarily enables "Allowed to force push" for the affected branches
     via the Protected Branches API and restores the setting afterwards
     (requires the `api` scope; each flip-and-restore is logged)
   - Review error log for specific GitLab API errors

7. **Notion: "Set NOTION_API_TOKEN"**
   - Add your Notion integration token to `.env`
   - Ensure the integration has not been deleted or restricted

8. **Notion: "No pages or databases found"**
   - Share the pages and databases you want to export with your integration
   - The Notion API cannot access private content automatically

9. **Notion: "Notion API error"**
   - Check your internet connection
   - Verify the token is valid
   - Confirm the integration has access to the requested content
   - Review `logs/notion-errors-*.log` for details

10. **Brave Bookmarks: "Brave bookmarks file not found"**
    - Ensure Brave has been launched at least once so the profile directory exists
    - Check that the bookmarks file exists at
      `~/.config/BraveSoftware/Brave-Browser/Default/Bookmarks` (Linux) or
      `~/Library/Application Support/BraveSoftware/Brave-Browser/Default/Bookmarks`
      (macOS)
    - For a non-default profile or custom install, set
      `BRAVE_BOOKMARKS_PROFILE` or `BRAVE_BOOKMARKS_PATH` in `.env`

11. **Brave Bookmarks: "Brave appears to be running"**
    - This is a warning, not a fatal error
    - Close Brave and re-run the backup to ensure the bookmarks file is not locked

12. **Brave Bookmarks: "Failed to parse Brave bookmarks JSON"**
    - The Brave profile may be corrupted or the file may be partially written
    - Close Brave and try again
    - Review `logs/brave-bookmarks-backup-*.log` for details

13. **Chrome Bookmarks: "Chrome bookmarks file not found"**
    - Ensure Chrome has been launched at least once so the profile directory exists
    - Check that the bookmarks file exists at
      `~/.config/google-chrome/Default/Bookmarks` (Linux) or
      `~/Library/Application Support/Google/Chrome/Default/Bookmarks` (macOS)
    - For a non-default profile or custom install, set
      `CHROME_BOOKMARKS_PROFILE` or `CHROME_BOOKMARKS_PATH` in `.env`

14. **Chrome Bookmarks: "Chrome appears to be running"**
    - This is a warning, not a fatal error
    - Close Chrome and re-run the backup to ensure the bookmarks file is not locked

15. **Chrome Bookmarks: "Failed to parse Chrome bookmarks JSON"**
    - The Chrome profile may be corrupted or the file may be partially written
    - Close Chrome and try again
    - Review `logs/chrome-bookmarks-backup-*.log` for details

16. **Google: "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET"**
    - Add your Google OAuth 2.0 Desktop app credentials to `.env`

17. **Google: "SKIPPED (no credentials)" for the Google steps in `backup:all`**
    - The saved `GOOGLE_REFRESH_TOKEN` is missing (or `GOOGLE_CLIENT_ID` /
      `GOOGLE_CLIENT_SECRET` are unset)
    - Run `npm run backup:google-calendar`, `npm run backup:google-tasks`,
      or `npm run backup:google-contacts` once in an interactive terminal to
      complete the browser authorization; the token is saved to `.env`
      automatically

18. **Google: "Google OAuth token refresh failed"**
    - The saved refresh token may have been revoked or the OAuth client
      regenerated; `backup:all` now tries the interactive re-authorization flow
      automatically (up to three attempts) and saves the new token to `.env`
    - You can also remove `GOOGLE_REFRESH_TOKEN` from `.env` and run an
      individual Google backup once to re-authorize
    - Ensure the authorization was granted the `calendar.readonly`,
      `contacts.other.readonly`, `contacts.readonly`, and `tasks.readonly`
      scopes
    - Review `logs/google-calendar-errors-*.log`,
      `logs/google-tasks-errors-*.log`, or
      `logs/google-contacts-errors-*.log` for details

19. **Google: "Timed out waiting for Google authorization"**
    - Re-run the backup and complete the consent in your browser within five
      minutes; unattended `backup:all` runs will time out and continue with the
      remaining backups

20. **Google Contacts: "Request had insufficient authentication scopes"**
    - The saved refresh token predates the contacts scopes; remove
      `GOOGLE_REFRESH_TOKEN` from `.env` and run
      `npm run backup:google-contacts` once interactively to re-authorize
    - Also confirm the **People API** is enabled for the OAuth project in the
      Google Cloud Console
    - Review `logs/google-contacts-errors-*.log` for details

21. **Spotify: "Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET"**
    - Add your Spotify app credentials to `.env` (see the Spotify backup
      section above), then run `npm run auth:spotify` once interactively to
      save the refresh token

22. **Spotify: "Spotify OAuth token refresh failed"**
    - The saved refresh token has expired or been revoked — it can rot while
      the module sits disabled; re-run `npm run auth:spotify` to re-authorize
    - Review `logs/spotify-errors-*.log` for details

23. **Todoist: "Todoist API error"**
    - Verify `TODOIST_API_TOKEN` in `.env` (Todoist Settings → Integrations →
      Developer)
    - A failed tasks/projects/labels fetch fails the run by design; review
      `logs/todoist-errors-*.log` for details

24. **Proton Drive: "Proton Drive CLI not usable"**
    - Install the official CLI from
      <https://proton.me/download/drive/cli> and put it on `PATH`, or set
      `PROTON_DRIVE_BIN` to its location in `.env`
    - Then sign in once interactively: `proton-drive auth login`

25. **Proton Drive: upload fails with an authentication error**
    - The CLI session has expired or was never created — run
      `proton-drive auth login` once interactively
    - On headless Linux, libsecret needs a secret service and a D-Bus
      session (e.g. wrap the run in `dbus-run-session --`) or use the CLI's
      `PROTON_DRIVE_CREDENTIALS_STORE=pass` mode
    - Review `logs/proton-drive-errors-*.log` for details

26. **Obsidian Notes: "Obsidian notes directory not found"**
    - The backup looks for the vault at `~/Notes/` unless `OBSIDIAN_NOTES_DIR`
      is set in `.env`
    - Set `OBSIDIAN_NOTES_DIR` in `.env` to an absolute path or a `~`-relative
      path pointing at your vault
    - Make sure the configured directory exists and is readable

27. **Retention: expected entries were not pruned**
    - Check that the `retention` step is not disabled in your project-root
      `backups.json` (the committed config enables it) and the relevant
      `EXPORT_RETENTION_DAYS` / `LOG_RETENTION_DAYS` is set to a positive
      number
    - Only entries whose names carry a parsable date are ever pruned;
      anything else is skipped with an informational log
    - Review `logs/retention-*.log` for the per-entry skip reasons and
      removal summary

### Getting Help

Check the error log files for detailed error messages:

```bash
cat logs/errors-*.log
cat logs/gh-gl-errors-*.log
cat logs/notion-errors-*.log
```

---

## Automation

To run these scripts automatically, you can set up cron jobs:

```bash
# Edit crontab
crontab -e

# Run all backups daily at 2 AM
0 2 * * * cd /path/to/backup-manager && npm run backup:all

# Run individual backups
0 2 * * * cd /path/to/backup-manager && npm run backup:code-local
0 3 * * 0 cd /path/to/backup-manager && npm run backup:code-gitlab
0 4 * * * cd /path/to/backup-manager && npm run backup:notion
0 5 * * * cd /path/to/backup-manager && npm run backup:brave-bookmarks
0 6 * * * cd /path/to/backup-manager && npm run backup:chrome-bookmarks
0 7 * * * cd /path/to/backup-manager && npm run backup:obsidian-notes
0 8 * * * cd /path/to/backup-manager && npm run backup:google-calendar
0 9 * * * cd /path/to/backup-manager && npm run backup:google-tasks
0 10 * * * cd /path/to/backup-manager && npm run backup:google-contacts

# Google Photos backups are user-initiated (a fresh Takeout must be requested
# by hand, roughly twice a year), so there is no cron entry for them. When a
# new export is ready, set GOOGLE_PHOTOS_TAKEOUT_URLS in .env and run:
#   ./google-photos/google-photos-backup.sh --mode full
#
# The deprecated spotify and todoist modules ship disabled in backups.json;
# there is no cron entry for them either. Run them standalone only when
# needed, after setting their credentials:
#   npm run backup:spotify   # requires SPOTIFY_* credentials
#   npm run backup:todoist   # requires TODOIST_API_TOKEN

# Upload all export archives to Proton Drive daily at noon, after the
# overnight backups (or use backup:all-with-proton for one end-to-end pass):
0 12 * * * cd /path/to/backup-manager && npm run proton:upload
# 0 2 * * * cd /path/to/backup-manager && npm run backup:all-with-proton
#
# The proton-upload step needs the CLI's secret store; on headless Linux
# wrap the run in a D-Bus session, e.g.:
#   dbus-run-session -- npm run proton:upload
#
# Pruning runs as the final post step of backup:all (enabled in the
# committed backups.json, gated per machine by the EXPORT_RETENTION_DAYS /
# LOG_RETENTION_DAYS settings in .env, after proton-upload). The standalone
# prune below also works on its own schedule:
# 0 13 * * * cd /path/to/backup-manager && npm run retention:prune
```

**Note:** When using cron, make sure environment variables are available in
`.env` in the project root, or source them before running the script.

---

## Notes

### Repository Filtering

Code backup scripts only process **non-archived** repositories. Archived
repositories are automatically excluded.

### Private Repositories

- **Local backup**: Requires `GITHUB_TOKEN` to access private repos
- **GitLab mirror**: Requires both `GITHUB_TOKEN` (for GitHub) and
  `GITLAB_TOKEN` (for GitLab)

### SSH vs HTTPS

Code backup scripts support both SSH and HTTPS for GitHub operations:

- Set `USE_GITHUB_SSH="true"` to use SSH (requires SSH keys configured)
- Default is HTTPS with token authentication

### GitLab Project Creation

The GitLab mirror script can automatically create GitLab projects if they don't
exist:

- Set `AUTO_CREATE_GITLAB_PROJECTS="true"` (default)
- New projects will be created with visibility set by `GITLAB_VISIBILITY`
  (default: `private`)

### Submodules

For repositories with submodules, ensure they're properly initialized:

```bash
git submodule update --init --recursive
```

---

## Related

- [System Scripts](https://github.com/garretpatten/system-scripts) — the incubator
  repository this project graduated from; it consumes `backup-manager` as a submodule
- [GitHub API Documentation](https://docs.github.com/en/rest)
- [GitLab API Documentation](https://docs.gitlab.com/ee/api/)
- [Notion API Documentation](https://developers.notion.com/)
- [Google Calendar API Documentation](https://developers.google.com/calendar/api/v3/reference)
- [Google Tasks API Documentation](https://developers.google.com/tasks/reference/rest)
- [Google People API Documentation](https://developers.google.com/people/api/rest)
- [Spotify Web API Documentation](https://developer.spotify.com/documentation/web-api)
- [Todoist API Documentation](https://developer.todoist.com/api/v1)
- [Proton Drive CLI](https://proton.me/blog/proton-drive-cli) and its
  [support article](https://proton.me/support/drive-cli)
- [Git Personal Access Tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/creating-a-personal-access-token)
- [GitLab Personal Access Tokens](https://docs.gitlab.com/ee/user/profile/personal_access_tokens.html)

## Security

Security vulnerabilities are not tracked in public issues; see
[SECURITY.md](./SECURITY.md) for the disclosure process.

## License

MIT — see [LICENSE](./LICENSE).
