import { useState } from "react";
import { openLicense } from "../../desktop";
import { Brand } from "../../app/Brand";

const icons = {
  Appearance: "M12 3a9 9 0 1 0 0 18 2 2 0 0 0 1.6-3.2A2.4 2.4 0 0 1 15.5 14H18c5 0 4-11-6-11ZM7 11h.5M10 7.5h.5M15 8h.5M7.5 15h.5",
  Analytics: "M4 20V10h4v10zM10 20V4h4v16zM16 20v-8h4v8z",
  Accounts: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM2 10h20M6 15h4",
  Categories: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  Databases: "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0Zm0 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
  Security: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8.5 12l2.5 2.5 5-5",
  About: "M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20ZM12 11v5M12 7.5v.3",
  External: "M14 3h7v7M21 3 10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
};

export function SettingsIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[name]} />
    </svg>
  );
}

const technologies = [
  "Tauri", "Rust", "React", "TypeScript", "Vite", "Apollo Client", "GraphQL",
  "Go", "PostgreSQL", "React Hook Form", "Zod", "Vitest", "Playwright",
];

export function About({ database }: { database: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <section className="panel about-settings">
      <h2><Brand /></h2>
      <dl>
        <div><dt>Version</dt><dd className="app-version">v{__APP_VERSION__}{import.meta.env.DEV ? " (dev)" : ""}</dd></div>
        <div><dt>Local database</dt><dd className="active-database">{database}</dd></div>
        <div>
          <dt>License</dt>
          <dd>
            <a className="license-link" href="https://github.com/matheustecchio/gentum-finance/blob/main/LICENSE"
              target="_blank" rel="noopener noreferrer" onClick={event => {
                if (import.meta.env.MODE === "test") return;
                event.preventDefault();
                setFailed(false);
                void openLicense().catch(() => setFailed(true));
              }}>
              MIT License on GitHub <SettingsIcon name="External" />
            </a>
            {failed && <small role="alert">Could not open your browser. Copy the link to view the license.</small>}
          </dd>
        </div>
      </dl>
      <h3>Credits</h3>
      <dl>
        <div><dt>Created by</dt><dd>Matheus Tecchio</dd></div>
      </dl>
      <h3>Technologies</h3>
      <ul className="about-tech">{technologies.map(name => <li key={name}>{name}</li>)}</ul>
    </section>
  );
}
