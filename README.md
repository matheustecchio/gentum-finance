<img src="desktop/icons/icon.png" alt="Gentum Finance wallet icon" width="80" height="80">

# Gentum Finance

A local-first desktop personal-finance app that keeps your ledgers on your computer. Track accounts, transactions, transfers, budgets and spending without an online account.

**[Download Gentum Finance](https://matheustecchio.github.io/gentum-finance/#download)**

Validated installer targets are **Linux x86_64 (.deb)** on Ubuntu 24.04-compatible systems and **Windows x64 (NSIS .exe)**. macOS and ARM packages are not supported.

## Key features

- **Everyday finances:** manage accounts, transactions, linked transfers and transaction corrections.
- **Analytics and budgets:** explore dated income, spending, cash-flow and wealth charts, and set spending limits.
- **Recurring income and expenses:** schedule weekly, every-two-weeks, monthly or yearly entries with automatic entry or confirmation.
- **CSV import and file export:** preview and import up to 100,000 records with progress, cancellation and full rollback, with native file export.
- **Separate local ledgers:** keep ledgers on your computer, each with optional PIN protection.

This is an early MVP. Use fictional data while evaluating it. The PIN is an app lock, not database encryption.

## Desktop application

React runs inside a Tauri window. Go owns the financial rules and starts a bundled PostgreSQL database. The installed application requires no Docker, Go, Node.js, Rust or separate PostgreSQL installation. Native GTK/WebKit system libraries are normal Linux package prerequisites.

Recurring schedules let you review upcoming and overdue items, adjust or skip an occurrence, and edit future occurrences. The app processes due dates while open and catches up on the next launch. CSV import links unique matching recurring charges to avoid counting them twice. See the [recurring decision](docs/decisions/0010-recurring-occurrences.md).

Pushes and pull requests targeting `main` run backend, frontend and website checks. Maintainers publish both installers and generated notes by starting **Release** via **Actions → Run workflow**, choosing a `patch` (default), `minor` or `major` bump from the highest published stable version; the first release is `1.0.0`. See [manual releases](docs/releases.md). Website deployment uses the separate manual **Publish website** workflow.

## Build from source

Install Git, Go 1.26.9+, Node.js 22.12+ with npm, Python 3.12+ and stable Rust with Cargo. Start in an empty directory on the target system. The example uses stable tag v1.0.41. The release script writes the matching version into the local project files.

### Windows x64 (PowerShell)

Install Visual Studio 2022 Build Tools with Desktop development with C++ and the Windows SDK, WebView2 Runtime, Perl and WinFlexBison (Chocolatey package winflexbison3). Use x64 Developer PowerShell with the MSVC Rust toolchain and the Python Scripts directory on PATH.

```powershell
git clone https://github.com/matheustecchio/gentum-finance.git
cd gentum-finance
git switch --detach v1.0.41
python scripts/release.py 1.0.41
python -m pip install meson ninja
npm.cmd --prefix frontend ci
python scripts/prepare-desktop.py
cd desktop
..\frontend\node_modules\.bin\tauri.cmd build --bundles nsis
```

Installer from the repository root: `desktop/target/release/bundle/nsis/*.exe`.

### Linux x86_64 (Bash)

Use Ubuntu 24.04 or a compatible system. Run only the package installation commands with sudo.

```bash
sudo apt-get update
sudo apt-get install -y build-essential bison flex perl patchelf pkg-config \
  libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev \
  librsvg2-dev libssl-dev
git clone https://github.com/matheustecchio/gentum-finance.git
cd gentum-finance
git switch --detach v1.0.41
python3 scripts/release.py 1.0.41
npm --prefix frontend ci
npm --prefix frontend run desktop:build -- --bundles deb
```

Installer from the repository root: `desktop/target/release/bundle/deb/*.deb`.

### Verify and update

Check that the build finishes without errors and the installer name contains 1.0.41. Install it, launch Gentum Finance as a regular user and create a test ledger with fictional data. Reopen the app and confirm the ledger is still there. Local Windows builds are unsigned and may also be blocked by Smart App Control. Keep Windows security protections enabled.

For development, replace the final build command with `..\frontend\node_modules\.bin\tauri.cmd dev` on Windows or `npm --prefix frontend run desktop:dev` on Linux. Development mode opens a live window without creating an installer.

To update, back up your data, close the app and repeat the steps in a fresh directory using a newer stable tag and its matching version without the leading v. Install the new package manually. Signed updates are planned in [#74](https://github.com/matheustecchio/gentum-finance/issues/74).

Build the public site with `./gentum website`. The static output is `website/dist/`.

## Backup and restore

The desktop application stores each local ledger in PostgreSQL. Full local database backup and restore are available through the development helper. Close Gentum Finance before running either command; the commands take the same exclusive data-directory lock as the application and keep all data local.

```bash
./gentum backup ~/gentum-backups/fictional-wallet.gentumbak
./gentum restore ~/gentum-backups/fictional-wallet.gentumbak
```

These commands need Go 1.26.9+ and prepared bundled PostgreSQL resources (`npm --prefix frontend run desktop:prepare`). They use the same bundled PostgreSQL 17 runtime and the same application data directory as the installed app: normally `$XDG_DATA_HOME/com.gentum.finance` or `~/.local/share/com.gentum.finance` on Linux, and `%LOCALAPPDATA%\com.gentum.finance` on Windows. Use `--data-dir DIR` or `--postgres-dir DIR` to target another local data directory or resource directory. `GENTUM_DATA_DIR` and `GENTUM_POSTGRES_DIR` provide the same defaults.

`backup` writes one gzip-compressed `.gentumbak` archive (mode `0600`) containing every wallet database (the registry and each physical ledger) plus the saved database selection. Its manifest records the backup format version, application name, required PostgreSQL major version (`17`) and applied schema migrations with checksums. Existing output files are never overwritten and failures return a nonzero exit code.

`restore` validates the archive format, entry layout, checksums and compatibility with the application before touching any data. It rejects invalid archives, newer schema histories, mismatched schema checksums and unsupported PostgreSQL majors, and refuses any nonempty target data directory. Restore only creates a fresh installation or dedicated empty volume; it never replaces or removes an existing wallet. Restored older schemas are upgraded by the normal startup migrations. On success, open Gentum Finance normally, unlock PIN-protected ledgers through the usual local-access flow (including recovery code if needed) and verify accounts, exact balances, linked transfers, categories, budgets, schedules, database selection and local-access configuration.

Restore only backups you created and trust. Checksums detect corruption but do not authenticate the source. PostgreSQL executes database definitions during restore. The combined uncompressed database dumps are limited to 16 GiB. Keep enough free space for the dumps and the restored cluster.

Backups contain sensitive wallet contents: transactions, balances, budgets, schedules, the database registry, salted PIN/recovery hashes and the local selection token. They never contain plaintext PINs or recovery codes, or generated PostgreSQL credentials. Keep backup files private, never commit them (`.gitignore` excludes `*.gentumbak`), and do not copy them to shared or cloud storage. No encryption is included. The backup covers PostgreSQL contents only; desktop appearance preferences stored in the webview profile and generated credential files are not copied.

Use a separate, verified backup routine for retired browser/Docker installations. Existing Docker volumes are **not modified or imported automatically**. CSV transaction import is not a complete database backup/restore mechanism.

## Documentation

- [Development and verification](docs/development.md)
- [Architecture](docs/architecture.md)
- [Desktop decision and storage](docs/decisions/0009-tauri-desktop-application.md)
- [Interface design](docs/design.md)
- [Financial API and CSV contract](docs/api/finance.md)
- [Public website](website/README.md)
- [Contributing](CONTRIBUTING.md)

Budgets support named weekly, monthly, yearly and one-time spending limits across
selected categories and same-currency accounts, automatic renewal, period-aware
edits, stop/delete, matching transactions and optional in-app threshold indicators.
