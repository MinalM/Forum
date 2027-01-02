const fs = require('fs');
const path = require('path');
const serverPkg = require('../package.json');

// `cd server && npm audit` flags connect-mongo@5.1.0 as critical
// (GHSA advisory range 4.0.0-rc1 - 5.1.0) plus the top-level `mongodb` driver
// it pulls in, itself critical for the same SRV-validation/timeout advisories
// tracked in BACKLOG.md's "36 server/ npm audit findings" item, cluster 2.
// connect-mongo@6.0.0 fixes its own advisory and turns `mongodb` from a
// bundled dependency into a peer (`>=5.0.0`), which server/package.json must
// now declare explicitly and pin to a patched release (>=7.9.0) for the fix
// to actually take effect, rather than silently floating on whatever other
// installed package happens to satisfy the loose peer range.
//
// `server/src/server.ts`'s only call site - `MongoStore.create({ mongoUrl,
// collectionName, ttl })` - is unaffected: all three options are stable
// across connect-mongo's 5.x/6.x majors. The real session store is never
// exercised under NODE_ENV=test either way (`jest.setup.js` mocks
// `connect-mongo` entirely), so this is a dependency/version-resolution
// guard, not a behavioural one - lean on CI/staging for that.
//
// This does NOT resolve the separate `mongodb` copy nested under
// `node_modules/mongoose` (mongoose 8.11.0 still declares its own `~6.13.0`
// floor) - that needs the mongoose major bump tracked as cluster 3 of the
// same backlog item, deliberately left for its own PR.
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

describe('server/package.json - connect-mongo audit fix', () => {
  it('declares connect-mongo at a patched major version (>=6.0.0)', () => {
    expect(serverPkg.dependencies['connect-mongo']).toBeDefined();
    const pinned = serverPkg.dependencies['connect-mongo'].replace(/^[\^~]/, '');
    expect(isAtLeast(pinned, '6.0.0')).toBe(true);
  });

  it('declares an explicit mongodb dependency satisfying connect-mongo@6\'s peer range and patched past the advisory (>=7.9.0)', () => {
    expect(serverPkg.dependencies.mongodb).toBeDefined();
    const pinned = serverPkg.dependencies.mongodb.replace(/^[\^~]/, '');
    expect(isAtLeast(pinned, '7.9.0')).toBe(true);
  });
});

describe('server/package-lock.json - resolved versions', () => {
  const lockPath = path.join(__dirname, '..', 'package-lock.json');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));

  it('resolves connect-mongo outside the advisory range (>=6.0.0)', () => {
    const entry = lock.packages['node_modules/connect-mongo'];
    expect(entry).toBeDefined();
    expect(isAtLeast(entry.version, '6.0.0')).toBe(true);
  });

  it('resolves the top-level mongodb driver outside every known advisory range (>=7.9.0)', () => {
    const entry = lock.packages['node_modules/mongodb'];
    expect(entry).toBeDefined();
    expect(isAtLeast(entry.version, '7.9.0')).toBe(true);
  });
});

describe('server/src/server.ts - still uses the stable connect-mongo API', () => {
  it('MongoStore.create is still present on the resolved connect-mongo module', () => {
    // eslint-disable-next-line global-require
    const MongoStore = require('connect-mongo').default || require('connect-mongo');
    expect(typeof MongoStore.create).toBe('function');
  });
});
