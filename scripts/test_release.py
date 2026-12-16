import unittest
from release import bump


class VersionTests(unittest.TestCase):
    def test_feature(self):
        for message in ['feat: budgets', 'feat(ui): charts', 'feat!: redesign', 'merge\nfeat(api): export']:
            self.assertEqual(bump('1.2.9', message), '1.3.0')

    def test_patch(self):
        for message in ['fix: rounding', 'docs: guide', 'chore: CI', 'refactor!: storage', 'fix: feat: typo']:
            self.assertEqual(bump('1.2.9', message), '1.2.10')


if __name__ == '__main__':
    unittest.main()
