# Development and verification

## Source layout

- `frontend/`: React interface, shown only inside the desktop application in production.
- `backend/`: Go application/domain code, PostgreSQL persistence and private desktop transport.
- `desktop/`: Tauri shell, capabilities, resources and native package configuration.
- `website/`: independent static product/download page.
- `docs/`: decisions and development/API documentation.

Use Go 1.26.9+, Node.js 20.19+, Python 3.12+ and Rust stable. Linux builds also need a C compiler, make, Perl, Bison, Flex, patchelf and the [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/). Windows x64 builds need Visual Studio's x64 C++ environment and Meson/Ninja. CI validates Linux x86_64 on Ubuntu 24.04-compatible systems and Windows x64 on `windows-2022`; build and validate separately for other system-library versions.

```bash
npm --prefix frontend ci
./gentum dev
./gentum build
```

Both desktop commands prepare the sidecar and bundled PostgreSQL before starting Tauri. Preparation downloads the official source archive at build time, verifies SHA-256 and builds a minimal local PostgreSQL runtime. A verified build is cached for later runs. An existing verified archive can be supplied with `GENTUM_POSTGRES_SOURCE_ARCHIVE=/absolute/path/to/postgresql-17.11.tar.bz2`. `GO` can select a Go executable and `GOCACHE` can select a writable cache. Rust uses the checked-in Cargo lockfile.

The development Vite server binds only to loopback and serves UI assets; it has no wallet API proxy. Financial requests still use native IPC. A production bundle opened in an ordinary browser displays a desktop-only message.

Windows packaging merges `desktop/tauri.windows.conf.json` into the shared Tauri configuration. This selects the NSIS installer and the Windows `.ico` asset explicitly; Linux keeps the shared packaging configuration.

## Local storage

Tauri selects the platform application data directory. On Linux it is normally `~/.local/share/com.gentum.finance` (or under `$XDG_DATA_HOME`). It contains PostgreSQL 17 data, generated credentials, a selection token, a lock file and a private log. Never commit or share this directory. Normal application exit stops its managed processes and preserves data. PIN-protected wallets require a fresh unlock on restart.

On Windows, the managed runtime converts Tauri's extended-length resource and data paths to conventional Windows paths before invoking PostgreSQL. This avoids `initdb` failing to locate its sibling `postgres.exe` through the Windows command shell, including installation paths containing spaces. The conversion does not move or recreate existing databases.

No code adopts or deletes the old Docker volume. There is no automatic full-ledger migration from the retired browser application. CSV transaction files do not include the complete ledger state.

Full local database backup and restore use the same private data directory and bundled PostgreSQL runtime:

```bash
./gentum backup /absolute/path/to/fictional-wallet.gentumbak
./gentum restore /absolute/path/to/fictional-wallet.gentumbak
```

Close the desktop app first. `--data-dir` and `--postgres-dir` (or `GENTUM_DATA_DIR` and `GENTUM_POSTGRES_DIR`) override the default platform application data directory and `desktop/resources/postgres` resources. The commands build `backend/cmd/gentum-db` into the ignored `backend/bin/` directory.

Restore only backups you created and trust. Checksums detect corruption but do not authenticate the source. PostgreSQL executes database definitions during restore. The combined uncompressed database dumps are limited to 16 GiB. Keep enough free space for the dumps and the restored cluster.

Backups record the format version, application name, PostgreSQL major version and embedded schema migration history with checksums. Restore validates all of those and archive checksums before creating a staging cluster, and refuses invalid, unsupported or nonempty targets without changing them. The archive contains every ledger database, the registry and the saved selection token; it never contains plaintext PINs, recovery codes or database credentials. Treat every `.gentumbak` file as sensitive local data and never commit it. Desktop appearance preferences live in the webview profile outside PostgreSQL and are not included.

The managed-runtime integration suite includes `TestFullDatabaseBackupAndRestoreDisposableStack`, which backs up a fictional PIN-protected wallet, restores it into a separate empty data directory, verifies accounts, exact balances, linked transfers, categories, budgets, schedules, registry selection, PIN/recovery configuration and recovery through the normal local-access flow, and checks invalid and nonempty targets are rejected.

## Checks

Pull requests to `main` and pushes to `main` run the full CI workflow,
including Linux and Windows desktop installer builds. Work branches start from
`main` and open pull requests directly against it.

For manual testing, build the desktop app locally:

```bash
npm --prefix frontend ci
npm --prefix frontend run desktop:build
```

Alternatively, run **Desktop Windows build** (`.github/workflows/desktop-build.yml`)
from GitHub Actions with **Run workflow**, selecting the working branch. The
workflow must first exist on the default branch for manual dispatch to be
available. Download the NSIS `.exe` from the run's `windows-desktop-preview`
artifact (retained for seven days) and install it for manual testing. This
build-only workflow includes the frontend TypeScript check but does not run the
automated test suites or publish a release.

```bash
cd backend
go test -race ./...
go vet ./...
go build -o bin/gentum-backend ./cmd/desktop
# Existing database integration suites need a disposable privileged PostgreSQL URL:
GENTUM_TEST_DATABASE_URL=postgres://... go test -race -tags=integration ./...
# Native managed runtime suite uses bundled binaries and disposable data:
GENTUM_DESKTOP_POSTGRES_DIR=/absolute/path/to/desktop/resources/postgres go test -race -tags=integration ./internal/desktop
```

From the repository root:

```bash
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend run build
cargo test --locked --manifest-path desktop/Cargo.toml
node scripts/desktop-check.mjs
node scripts/check-browser.mjs
node scripts/native-smoke.mjs
python3 website/build.py
git diff --check
```

Prepare desktop resources before the IPC and browser checks. The Linux native smoke test requires `tauri-driver`, `WebKitWebDriver` and Xvfb plus a built `.deb`; it extracts the installer to temporary storage and uses fictional application data. It does not install the package system-wide. The Windows job executes the same private-IPC, exclusive-storage and sidecar-crash recovery checks before uploading the NSIS installer artifact. Refer to the scripts for executable path overrides. Native export dialogs require an interactive desktop for manual confirmation.

The IPC check covers PIN setup, private cookies, restart persistence, PIN relocking and clean database shutdown. The managed-runtime integration test covers exact cents beyond JavaScript's safe integer range, physical ledger creation/selection, stale-scope rejection, role separation and restart persistence.

The browser suite runs **only a test-mode frontend bundle** and `backend/cmd/test-server`, gated by `GENTUM_VERIFICATION_FIXTURE=1`, with a bundled disposable PostgreSQL cluster. This preserves browser component/interaction coverage. Neither the HTTP harness nor its frontend bundle is distributed. The native smoke test verifies the actual Tauri-to-Go path.

## Public site

`python3 website/build.py` validates and builds `website/dist/`. It is static and contains no financial application runtime. Hosting and public release publication are separate authorized operations. Keep download availability truthful until an installer is released.
