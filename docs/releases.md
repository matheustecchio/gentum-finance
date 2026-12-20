# Manual releases

Pushes and pull requests targeting `main` run routine backend, frontend and website checks only. They never package or upload desktop installers, create tags or publish releases. Only the separate **Release** workflow produces desktop binaries and publishes GitHub Releases; it runs exclusively through `workflow_dispatch`.

## Start a release

1. Open the repository's **Actions** tab and select **Release**.
2. Select **Run workflow** and choose the intended release branch/ref (normally `main`). The workflow must exist on the default branch before GitHub offers manual dispatch.
3. Choose `bump`: **patch** (default), **minor**, or **major**.
4. Click **Run workflow** and review the run for the selected commit. Dispatching Release authorizes publication when all gates pass; use a local desktop build for preview testing.

Release resolves the version, runs end-to-end tests, and builds Linux and Windows installers in `release-linux` and `release-windows`. Before publication, routine backend, frontend and website checks, E2E and both desktop builds must all pass for the same commit. Failed or cancelled checks block publication. Passing checks for another commit do not qualify.

## Version selection and retries

Version resolution starts from the **highest semantic version among published stable releases**, ignoring drafts, prereleases and unpublished tags. It applies the selected bump once per release, regardless of the number or messages of commits since the last publication. For a highest stable version of `1.2.3`:

| Bump | Next version |
| --- | --- |
| `patch` (default) | `1.2.4` |
| `minor` | `1.3.0` |
| `major` | `2.0.0` |

With no published stable release, the first version is **1.0.0**, regardless of the bump selection or repository history. Conventional Commit prefixes do not affect version selection.

Failed or cancelled runs do not consume a version. Retry with the same bump; if no stable release has been published meanwhile, the calculated version remains the same. If another release has been published, resolution uses that new highest stable version. Duplicate-release protection preserves an already published version rather than overwriting its assets or reusing its tag.

Versions are embedded in frontend metadata, the Tauri configuration and Rust application metadata in disposable CI checkouts. No bot commits are needed. Do not reuse published version tags.

## Published artifacts and permissions

GitHub Releases receive the Windows NSIS `.exe` and Linux Debian `.deb`, with generated release notes. The publishing job alone receives `contents: write` through the built-in GitHub token; validation and build jobs retain read-only permissions. Repository or organization policy must allow publication. No external token or signing secret is required for this publication flow.

The standalone Windows preview workflow is retired. For local builds, see [development checks](development.md#checks). For required PR checks after moving E2E and packaging out of CI, see [review and checks](workflow.md#6-review-and-checks).

This publishes releases and installers. In-app automatic download and installation require a separate updater integration. Website deployment is separate.

Version helper validation: `python -m unittest discover -s scripts -p test_release.py`.
