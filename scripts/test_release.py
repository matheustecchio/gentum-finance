import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from release import bump, plan


class VersionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / 'releases.json'

    def calculate(self, pages, kind='patch'):
        self.path.write_text(json.dumps(pages), encoding='utf-8')
        return plan(self.path, kind)

    def test_bumps(self):
        for kind, expected in [('patch', '1.2.10'), ('minor', '1.3.0'), ('major', '2.0.0')]:
            self.assertEqual(bump('1.2.9', kind), expected)

    def test_highest_stable_across_unordered_pages(self):
        pages = [[{'tag_name': 'v2.9.9'}, {'tag_name': 'v10.0.0'}],
                 [{'tag_name': 'v3.0.0'}, {'tag_name': 'v10.0.0'}]]
        self.assertEqual(self.calculate(pages), '10.0.1')

    def test_ignored_releases(self):
        tags = ['1.2.3', 'v01.2.3', 'v1.2.3-rc.1', 'v1.2.3+build', 'v1.2', 'v1.2.3\n', None, 123]
        releases = [{'tag_name': tag} for tag in tags]
        releases += [{'tag_name': 'v99.0.0', 'draft': True},
                     {'tag_name': 'v98.0.0', 'prerelease': True}, {}]
        self.assertEqual(self.calculate([releases]), '1.0.0')

    def test_first_release(self):
        for pages in [[], [[]], [[], []]]:
            for kind in ['patch', 'minor', 'major']:
                self.assertEqual(self.calculate(pages, kind), '1.0.0')

    def test_invalid_inputs(self):
        for pages in [{}, [{}], [[None]]]:
            with self.assertRaises(ValueError):
                self.calculate(pages)
        with self.assertRaises(ValueError):
            self.calculate([], 'feature')
        self.path.write_text('{', encoding='utf-8')
        with self.assertRaises(ValueError):
            plan(self.path, 'patch')

    def test_cli_retry_without_git_repository(self):
        self.calculate([[{'tag_name': 'v0.0.0'}]])
        output = Path(self.temp.name) / 'output'
        output.write_text('existing=value\n', encoding='utf-8')
        script = Path(__file__).with_name('release.py').resolve()
        env = dict(os.environ, GITHUB_OUTPUT=str(output))
        for _ in range(2):
            subprocess.run([sys.executable, str(script), 'plan', str(self.path), 'patch'],
                           cwd=self.temp.name, env=env, check=True)
        self.assertEqual(output.read_text(), 'existing=value\nversion=0.0.1\nversion=0.0.1\n')


class ManifestTests(unittest.TestCase):
    def test_signed_pair(self):
        import hashlib
        from update_manifest import manifest
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            draft = {"assets": [], "body": "Notes"}
            for ext in ("exe", "deb"):
                name = "Gentum Finance." + ext
                (root / name).write_bytes(b"test")
                (root / (name + ".sig")).write_text("signature")
                draft["assets"].append(dict(name=name.replace(" ", "."), size=4,
                    state="uploaded", digest="sha256:" + hashlib.sha256(b"test").hexdigest()))
            feed = manifest("1.2.3", draft, root)
            for platform, ext in (("linux", "deb"), ("windows", "exe")):
                entry = feed["platforms"][platform + "-x86_64"]
                self.assertTrue(entry["url"].endswith("/v1.2.3/Gentum.Finance." + ext))
                self.assertEqual(entry["signature"], "signature")
            (root / name).write_bytes(b"fake")
            with self.assertRaises(ValueError):
                manifest("1.2.3", draft, root)
            draft["assets"].pop()
            with self.assertRaises(ValueError):
                manifest("1.2.3", draft, root)


if __name__ == '__main__':
    unittest.main()
