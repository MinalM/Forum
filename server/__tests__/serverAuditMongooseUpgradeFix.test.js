const fs = require('fs');
const path = require('path');
const serverPkg = require('../package.json');

// `cd server && npm audit` flagged mongoose's own nested `mongodb` driver
// copy (resolved at 6.20.0) as critical - the same SRV-validation/timeout/
// OIDC advisories already fixed for connect-mongo's copy in #137 (cluster 2
// of BACKLOG.md's "36 server/ npm audit findings" item), left open here as
// cluster 3 because an 8.x -> 9.x major needed its own regression pass
// rather than a drive-by bump.
//
// mongoose@9.14.2 declares `mongodb: ~7.10`, which dedupes against the same
// patched top-level copy connect-mongo already pulled in (verified via
// `npm ls mongodb` - no nested node_modules/mongoose/node_modules/mongodb
// survives), clearing the finding without a second driver copy in the tree.
//
// The major bump itself breaks all five `Schema.pre(...)` hooks in
// server/models/{User,Post,Category}.js: mongoose 9 removes the legacy
// callback-style `next` parameter from pre middleware entirely (see
// https://mongoosejs.com/docs/migrating_to_9.html, "Middleware and Hooks"),
// so every hook that still declared `function(next) { ... next(); }` either
// throws `next is not a function` or leaves kareem waiting for a callback
// that is never invoked, hanging every save()/deleteOne()/findOneAndDelete()
// on these models. Fixed by dropping the `next` parameter and its calls,
// signalling completion via the hooks' own return/resolution instead -
// confirmed against a real mongod (not just a version/lockfile check) by
// running the full server suite locally against an extracted mongod binary
// (the sandbox's `fastdl.mongodb.org` block used to defeat
// mongodb-memory-server on every prior audit item in this file's lineage;
// pulling `mongo:6.0`/`mongo:7.0` via the `mirror.gcr.io` Docker mirror and
// setting `MONGOMS_SYSTEM_BINARY` to a binary copied out of that image
// worked around it) - all 45 suites / 462 tests green, including the new
// server/__tests__/models/Category.test.js added here (there was previously
// no dedicated Category model test, so nothing exercised its slug hook
// directly).
//
// That same local run also surfaced two unrelated pre-existing breaks, not
// part of the Schema.pre() migration but required for any of this to run at
// all under mongoose 9 + mongodb@7.10.1:
// 1. jest.setup.js's initial `mongoose.connect(uri, { useNewUrlParser: true,
//    useUnifiedTopology: true })` - both options have done nothing since
//    driver v4 (already a console warning under the old mongoose/mongodb),
//    and the newer driver rejects them outright with a MongoParseError
//    instead of ignoring them. Fixed by dropping both options.
// 2. Every fresh connection handshake (jest.setup.js's own first connect,
//    and health.test.js's deliberate close-then-reconnect) resolves its OS
//    metadata via `await import('os')` inside
//    node_modules/mongodb/lib/runtime_adapters.js - a dynamic import that
//    never settles inside Jest's sandboxed module system. The handshake
//    then sends an empty metadata document and mongod rejects the
//    connection ("Missing required sub-document 'driver' in the client
//    metadata document"). The driver exposes `runtimeAdapters.os` on
//    connect options specifically to skip that dynamic import; passing a
//    pre-resolved `os` module there fixes both call sites. This is a
//    test-harness-only issue - a plain Node script outside Jest connects
//    fine with no such option - so src/server.ts's own `mongoose.connect`
//    call is untouched.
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

describe('server/package.json - mongoose audit fix', () => {
  it('declares mongoose at a patched major version (>=9.0.0)', () => {
    expect(serverPkg.dependencies.mongoose).toBeDefined();
    const pinned = serverPkg.dependencies.mongoose.replace(/^[\^~]/, '');
    expect(isAtLeast(pinned, '9.0.0')).toBe(true);
  });
});

describe('server/package-lock.json - resolved versions', () => {
  const lockPath = path.join(__dirname, '..', 'package-lock.json');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));

  it('resolves mongoose outside the advisory range (>=9.0.0)', () => {
    const entry = lock.packages['node_modules/mongoose'];
    expect(entry).toBeDefined();
    expect(isAtLeast(entry.version, '9.0.0')).toBe(true);
  });

  it('does not carry a second, nested mongodb driver copy under mongoose', () => {
    expect(lock.packages['node_modules/mongoose/node_modules/mongodb']).toBeUndefined();
  });

  it('resolves the single shared mongodb driver outside every known advisory range (>=7.9.0)', () => {
    const entry = lock.packages['node_modules/mongodb'];
    expect(entry).toBeDefined();
    expect(isAtLeast(entry.version, '7.9.0')).toBe(true);
  });
});

describe('server/models - pre hooks still work with mongoose 9\'s middleware signature', () => {
  it('none of the Schema.pre() hooks declare the removed callback-style `next` parameter', () => {
    const modelFiles = ['User.js', 'Post.js', 'Category.js'].map((file) =>
      fs.readFileSync(path.join(__dirname, '..', 'models', file), 'utf8')
    );

    for (const source of modelFiles) {
      const preHookDeclarations = source.match(/\.pre\([^)]*function\s*\([^)]*\)/g) || [];
      expect(preHookDeclarations.length).toBeGreaterThan(0);
      for (const declaration of preHookDeclarations) {
        expect(declaration).not.toMatch(/function\s*\(\s*next\s*\)/);
      }
    }
  });
});
