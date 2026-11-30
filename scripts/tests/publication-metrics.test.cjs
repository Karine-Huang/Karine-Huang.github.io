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

test('old verified citation counts remain visible, including zero; invalid data is rejected', async () => {
    const now = Date.now();
    const fresh = { citations: 0, citationsUpdatedAt: new Date(now).toISOString() };
    const metrics = client(async () => response({ publications: {
        fresh,
        stale: { citations: 756, citationsUpdatedAt: new Date(now - 25 * 60 * 60 * 1000).toISOString() },
        future: { citations: 123, citationsUpdatedAt: new Date(now + 3600000).toISOString() },
        undated: { citations: 100 },
        invalid: { citations: -1, citationsUpdatedAt: fresh.citationsUpdatedAt },
    } }), { now });
    assert.deepEqual(Object.keys(await metrics.fetchCitations()), ['fresh', 'stale']);
    assert.equal(metrics.isValidCitation(fresh, now + 25 * 60 * 60 * 1000), true);
});

test('++ has no GitHub metric and Multics has no citation metric', () => {
    const metrics = client(async () => response({}));
    const multics = metrics.getMetricSources('huang2026multics');
    assert.equal(multics.githubRepo, 'TencentARC/Multics');
    assert.equal(multics.scholarUrl, undefined);
    assert.equal(new URL(metrics.getMetricSources('huang2023t2icompbench').scholarUrl).searchParams.get('citation_for_view'), 'dB86D_cAAAAJ:W7OEmFMy1HYC');
    assert.equal(metrics.getMetricSources('huang2025t2icompbenchpp').githubRepo, undefined);
});

test('GitHub fallback keeps old verified counts and matches the exact repository', async () => {
    const now = Date.now();
    const metrics = client(async () => response({ publications: {
        recent: { githubRepo: 'owner/recent', stars: 348, starsUpdatedAt: new Date(now).toISOString() },
        stale: { githubRepo: 'owner/stale', stars: 347, starsUpdatedAt: new Date(now - 3 * 3600000).toISOString() },
    } }), { now });
    assert.equal((await metrics.fetchSyncedStars('owner/recent')).stars, 348);
    assert.equal((await metrics.fetchSyncedStars('owner/stale')).stars, 347);
    await assert.rejects(metrics.fetchSyncedStars('owner/other'));
});

test('failed refreshes retain successful GitHub counts and still retry until recovery', async () => {
    const clock = { now: Date.now() };
    let calls = 0;
    const metrics = client(async () => {
        calls++;
        if (calls === 2) throw new Error('network unavailable');
        return response({ stargazers_count: calls === 1 ? 348 : 349 });
    }, clock);
    assert.equal(await metrics.fetchStars('owner/repo'), 348);
    clock.now += metrics.METRICS_REFRESH_MS + 1;
    assert.equal(await metrics.fetchStars('owner/repo'), 348);
    assert.equal(await metrics.fetchStars('owner/repo'), 349);
    assert.equal(calls, 3);
});

test('failed citation feed refreshes retain the last successful data and recover later', async () => {
    const clock = { now: Date.now() };
    let calls = 0;
    const metrics = client(async () => {
        calls++;
        if (calls === 2) return { ok: false, status: 503 };
        return response({ publications: { paper: {
            citations: calls === 1 ? 822 : 823,
            citationsUpdatedAt: new Date(clock.now - 48 * 3600000).toISOString(),
        } } });
    }, clock);
    assert.equal((await metrics.fetchCitations()).paper.citations, 822);
    clock.now += metrics.METRICS_REFRESH_MS + 1;
    assert.equal((await metrics.fetchCitations()).paper.citations, 822);
    assert.equal((await metrics.fetchCitations()).paper.citations, 823);
    assert.equal(calls, 3);
});
