const fs = require('fs');
const path = require('path');
const serverPkg = require('../package.json');

// `cd server && npm audit` used to report 64 findings (2 low, 40 moderate,
// 15 high, 7 critical) against server/'s own package.json/lockfile - see
// BACKLOG.md ("server/'s own `npm audit` reports 64 findings..."). A plain
// `npm audit fix` (no --force) resolved 27 of those within the existing
// declared ranges; this regression guard covers the one deliberate
// major-version bump made on top of that: `nodemailer` 9.x -> 11.4.1, which
// clears a dozen high-severity advisories (SMTP servername reuse, several
// ReDoS/backtracking DoS paths in its addressparser, and recipient-parsing
// bugs that can redirect mail to an unintended address).
//
// `server/utils/sendEmail.js` is the only call site in this codebase, and it
// only ever touches the stable `createTransport`/`sendMail` core API (never
// exercised under NODE_ENV=test - both integration tests and this module's
// own test-mode branch mock it out entirely), so the bump carries no known
// behavioural risk here despite being semver-major upstream.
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

describe('server/package.json - nodemailer audit fix', () => {
  it('declares nodemailer at a patched major version (>=11.4.1)', () => {
    expect(serverPkg.dependencies.nodemailer).toBeDefined();
    const pinned = serverPkg.dependencies.nodemailer.replace(/^[\^~]/, '');
    expect(isAtLeast(pinned, '11.4.1')).toBe(true);
  });
});

describe('server/package-lock.json - resolved nodemailer version', () => {
  const lockPath = path.join(__dirname, '..', 'package-lock.json');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));

  it('resolves nodemailer outside every known advisory range (<=10.1.3)', () => {
    const entry = lock.packages['node_modules/nodemailer'];
    expect(entry).toBeDefined();
    expect(isAtLeast(entry.version, '11.4.1')).toBe(true);
  });
});

describe('server/utils/sendEmail.js - still uses the stable nodemailer API', () => {
  it('createTransport/sendMail are still present on the resolved nodemailer module', () => {
    // eslint-disable-next-line global-require
    const nodemailer = require('nodemailer');
    expect(typeof nodemailer.createTransport).toBe('function');

    const transport = nodemailer.createTransport({ host: 'localhost', port: 25 });
    expect(typeof transport.sendMail).toBe('function');
  });
});
