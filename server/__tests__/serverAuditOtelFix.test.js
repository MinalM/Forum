const fs = require('fs');
const path = require('path');
const serverPkg = require('../package.json');

// `cd server && npm audit` flags 33 findings (1 high on
// @opentelemetry/auto-instrumentations-node, 1 high on @opentelemetry/sdk-node,
// 1 high on @opentelemetry/propagator-jaeger, 1 high on
// @opentelemetry/exporter-prometheus, the rest moderate) across the entire
// OpenTelemetry dependency chain - tracked in BACKLOG.md's "36 server/ npm
// audit findings" item, cluster 1. Every one of them needs a major bump of
// the two direct deps (`auto-instrumentations-node` and `sdk-node`), which
// drags the whole transitive chain (`core`, `resources`, `sdk-metrics`,
// every `exporter-*`/`instrumentation-*` sub-package) to a patched release
// with it. `sdk-node@0.303.0` drops its own dependency on
// `@opentelemetry/sdk-trace-node` entirely (folded internally into a new
// `@opentelemetry/sdk-trace`), so that package - never imported directly in
// `src/` - was removed from `package.json` rather than forced into a peer
// range incompatible with the rest of the bumped chain; it no longer
// resolves anywhere in package-lock.json.
//
// `server/src/instrumentation/otel.ts`, `metrics.ts` and
// `server/src/routes/otel-diagnostics.ts` are the only call sites. They use
// only the long-stable top-level API - `new NodeSDK({ traceExporter,
// metricReaders, instrumentations, serviceName }).start()`/`.shutdown()`,
// `getNodeAutoInstrumentations(...)`, `new OTLPTraceExporter({ url, headers
// })`, `new OTLPMetricExporter({ url, headers })`, `new
// PeriodicExportingMetricReader({ exporter, exportIntervalMillis })`, `new
// WinstonInstrumentation()`, and `trace.getTracer(...)` /
// `metrics.getMeter(...)` from `@opentelemetry/api` - none of which moved
// across these majors, so this is a dependency/version-resolution guard, not
// a behavioural one. The SDK is never started under `NODE_ENV=test`
// (`src/index.ts` only calls `initTelemetry()` outside tests, and no Jest
// suite spins up a real OTLP collector), so lean on CI/staging to confirm
// traces/metrics still export correctly against a live collector.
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

function pinnedVersion(range) {
  return range.replace(/^[\^~]/, '');
}

describe('server/package.json - OpenTelemetry audit fix', () => {
  it('declares @opentelemetry/auto-instrumentations-node at a patched version (>=0.85.0)', () => {
    expect(serverPkg.dependencies['@opentelemetry/auto-instrumentations-node']).toBeDefined();
    expect(
      isAtLeast(pinnedVersion(serverPkg.dependencies['@opentelemetry/auto-instrumentations-node']), '0.85.0')
    ).toBe(true);
  });

  it('declares @opentelemetry/sdk-node at a patched version (>=0.303.0)', () => {
    expect(serverPkg.dependencies['@opentelemetry/sdk-node']).toBeDefined();
    expect(isAtLeast(pinnedVersion(serverPkg.dependencies['@opentelemetry/sdk-node']), '0.303.0')).toBe(true);
  });
});

describe('server/package-lock.json - resolved OpenTelemetry versions', () => {
  const lockPath = path.join(__dirname, '..', 'package-lock.json');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));

  // The whole chain the audit flags, each with its own advisory range.
  const minResolvedVersions = {
    '@opentelemetry/auto-instrumentations-node': '0.85.0',
    '@opentelemetry/sdk-node': '0.303.0',
    '@opentelemetry/instrumentation': '0.219.0',
    '@opentelemetry/instrumentation-winston': '0.54.0',
    '@opentelemetry/exporter-trace-otlp-http': '0.219.0',
    '@opentelemetry/exporter-metrics-otlp-http': '0.219.0',
    '@opentelemetry/core': '2.8.0',
    '@opentelemetry/resources': '2.8.0',
    '@opentelemetry/sdk-metrics': '2.8.0',
  };

  it('no longer resolves @opentelemetry/sdk-trace-node anywhere (folded into sdk-trace by sdk-node@0.303.0)', () => {
    expect(lock.packages['node_modules/@opentelemetry/sdk-trace-node']).toBeUndefined();
  });

  Object.entries(minResolvedVersions).forEach(([pkgName, minVersion]) => {
    it(`resolves ${pkgName} outside its advisory range (>=${minVersion})`, () => {
      const entry = lock.packages[`node_modules/${pkgName}`];
      expect(entry).toBeDefined();
      expect(isAtLeast(entry.version, minVersion)).toBe(true);
    });
  });
});

describe('OpenTelemetry call sites still use the stable top-level API', () => {
  it('@opentelemetry/sdk-node still exports NodeSDK with start/shutdown', () => {
    // eslint-disable-next-line global-require
    const { NodeSDK } = require('@opentelemetry/sdk-node');
    expect(typeof NodeSDK).toBe('function');
    expect(typeof NodeSDK.prototype.start).toBe('function');
    expect(typeof NodeSDK.prototype.shutdown).toBe('function');
  });

  it('@opentelemetry/auto-instrumentations-node still exports getNodeAutoInstrumentations', () => {
    // eslint-disable-next-line global-require
    const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
    expect(typeof getNodeAutoInstrumentations).toBe('function');
  });

  it('@opentelemetry/exporter-trace-otlp-http still exports OTLPTraceExporter', () => {
    // eslint-disable-next-line global-require
    const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
    expect(typeof OTLPTraceExporter).toBe('function');
  });

  it('@opentelemetry/exporter-metrics-otlp-http still exports OTLPMetricExporter', () => {
    // eslint-disable-next-line global-require
    const { OTLPMetricExporter } = require('@opentelemetry/exporter-metrics-otlp-http');
    expect(typeof OTLPMetricExporter).toBe('function');
  });

  it('@opentelemetry/sdk-metrics still exports PeriodicExportingMetricReader', () => {
    // eslint-disable-next-line global-require
    const { PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics');
    expect(typeof PeriodicExportingMetricReader).toBe('function');
  });

  it('@opentelemetry/instrumentation-winston still exports WinstonInstrumentation', () => {
    // eslint-disable-next-line global-require
    const { WinstonInstrumentation } = require('@opentelemetry/instrumentation-winston');
    expect(typeof WinstonInstrumentation).toBe('function');
  });

  it('@opentelemetry/api still exports trace.getTracer and metrics.getMeter', () => {
    // eslint-disable-next-line global-require
    const { trace, metrics } = require('@opentelemetry/api');
    expect(typeof trace.getTracer).toBe('function');
    expect(typeof metrics.getMeter).toBe('function');
  });
});
