# Gentum Finance

A desktop personal-finance application that keeps your ledgers on your computer. Track accounts, transactions, transfers, budgets and spending without an online account.

## Desktop application

React runs inside a Tauri window. Go owns the financial rules and starts a bundled PostgreSQL database. The installed application requires no Docker, Go, Node.js, Rust or separate PostgreSQL installation. Native GTK/WebKit system libraries are normal Linux package prerequisites.

Validated installer targets are **Linux x86_64 (.deb)** on Ubuntu 24.04-compatible systems and **Windows x64 (NSIS .exe)**. Pushes and pull requests targeting `main` run backend, frontend and website checks. Maintainers publish both installers and generated notes by starting **Release** via **Actions → Run workflow**, choosing a `patch` (default), `minor` or `major` bump from the highest published stable version; the first release is `1.0.0`. See [manual releases](docs/releases.md). [Download Gentum Finance](https://matheustecchio.github.io/gentum-finance/#download). Website deployment uses the separate manual **Publish website** workflow. macOS and ARM packages are not supported.

Features include dated Analytics with income/spending/cash-flow and wealth charts, transaction corrections, separate local ledgers, optional PIN protection, recurrence, budgets, CSV previews/import with up to 100,000 records, progress, cancellation and full rollback, and native file export.

Recurring schedules support weekly, every-two-weeks, monthly and yearly income or expenses. Choose automatic entry or confirmation, review upcoming and overdue items, adjust or skip an occurrence, and edit future occurrences. The app processes due dates while open and catches up on the next launch. CSV import links unique matching recurring charges to avoid counting them twice. See the [recurring decision](docs/decisions/0010-recurring-occurrences.md).

This is an early MVP. Use fictional data while evaluating it. The PIN is an app lock, not database encryption.

## Build from source

Use Go 1.26.9+, Node.js 20.19+, Python 3.12+, Rust stable, a C compiler, make, Perl, Bison, Flex, patchelf and the [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/). On Debian/Ubuntu these include WebKitGTK 4.1, GTK 3, Ayatana AppIndicator, librsvg and OpenSSL development packages.

```bash
npm --prefix frontend ci
./gentum build
```

The build verifies and builds the official pinned PostgreSQL source archive, compiles the Go sidecar and packages local assets. The `.deb` is written under `desktop/target/release/bundle/deb/`. Install the package using your distribution's package installer, then open Gentum Finance from the application menu. The first launch initializes its local data without downloading a runtime.

For development, use `./gentum dev`. Build the public site with `./gentum website`; the static output is `website/dist/`.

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
