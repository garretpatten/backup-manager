import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Reads the module's `package.json` (module root: `src/..`) so the default
 * HTTP User-Agent tracks the repository identity and version automatically
 * on every release. Returns null instead of throwing when the manifest is
 * unreadable or malformed — a missing version must not take down backups.
 */
function loadPackageIdentity(): { name: string; version: string } | null {
  try {
    const manifestPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '..',
      'package.json',
    );
    const parsed: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { name, version } = parsed as { name?: unknown; version?: unknown };
    if (typeof name !== 'string' || typeof version !== 'string') return null;
    if (name.length === 0 || version.length === 0) return null;
    return { name, version };
  } catch {
    return null;
  }
}

const identity = loadPackageIdentity();

/**
 * Default User-Agent: `<package name>/<package version>`, falling back to a
 * hardcoded `backup-manager/1.0` only when the manifest cannot be read.
 */
export const DEFAULT_USER_AGENT = identity
  ? `${identity.name}/${identity.version}`
  : 'backup-manager/1.0';

/**
 * Resolves the User-Agent for outgoing HTTP requests: the `HTTP_USER_AGENT`
 * environment override when set (users may embed a contact URL, which some
 * APIs such as GitLab appreciate), otherwise the package default.
 */
export function resolveUserAgent(env: NodeJS.ProcessEnv): string {
  const override = env.HTTP_USER_AGENT;
  return override !== undefined && override.trim().length > 0 ? override : DEFAULT_USER_AGENT;
}
