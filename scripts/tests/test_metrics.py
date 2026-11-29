import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

SCRIPTS = Path(__file__).resolve().parents[1]


def module(name):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / (name + '.py'))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


metrics = module('update_publication_metrics')
publisher = module('publish_publication_metrics')


class MetricsTests(unittest.TestCase):
    def test_exact_ids_and_zero_are_parsed(self):
        parser = metrics.ScholarParser()
        parser.feed('<tr class="gsc_a_tr"><td><a href="?citation_for_view=user:correct">Title</a></td>'
                    '<td class="gsc_a_c"><a>1,234</a></td></tr>'
                    '<tr class="gsc_a_tr"><td><a href="?citation_for_view=user:zero">Title</a></td>'
                    '<td class="gsc_a_c"></td></tr>')
        self.assertEqual(parser.counts, {'correct': 1234, 'zero': 0})

    def test_failure_preserves_source_timestamp_not_zero(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / 'metrics.json'
            old = {'citations': 756, 'citationsUpdatedAt': '2026-10-13T00:00:00Z'}
            destination.write_text(json.dumps({'publications': {'huang2023t2icompbench': old}}))
            with patch.object(metrics, 'request', side_effect=RuntimeError('source unavailable')):
                result = metrics.refresh(scholar_html='<html>blocked</html>', destination=destination)
            entry = result['publications']['huang2023t2icompbench']
            self.assertEqual(entry['citations'], 756)
            self.assertEqual(entry['citationsUpdatedAt'], old['citationsUpdatedAt'])
            self.assertTrue(result['warnings'])

    def test_missing_article_keeps_previous_verification(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / 'metrics.json'
            destination.write_text(json.dumps({'publications': {
                'huang2023t2icompbench': {'citations': 756, 'citationsUpdatedAt': '2026-10-13T00:00:00Z'},
                'huang2026multics': {'citations': 2, 'citationsUpdatedAt': '2026-10-13T00:00:00Z'}}}))
            with patch.object(metrics, 'request', return_value='{"stargazers_count": 100}'):
                result = metrics.refresh(scholar_html='<tr class="gsc_a_tr">'
                    '<td><a href="?citation_for_view=user:hqOjcs7Dif8C">CineScene</a></td>'
                    '<td class="gsc_a_c">2</td></tr>', destination=destination)
            self.assertEqual(result['publications']['huang2026cinescene']['citations'], 2)
            self.assertNotIn('citations', result['publications']['huang2026multics'])
            self.assertNotIn('scholarUrl', result['publications']['huang2026multics'])
            self.assertEqual(result['publications']['huang2023t2icompbench']['citationsUpdatedAt'],
                             '2026-10-13T00:00:00Z')

    def test_publisher_creates_data_only_branch_and_never_force_pushes(self):
        for parent in (None, 'previous-commit'):
            calls = []

            def urlopen(request, timeout):
                path = request.full_url.split('/owner/repo/')[1]
                body = json.loads(request.data) if request.data else None
                calls.append((request.get_method(), path, body))
                if path == 'git/ref/heads/codex/metrics':
                    if parent is None:
                        raise HTTPError(request.full_url, 404, 'missing', {}, None)
                    value = {'object': {'sha': parent}}
                else:
                    value = {'sha': 'new-sha'}
                from io import BytesIO
                return BytesIO(json.dumps(value).encode())

            with tempfile.TemporaryDirectory() as directory:
                source = Path(directory) / 'metrics.json'
                source.write_text('{"publications": {}}')
                with patch.object(publisher.urllib.request, 'urlopen', side_effect=urlopen):
                    publisher.publish(source, 'owner/repo', 'test-only-token')
            tree = next(body for _, path, body in calls if path == 'git/trees')
            self.assertEqual([item['path'] for item in tree['tree']], ['publication-metrics.json'])
            commit = next(body for _, path, body in calls if path == 'git/commits')
            self.assertEqual(commit['parents'], [parent] if parent else [])
            if parent:
                self.assertEqual(calls[-1], ('PATCH', 'git/refs/heads/codex/metrics',
                                            {'sha': 'new-sha', 'force': False}))


if __name__ == '__main__':
    unittest.main()
