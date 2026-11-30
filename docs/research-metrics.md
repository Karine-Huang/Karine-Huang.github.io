# Research metrics

The publication cards keep the existing inline red Google Scholar/GitHub icons and counts.
Metrics are plain text with no navigation links; Paper, Project and Code remain links.
No numeric counts are imported into the website bundle or server-rendered markup.
`content/publication-metrics.json` maps exact Scholar article IDs and verified repositories.
Counts are per article; duplicate Scholar entries and original/++ papers are not summed.
The ++ card has no duplicate GitHub link. Multics displays repository stars only, without citations.

## GitHub stars

On opening the homepage, the browser queries `https://api.github.com/repos/{owner}/{repo}`
and displays `stargazers_count`. The GitHub REST API supports browser CORS requests.
Successful requests are shared between cards for five minutes, then expire. Failures
are evicted from the request cache so later attempts can recover. A visible page
refreshes every five minutes and also checks when the tab becomes visible again.
No token is shipped to the browser. If GitHub is unavailable or rate-limits the visitor,
the card uses the authenticated hourly feed's last verified exact repository count,
without an age cutoff. Source timestamps are used internally, not displayed on the page.
Failed refreshes keep the last successful response and the displayed count; failed
requests are still evicted so the next refresh retries the source and can recover.

## Google Scholar citations

Scholar is synchronized separately because the static GitHub Pages frontend cannot
directly read Scholar HTML across origins. `.github/workflows/metrics.yml` attempts
an update hourly at minute 17, on metrics-related pushes, and on manual dispatch.
GitHub schedules can be delayed or paused on inactive public repositories, so this is
automatic hourly synchronization, not a guarantee of instantaneous Scholar updates.

`scripts/update_publication_metrics.py` reads the public Scholar profile once per run.
It preserves the last verified value and source timestamp if a source is unavailable;
it does not bypass authentication, CAPTCHAs, or other access controls. Refresh warnings
are included in the feed and Actions logs. Exact Scholar article IDs control matching.

`scripts/publish_publication_metrics.py` publishes just `publication-metrics.json` to
the independent orphan branch `codex/metrics`. Only the refresh job has repository
write permission. This does not rebuild Pages, commit generated data to `main`, or
require third-party services or secrets beyond the job-scoped GitHub Actions token.

The frontend reads the raw JSON feed on load and every five minutes while visible.
There is no bundled numeric fallback. Source timestamps and counts must be valid,
but older verified counts remain visible when synchronization fails. Missing or failed
responses do not clear a previously displayed count. New successful responses replace it.
The page and its tooltips do not display update times or synchronization labels.

To inspect a local refresh without publishing:

```sh
python3 scripts/update_publication_metrics.py
```

Output: `.metrics/publication-metrics.json` (ignored by Git).
To preserve a published previous value during a local check, pass `--previous-url`
with the `feedUrl` in the configuration. `--output` overrides the local path.

## Existing editorial claims

The CineScene “top 2.8%” wording is supplied by the homepage owner. The project
page confirms Highlight status; the percentage has not been independently verified.
TPAMI's IF 20.4 is labeled with the year 2025 and links to the IEEE Computer Society.
