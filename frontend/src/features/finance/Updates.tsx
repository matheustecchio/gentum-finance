import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

type Offer = [version: string, notes: string];

export function useUpdates() {
  const [enabled, setEnabled] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [visible, setVisible] = useState(false);

  async function check() {
    setBusy(true);
    setOffer(null);
    setMessage("Checking for updates...");
    try {
      const next = await invoke<Offer | null>("check_update");
      setOffer(next);
      setVisible(Boolean(next));
      setMessage(next ? "" : "Gentum Finance is up to date.");
    } catch {
      setMessage("Could not check for updates. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    void invoke<boolean>("update_status").then(on => {
      if (active && on) {
        setEnabled(true);
        void check();
      }
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function install(version: string) {
    setBusy(true);
    setOffer(null);
    setVisible(true);
    setMessage("Downloading and verifying the update. Keep Gentum open.");
    try {
      await invoke("install_update", { version });
    } catch {
      setMessage("Update failed. Check again to retry. If your ledger disconnected, reopen Gentum.");
      setBusy(false);
    }
  }

  const panel = (
    <section className="panel updates" aria-label="Software updates">
      <h3>Software updates</h3>
      {!enabled && <p>In-app updates are unavailable in this build.</p>}
      <p role="status">{message}</p>
      {offer && <>
        <strong>Gentum Finance v{offer[0]} available (installed v{__APP_VERSION__})</strong>
        <p className="release-notes">{offer[1] || "No release notes provided."}</p>
        <p>Save your work first. Installing the official build replaces local code changes and restarts Gentum.</p>
        <button onClick={() => void install(offer[0])}>Download, install and restart</button>
        <button onClick={() => { setVisible(false); setOffer(null); setMessage("Update deferred. Check again when ready."); }}>Later</button>
      </>}
      {enabled && !offer && <button disabled={busy} onClick={() => void check()}>Check for updates</button>}
      <button disabled={busy} onClick={() => void invoke("open_downloads").catch(() =>
        setMessage("Visit https://github.com/matheustecchio/gentum-finance/releases/latest"))}>Official downloads</button>
      {visible && !busy && !offer && <button onClick={() => setVisible(false)}>Dismiss</button>}
    </section>
  );
  return { panel, banner: visible ? panel : null };
}
