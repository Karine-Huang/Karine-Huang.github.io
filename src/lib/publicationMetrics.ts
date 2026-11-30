import config from '../../content/publication-metrics.json';

export const METRICS_REFRESH_MS = 5 * 60 * 1000;

export interface CitationMetric {
    citations: number;
    citationsUpdatedAt: string;
}

export interface SyncedStars {
    stars: number;
    starsUpdatedAt: string;
}

interface CachedRequest {
    expiresAt: number;
    promise: Promise<unknown>;
}

// Deduplicate concurrent cards, expire successful responses, and allow failed requests to retry.
const requests = new Map<string, CachedRequest>();
const lastSuccessful = new Map<string, unknown>();
function cachedRequest<T>(key: string, request: () => Promise<T>): Promise<T> {
    const cached = requests.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.promise as Promise<T>;
    const entry: CachedRequest = {
        expiresAt: Date.now() + METRICS_REFRESH_MS,
        promise: Promise.resolve().then(request).then(value => {
            lastSuccessful.set(key, value);
            return value;
        }).catch(error => {
            if (requests.get(key) === entry) requests.delete(key);
            if (lastSuccessful.has(key)) return lastSuccessful.get(key) as T;
            throw error;
        }),
    };
    requests.set(key, entry);
    void entry.promise.catch(() => {
        if (requests.get(key) === entry) requests.delete(key);
    });
    return entry.promise as Promise<T>;
}

async function fetchJSON(url: string): Promise<unknown> {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Metrics unavailable (${response.status})`);
    return response.json();
}

export function isValidCitation(value: unknown, now = Date.now()): value is CitationMetric {
    if (!value || typeof value !== 'object') return false;
    const metric = value as Partial<CitationMetric>;
    const timestamp = typeof metric.citationsUpdatedAt === 'string' ? Date.parse(metric.citationsUpdatedAt) : NaN;
    return Number.isSafeInteger(metric.citations) && metric.citations! >= 0
        && Number.isFinite(timestamp) && timestamp <= now + 5 * 60 * 1000;
}

function fetchFeed(): Promise<Record<string, unknown>> {
    return cachedRequest('feed', async () => {
        const data = await fetchJSON(config.feedUrl) as { publications?: Record<string, unknown> } | null;
        if (!data?.publications || typeof data.publications !== 'object') throw new Error('Invalid citation feed');
        return data.publications;
    });
}

export async function fetchCitations(): Promise<Record<string, CitationMetric>> {
    const publications = await fetchFeed();
    return Object.fromEntries(Object.entries(publications).filter(([, value]) => isValidCitation(value))) as Record<string, CitationMetric>;
}

// Keep the last verified synchronized count when the visitor's GitHub API is unavailable.
export async function fetchSyncedStars(repo: string): Promise<SyncedStars> {
    const publications = await fetchFeed();
    for (const value of Object.values(publications)) {
        if (!value || typeof value !== 'object') continue;
        const metric = value as Partial<SyncedStars> & { githubRepo?: string };
        const timestamp = typeof metric.starsUpdatedAt === 'string' ? Date.parse(metric.starsUpdatedAt) : NaN;
        if (metric.githubRepo === repo && Number.isSafeInteger(metric.stars) && metric.stars! >= 0
            && Number.isFinite(timestamp) && timestamp <= Date.now() + 5 * 60 * 1000) return metric as SyncedStars;
    }
    throw new Error('No verified synchronized GitHub count');
}

export function fetchStars(repo: string): Promise<number> {
    return cachedRequest(`github:${repo}`, async () => {
        const data = await fetchJSON(`https://api.github.com/repos/${repo}`) as { stargazers_count?: number } | null;
        const count = data?.stargazers_count;
        if (!Number.isSafeInteger(count) || count! < 0) throw new Error('Invalid GitHub star count');
        return count!;
    });
}

export function getMetricSources(publicationId: string, codeUrl?: string) {
    const entry = (config.publications as Record<string, { scholarKey?: string; githubRepo?: string }>)[publicationId];
    const githubRepo = entry?.githubRepo || codeUrl?.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/?$/)?.[1];
    const scholarUrl = entry?.scholarKey ? `https://scholar.google.com/citations?${new URLSearchParams({
        view_op: 'view_citation', user: config.scholarUser,
        citation_for_view: `${config.scholarUser}:${entry.scholarKey}`, hl: 'en',
    })}` : undefined;
    return { scholarUrl, githubRepo };
}
