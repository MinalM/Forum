const fs = require('fs');
const path = require('path');
const rootPkg = require('../../package.json');

// Root `npm audit` used to report 3 findings, all inside Jest's own `glob`
// dependency chain (test-discovery/coverage tooling, never reachable by
// production traffic) - see BACKLOG.md. `glob@10.5.0` had its own code bugs
// (AbortSignal bypass, includeChildMatches leak, childrenIgnored bypass) and
// pulled in vulnerable `minimatch`/`brace-expansion`. Plain `npm audit fix`
// could not apply the fix because the patched `minimatch` range sits outside
// what `glob@10.5.0` itself declares, so an `overrides.glob` entry is needed.
//
// `minimatch@3.1.5` (nodemon's own, unrelated to glob) must keep the old
// callable `brace-expansion` API (1.x/2.x) - `brace-expansion@5.x` rewrote
// its export to a named-export module (`{ expand }`), which is not callable
// and breaks nodemon's glob matching at runtime. Only the nested
// `minimatch@3.1.5` resolution may be pinned to `brace-expansion` 2.x; the
// generic top-level override must stay on the 5.x line for everything else.
function parseVersion(version) {
  const [major, minor, patch] = version.split('.').map(Number);
  return { major, minor, patch };
}

function isAtLeast(version, minVersion) {
  const a = parseVersion(version);
  const b = parseVersion(minVersion);
  if (a.major !== b.major) return a.major > b.major;
  if (a.minor !== b.minor) return a.minor > b.minor;
  return a.patch >= b.patch;
}

describe('root package.json "overrides" - glob/minimatch/brace-expansion audit fix', () => {
  const { overrides } = rootPkg;

  it('pins glob to a version with no known advisories (>=15.0.14)', () => {
    expect(overrides.glob).toBeDefined();
    const pinned = overrides.glob.replace(/^[\^~]/, '');
    expect(isAtLeast(pinned, '15.0.14')).toBe(true);
  });

  it('pins brace-expansion to a patched version (>=2.1.7) specifically under minimatch@3.1.5, not generically', () => {
    const scoped = overrides['minimatch@3.1.5'];
    expect(scoped).toBeDefined();
    const pinned = scoped['brace-expansion'].replace(/^[\^~]/, '');
    expect(isAtLeast(pinned, '2.1.7')).toBe(true);

    // The generic top-level brace-expansion override must stay below major
    // 3 in that one spot's "^2.0.2"-style spirit isn't required, but it must
    // not be the same value as the generic 5.x override - otherwise nothing
    // is actually scoped and minimatch@3.1.5 would get brace-expansion@5.x.
    const generic = overrides['brace-expansion'].replace(/^[\^~]/, '');
    expect(parseVersion(generic).major).toBeGreaterThanOrEqual(5);
    expect(parseVersion(pinned).major).toBeLessThan(3);
  });
});

describe('package-lock.json - resolved glob/minimatch/brace-expansion versions', () => {
  const lockPath = path.join(__dirname, '..', '..', 'package-lock.json');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));

  function resolvedVersion(pkgPath) {
    const entry = lock.packages[pkgPath];
    return entry && entry.version;
  }

  it('resolves glob itself outside every advisory range (9.0.0 - 15.0.13)', () => {
    const version = resolvedVersion('node_modules/glob');
    expect(version).toBeDefined();
    expect(isAtLeast(version, '15.0.14')).toBe(true);
  });

  it("resolves glob's own minimatch outside its advisory range (7.0.0 - 11.0.7)", () => {
    const version = resolvedVersion('node_modules/glob/node_modules/minimatch');
    expect(version).toBeDefined();
    expect(isAtLeast(version, '11.0.8')).toBe(true);
  });

  it('resolves the callable-API minimatch (3.1.5, nodemon) with a patched brace-expansion (>=2.1.7) still on the old major', () => {
    expect(resolvedVersion('node_modules/minimatch')).toBe('3.1.5');
    const beVersion = resolvedVersion(
      'node_modules/minimatch/node_modules/brace-expansion'
    );
    expect(beVersion).toBeDefined();
    expect(isAtLeast(beVersion, '2.1.7')).toBe(true);
    expect(parseVersion(beVersion).major).toBeLessThan(3);

    // Regression guard for the breaking change this override exists to
    // avoid: brace-expansion@5.x no longer exports a callable default, which
    // would silently break minimatch@3.1.5 (and therefore nodemon) at
    // runtime instead of failing `npm audit`.
    // eslint-disable-next-line import/no-dynamic-require, global-require
    const braceExpansion = require(
      '../../node_modules/minimatch/node_modules/brace-expansion'
    );
    expect(typeof braceExpansion).toBe('function');
  });
});
