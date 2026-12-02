import { DEFAULT_USER_AGENT, resolveUserAgent } from '../../src/user-agent.js';

describe('resolveUserAgent', () => {
  it('exposes the package identity as the default agent', () => {
    // Derived from package.json name and version so releases update it.
    expect(DEFAULT_USER_AGENT).toMatch(/^backup-manager\/\d+\.\d+\.\d+$/);
  });

  it('uses the package default when the override is unset', () => {
    expect(resolveUserAgent({})).toBe(DEFAULT_USER_AGENT);
  });

  it('uses the package default when the override is empty', () => {
    expect(resolveUserAgent({ HTTP_USER_AGENT: '' })).toBe(DEFAULT_USER_AGENT);
  });

  it('uses the package default when the override is whitespace only', () => {
    expect(resolveUserAgent({ HTTP_USER_AGENT: '   ' })).toBe(DEFAULT_USER_AGENT);
  });

  it('honors a non-empty override verbatim', () => {
    expect(resolveUserAgent({ HTTP_USER_AGENT: 'my-backup/2.0 (+https://example.com/me)' })).toBe(
      'my-backup/2.0 (+https://example.com/me)',
    );
  });
});
