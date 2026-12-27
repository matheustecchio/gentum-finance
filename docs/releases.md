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

GitHub Releases receive the Windows NSIS `.exe` and Linux Debian `.deb`, with generated release notes. The publishing job alone receives `contents: write` through the built-in GitHub token; validation and build jobs retain read-only permissions. Repository or organization policy must allow publication. Configure the signing environment below before dispatching.

The standalone Windows preview workflow is retired. For local builds, see [development checks](development.md#checks). For required PR checks after moving E2E and packaging out of CI, see [review and checks](workflow.md#6-review-and-checks).

## Stable desktop updates

Windows x64 NSIS and Linux x86_64 Debian packages use Tauri Updater. Linux needs dpkg and interactive authorization. If installation is unavailable, close Gentum and use [official downloads](https://github.com/matheustecchio/gentum-finance/releases/latest). Updater signatures are separate from Authenticode. Windows may still display warnings or block installation. Leave Smart App Control enabled.

A background check requests GitHub's latest stable feed at startup. When an update is available, Gentum shows a notification in the workspace with the version and a **Release notes** link that opens the corresponding GitHub release in the system browser. Closing the notification dismisses the offer for this session. Settings > About shows the installed version, lets you check again and links to downloads. Choosing **Update** downloads the package, verifies its signature and version, closes the private service and waits for PostgreSQL shutdown before installation and restart. An interrupted download leaves the service running. After installer failure reopen Gentum if necessary and unlock the ledger again.

### Signing and recovery

1. On a trusted offline machine use the locked CLI from a prepared frontend checkout, `npx --no-install tauri signer generate -w /secure/gentum.key`. Set a strong password. Store encrypted backups of the key and password separately and test recovery with a disposable signed file.
2. Set repository Actions variable `GENTUM_UPDATER_PUBLIC_KEY` to the contents of the generated .pub file (base64). Protect the **release** environment with branch restrictions and reviewer approval. Put `TAURI_SIGNING_PRIVATE_KEY` (file contents) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` there as secrets. Never put private credentials in build jobs or source control.
3. After checks, the publishing job signs each installer with its version, verifies it using Minisign and rejects a truncated copy. It uploads a draft, compares both uploaded hashes and sizes, adds gentum.pub and latest.json with notes and embedded signatures, then publishes. Inspect and remove any failed unpublished draft before retrying. Never replace published assets.
4. If the private key is lost, restore the backup. If recovery is impossible or compromise is suspected, suspend releases, rotate credentials and distribute a manually verified replacement build with the new public key through a trusted channel. Existing installations cannot securely adopt a new trust root from the feed alone.

### Opt in from source

Use a clean checkout of the exact stable tag. Download gentum.pub from the official release and verify its fingerprint independently with the maintainer. From the repository root run `python scripts/release.py 1.2.3` (substitute the actual tag without v). Set `GENTUM_UPDATER_PUBLIC_KEY` in the build shell to the verified file contents, then run `npm --prefix frontend run desktop:build` with the normal platform prerequisites. Install the resulting NSIS or Debian package. No private key is needed. Debug builds ignore the key. Source builds and forks without that variable stay off the channel. Accepting an update replaces local application modifications with official binaries.

### Verify each release

Run separately on a standard Windows x64 account and on Linux x86_64 with dpkg. For both an older official package and an opted-in source package, create a disposable PIN ledger with a known balance. Test offline startup, retry, Later, manual check and interrupted download. Verify the app remains usable. In an isolated test build with a disposable key, check rejection of corrupted bytes, wrong signatures and relabelled older versions. Cancel installation and check recovery. Approve a valid update, confirm the prior backend and PostgreSQL exit, unlock after restart and compare the ledger, balance and version. Check again for no repeat offer. Verify unconfigured builds make no startup request. Website deployment is separate.

Version helper validation: `python -m unittest discover -s scripts -p test_release.py`.
