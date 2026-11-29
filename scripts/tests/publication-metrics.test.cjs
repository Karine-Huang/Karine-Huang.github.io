const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function client(fetch, clock = { now: Date.now() }) {
    const exports = {};
    const source = ts.transpileModule(fs.readFileSync('src/lib/publicationMetrics.ts', 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    }).outputText;
    class Clock extends Date { static now() { return clock.now; } }
    vm.runInNewContext(source, {
        exports, fetch, AbortSignal, URLSearchParams, Date: Clock,
        require: () => JSON.parse(fs.readFileSync('content/publication-metrics.json', 'utf8')),
    });
    return exports;
}

const response = data => ({ ok: true, json: async () => data });

test('GitHub requests share in-flight calls, expire, and use exact unrounded counts', async () => {
    const clock = { now: Date.now() };
    let calls = 0;
    const metrics = client(async (url, options) => {
        assert.equal(url, 'https://api.github.com/repos/TencentARC/Multics');
        assert.equal(options.cache, 'no-store');
        return response({ stargazers_count: ++calls === 1 ? 1234 : 1235 });
    }, clock);
    const counts = await Promise.all([metrics.fetchStars('TencentARC/Multics'), metrics.fetchStars('TencentARC/Multics')]);
    assert.deepEqual(counts, [1234, 1234]);
    assert.equal(calls, 1);
    clock.now += metrics.METRICS_REFRESH_MS + 1;
    assert.equal(await metrics.fetchStars('TencentARC/Multics'), 1235);
});

test('a failed GitHub request does not poison subsequent retries', async () => {
    let calls = 0;
    const metrics = client(async () => ++calls === 1
        ? { ok: false, status: 403 } : response({ stargazers_count: 0 }));
    await assert.rejects(metrics.fetchStars('owner/repo'));
    assert.equal(await metrics.fetchStars('owner/repo'), 0);
});

test('invalid GitHub values are never displayed as counts', async () => {
    for (const count of [-1, 1.5, '123', null]) {
        const metrics = client(async () => response({ stargazers_count: count }));
        await assert.rejects(metrics.fetchStars('owner/repo'));
    }
});

test('only fresh verified citation counts, including zero, are returned', async () => {
    const now = Date.now();
    const fresh = { citations: 0, citationsUpdatedAt: new Date(now).toISOString() };
    const metrics = client(async () => response({ publications: {
        fresh,
        stale: { citations: 756, citationsUpdatedAt: new Date(now - 25 * 60 * 60 * 1000).toISOString() },
        future: { citations: 123, citationsUpdatedAt: new Date(now + 3600000).toISOString() },
        undated: { citations: 100 },
        invalid: { citations: -1, citationsUpdatedAt: fresh.citationsUpdatedAt },
    } }), { now });
    assert.deepEqual(Object.keys(await metrics.fetchCitations()), ['fresh']);
    assert.equal(metrics.isFreshCitation(fresh, now + 25 * 60 * 60 * 1000), false);
});

test('++ has no GitHub metric and Multics has no citation metric', () => {
    const metrics = client(async () => response({}));
    const multics = metrics.getMetricSources('huang2026multics');
    assert.equal(multics.githubRepo, 'TencentARC/Multics');
    assert.equal(multics.scholarUrl, undefined);
    assert.equal(new URL(metrics.getMetricSources('huang2023t2icompbench').scholarUrl).searchParams.get('citation_for_view'), 'dB86D_cAAAAJ:W7OEmFMy1HYC');
    assert.equal(metrics.getMetricSources('huang2025t2icompbenchpp').githubRepo, undefined);
});

test('GitHub fallback requires the exact repository and a verification within two hours', async () => {
    const now = Date.now();
    const metrics = client(async () => response({ publications: {
        recent: { githubRepo: 'owner/recent', stars: 348, starsUpdatedAt: new Date(now).toISOString() },
        stale: { githubRepo: 'owner/stale', stars: 347, starsUpdatedAt: new Date(now - 3 * 3600000).toISOString() },
    } }), { now });
    assert.equal((await metrics.fetchSyncedStars('owner/recent')).stars, 348);
    await assert.rejects(metrics.fetchSyncedStars('owner/stale'));
    await assert.rejects(metrics.fetchSyncedStars('owner/other'));
});
