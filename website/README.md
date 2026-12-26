# Gentum Finance public website

A standalone, static product and download-status page. It is separate from the financial application in `frontend/`, the local Go service in `backend/`, and desktop packaging in `desktop/`.

## Build and preview

Python 3 is the only build prerequisite. No package installation is required.

```sh
cd website
python3 build.py
python3 -m http.server 4174 --bind 127.0.0.1 --directory dist
```

Open `http://127.0.0.1:4174`. The build checks local asset paths, anchor targets, the external link allowlist, and responsive/reduced-motion CSS rules, then creates `website/dist/`. It does not verify remote URL availability or replace visual and accessibility review.

All runtime assets are local, including Inter and JetBrains Mono with their SIL Open Font Licenses in `assets/fonts/`. The page has no JavaScript, analytics, external font requests, or financial application connection. The Analytics, Transactions and Budgets screenshots show the application in test mode with fictional data. Keep all three at the same aspect ratio (16:10) and review the CSS crops in the Features section after replacing them.

To reproduce the screenshots, run `npm ci` in `frontend/`, then `npm run dev -- --mode test --host 127.0.0.1 --port 5187`. From the repository root, run `node website/capture-screenshots.mjs`. Install Playwright's Chromium first, or set `GENTUM_CHROME_PATH` to an existing Chromium executable. The capture uses the current React UI with intercepted test transport, a fictional December 2026 ledger, Carbon with the default Theme accent, and a 1440 × 900 viewport at 1.5 device scale (2160 × 1350 PNGs). It never connects to a native ledger. Rebuild the website after capture and inspect all preview tabs and feature crops at desktop and mobile widths.

## Hosting boundary

Only the contents of `dist/` belong on a static host. Do not deploy the repository, application frontend, backend, desktop package sources, databases, or local configuration with this site. Assets use relative paths so the site also works below a host subdirectory. There are no server routes or environment variables.

Run **Publish website** manually on main to deploy the checked static build to [GitHub Pages](https://matheustecchio.github.io/gentum-finance/). CI and Release do not deploy the site. Update the version, filenames and signing notice in index.html after verifying new release assets.

## Content

Edit `index.html` for product copy and `assets/styles.css` for layout and design. Keep the optional PIN description explicit: it is an app lock, not database encryption. Product documentation, source code, releases, and issue links point to the public `matheustecchio/gentum-finance` repository.
