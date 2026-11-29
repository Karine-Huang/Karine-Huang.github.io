"""Publish only the public metrics JSON to an independent data branch, without rebuilding Pages."""
import argparse
import json
import os
import urllib.error
import urllib.request
from pathlib import Path

BRANCH = 'codex/metrics'
FILE = 'publication-metrics.json'


def publish(source, repository, token):
    content = Path(source).read_text()
    data = json.loads(content)
    if not isinstance(data.get('publications'), dict):
        raise ValueError('Invalid metrics feed')

    def api(path, payload=None, method=None):
        request = urllib.request.Request(
            f'https://api.github.com/repos/{repository}/{path}',
            data=json.dumps(payload).encode() if payload is not None else None,
            headers={'Authorization': f'Bearer {token}', 'Accept': 'application/vnd.github+json',
                     'User-Agent': 'KaiyiHomepageMetrics', 'Content-Type': 'application/json'},
            method=method,
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)

    try:
        parent = api(f'git/ref/heads/{BRANCH}')['object']['sha']
    except urllib.error.HTTPError as error:
        if error.code != 404:
            raise
        parent = None

    # An orphan data branch contains one public JSON file, with no copy of the source repository.
    tree = api('git/trees', {'tree': [{'path': FILE, 'mode': '100644', 'type': 'blob', 'content': content}]})
    commit = api('git/commits', {'message': 'Refresh public research metrics', 'tree': tree['sha'],
                               'parents': [parent] if parent else []})
    if parent:
        api(f'git/refs/heads/{BRANCH}', {'sha': commit['sha'], 'force': False}, method='PATCH')
    else:
        api('git/refs', {'ref': f'refs/heads/{BRANCH}', 'sha': commit['sha']})
    print(f'Published {len(data["publications"])} articles to {BRANCH}/{FILE}')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('source', type=Path)
    args = cli.parse_args()
    publish(args.source, os.environ['GITHUB_REPOSITORY'], os.environ['GITHUB_TOKEN'])
