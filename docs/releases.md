# Automatic releases

Every push to `main` publishes a release for the pushed tip after the full CI suite passes. Pull requests and manually dispatched desktop builds do not publish releases. A push containing multiple commits produces one downloadable release for its tip; intermediate first-parent commits still count toward version calculation.

Versions are deterministic from the complete first-parent history: the root is 1.0.0, and each following mainline commit increments the minor if its message (or any commit introduced by its merge) contains `feat:` or `feat(scope):`, optionally with `!`. All other changes increment the patch. Minor increments reset the patch to zero. Major increments are deliberately not automatic, including for breaking changes.

Use Conventional Commit messages to identify features; the workflow does not infer product intent from code diffs. For example, `feat(budgets): add weekly limits` increments minor, while `fix: correct totals` and `docs: update guide` increment patch. Merge messages may be generic when the merged commits carry these prefixes. Squash merges must retain the feature prefix.

The first release includes the existing mainline history in its calculation. Versions are embedded in frontend metadata, the Tauri configuration and the Rust application metadata in disposable CI checkouts. No bot commits or branch write access are needed. Do not rewrite main history or reuse generated version tags.

GitHub Releases receive the Windows NSIS executable and Linux Debian package, with generated release notes. The publishing job alone receives `contents: write` through the built-in GitHub token. Repository or organization policy must allow this permission. No external token or signing secret is required for this publication flow.

CI runs use separate concurrency groups per commit, so newer pushes do not cancel older releases. Failed checks prevent publication; rerun the failed workflow to retry. Rerunning an already published version leaves it intact. Separate concurrent releases can finish out of order; use the highest semantic version when choosing a download.

This publishes releases and installers. In-app automatic download and installation require a separate updater integration.

Validation: `python -m unittest discover -s scripts -p test_release.py`.
