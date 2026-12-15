const icons = {
  Appearance: "M12 3a9 9 0 1 0 0 18 2 2 0 0 0 1.6-3.2A2.4 2.4 0 0 1 15.5 14H18c5 0 4-11-6-11ZM7 11h.5M10 7.5h.5M15 8h.5M7.5 15h.5",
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
