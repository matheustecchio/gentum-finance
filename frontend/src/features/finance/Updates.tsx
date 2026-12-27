import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

const releases = "https://github.com/matheustecchio/gentum-finance/releases";

export function useUpdates() {
  const [enabled, setEnabled] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [visible, setVisible] = useState(false);
  const [notesFailed, setNotesFailed] = useState(false);

  async function check() {
    setBusy(true);
    setVersion(null);
    setVisible(false);
    setNotesFailed(false);
    setMessage("Checking for updates...");
    try {
      const next = await invoke<string | null>("check_update");
      setVersion(next);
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
    setVersion(null);
    setNotesFailed(false);
    setVisible(true);
    setMessage("Downloading and verifying the update. Keep Gentum open.");
    try {
      await invoke("install_update", { version });
    } catch {
      setMessage("Update failed. Check again to retry. If your ledger disconnected, reopen Gentum.");
      setBusy(false);
    }
  }

  function dismiss() {
    setVisible(false);
    if (version) setMessage("Update deferred. Check again when ready.");
    setVersion(null);
  }

  const releaseNotes = version && (
    <a className="update-notes-link" href={`${releases}/tag/v${encodeURIComponent(version)}`}
      target="_blank" rel="noopener noreferrer"
      onAuxClick={event => event.preventDefault()}
      onClick={event => {
        event.preventDefault();
        setNotesFailed(false);
        void invoke("open_release_notes", { version }).catch(() => setNotesFailed(true));
      }}>
      Release notes
    </a>
  );
  const notesError = notesFailed && <p role="alert">Could not open your browser. You can copy the release notes link.</p>;
  const updateButton = version && (
    <button className="update-install" onClick={() => void install(version)}>Update</button>
  );
  const panel = (
    <section className="panel updates" aria-label="Software updates">
      <h3>Software updates</h3>
      {!enabled && <p>In-app updates are unavailable in this build.</p>}
      <p role="status">{message}</p>
      {version && <>
        <strong>Gentum Finance v{version} is ready.</strong>
        <p>Save your work before updating. Gentum will restart.</p>
        {releaseNotes}
        {notesError}
        <div className="update-settings-actions">
          {updateButton}
          <button onClick={dismiss}>Later</button>
        </div>
      </>}
      {enabled && !version && <button disabled={busy} onClick={() => void check()}>Check for updates</button>}
      <button disabled={busy} onClick={() => void invoke("open_downloads").catch(() =>
        setMessage(`Visit ${releases}/latest`))}>Official downloads</button>
    </section>
  );

  const notification = (
    <>
      <div className="update-announcement" role="status">
        {visible && (version ? `Update available. Gentum Finance v${version} is ready.` : message)}
      </div>
      {visible && (
        <section className="update-notification" aria-label="Software update">
          {!busy && (
            <button type="button" className="update-dismiss" aria-label="Dismiss update notification"
              onClick={dismiss}>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                strokeWidth="1.5" strokeLinecap="round"><path d="m4 4 8 8m0-8-8 8" /></svg>
            </button>
          )}
          <h2>{version ? "Update available" : busy ? "Updating Gentum Finance" : "Update failed"}</h2>
          {version ? <>
            <p className="update-version">Gentum Finance v{version} is ready.</p>
            <p>Save your work before updating. Gentum will restart.</p>
            {releaseNotes}
            {notesError}
            {updateButton}
          </> : <>
            <p>{message}</p>
            {!busy && <button onClick={() => void check()}>Check again</button>}
          </>}
        </section>
      )}
    </>
  );
  return { panel, notification };
}
