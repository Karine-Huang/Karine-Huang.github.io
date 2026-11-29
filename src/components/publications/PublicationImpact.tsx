'use client';

import { useEffect, useState } from 'react';
import { Publication } from '@/types/publication';
import { useLocaleStore } from '@/lib/stores/localeStore';
import { CitationMetric, fetchCitations, fetchStars, fetchSyncedStars, getMetricSources, isFreshCitation, METRICS_REFRESH_MS } from '@/lib/publicationMetrics';

// Brand marks from Simple Icons (CC0): Google Scholar and GitHub.
const ScholarIcon = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5.242 13.769L0 9.5 12 0l12 9.5-5.242 4.269C17.548 11.249 14.978 9.5 12 9.5c-2.977 0-5.548 1.748-6.758 4.269zM12 10a7 7 0 1 0 0 14 7 7 0 0 0 0-14z" /></svg>;
const GitHubIcon = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg>;

export default function PublicationImpact({ publication }: { publication: Publication }) {
    const isZh = useLocaleStore(state => state.locale).startsWith('zh');
    const { scholarUrl, githubRepo } = getMetricSources(publication.id, publication.code);
    const [citation, setCitation] = useState<CitationMetric>();
    const [stars, setStars] = useState<number>();
    const [starsDate, setStarsDate] = useState<string>();
    const [syncedStars, setSyncedStars] = useState(false);

    useEffect(() => {
        let active = true;
        setCitation(undefined);
        setStars(undefined);
        setStarsDate(undefined);
        setSyncedStars(false);
        const refresh = () => {
            if (document.visibilityState === 'hidden') return;
            if (scholarUrl) void fetchCitations().then(metrics => {
                if (active) setCitation(isFreshCitation(metrics[publication.id]) ? metrics[publication.id] : undefined);
            }).catch(() => { if (active) setCitation(undefined); });
            if (githubRepo) void fetchStars(githubRepo).then(count => {
                if (active) { setStars(count); setStarsDate(new Date().toISOString()); setSyncedStars(false); }
            }).catch(async () => {
                const fallback = await fetchSyncedStars(githubRepo).catch(() => undefined);
                if (active) {
                    setStars(fallback?.stars);
                    setStarsDate(fallback?.starsUpdatedAt);
                    setSyncedStars(!!fallback);
                }
            });
        };
        refresh();
        const interval = window.setInterval(refresh, METRICS_REFRESH_MS);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            active = false;
            window.clearInterval(interval);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [publication.id, scholarUrl, githubRepo]);

    const updatedLabel = (date?: string) => date
        ? `${isZh ? '更新于' : 'Updated'} ${new Date(date).toLocaleString(isZh ? 'zh-CN' : 'en-US')}` : '';

    if (!scholarUrl && !githubRepo) return null;

    return (
            <span className="publication-metrics">
                {scholarUrl && <a href={scholarUrl} target="_blank" rel="noopener noreferrer" title={citation ? `Google Scholar · ${updatedLabel(citation.citationsUpdatedAt)}` : (isZh ? '查看 Google Scholar 最新引用数' : 'View latest citations on Google Scholar')}>
                    <ScholarIcon />{citation && <strong>{citation.citations.toLocaleString()}</strong>} {isZh ? (citation ? '次引用' : '引用') : 'citations'}
                </a>}
                {githubRepo && <a href={`https://github.com/${githubRepo}/stargazers`} target="_blank" rel="noopener noreferrer" title={starsDate ? `GitHub${syncedStars ? (isZh ? '（自动同步）' : ' (synchronized)') : ''} · ${updatedLabel(starsDate)}` : (isZh ? '查看 GitHub 最新 stars' : 'View latest stars on GitHub')}>
                    <GitHubIcon />{stars !== undefined && <strong>{stars.toLocaleString()}</strong>} GitHub stars
                </a>}
            </span>
    );
}
