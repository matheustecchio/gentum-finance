import { useUpdates } from "./Updates";
import { summaryQuery, summarySnapshot, type SummaryResponse } from "./contract";
import { About, SettingsIcon } from "./About";
import { Appearance } from "./Appearance";
import { AnalyticsSettings, useAnalyticsPreferences } from "./AnalyticsSettings";
import { Budgets } from "./Budgets";
import { Recurring } from "./Recurring";
import { MAX_CSV_BYTES, useCSVImport } from "./CSVImport";
import { SvgIcon } from "./SvgIcon";
import { saveExport } from "../../desktop";
import { Databases } from "../security/Databases";
import { CategoryColor } from "./CategoryColor";
import "./categories.css";
import { OverviewCharts, PrimaryCurrency, dublinMonth } from "./Overview";
import { History, clearFilters, type Filters } from "./History";
import binIcon from "../../assets/icons/bin.svg";
import pencilIcon from "../../assets/icons/pencil.svg";
import plusIcon from "../../assets/icons/plus.svg";
import exitIcon from "../../assets/icons/exit.svg";
import { Brand } from "../../app/Brand";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  LocalAccess,
  useLocalAccess,
  AccessSettings,
} from "../security/LocalAccess";
import { formatMoney, toCents } from "../accounts/money";
import { execute, graphql, type Row, type Snapshot } from "./client";

type Field = {
  name: string;
  label: string;
  type?: string;
  value?: string;
  options?: { value: string; label: string; kind?: string }[];
  optional?: boolean;
  autoFocus?: boolean;
};
const currencies = ["EUR", "GBP", "USD", "BRL"].map((value) => ({
  value,
  label: value,
}));
const kinds = ["EXPENSE", "INCOME"].map((value) => ({
  value,
  label: value === "EXPENSE" ? "Expense" : "Income",
}));
const today = () => new Date().toISOString().slice(0, 10);
function Form({
  title,
  fields,
  submit,
  onSubmit,
  onBusy,
  onCancel,
}: {
  onCancel?: () => void;
  onBusy?: (busy: boolean) => void;
  title: string;
  fields: Field[];
  submit: string;
  onSubmit: (values: Row) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedKind, setSelectedKind] = useState("");
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    onBusy?.(true);
    setError("");
    try {
      await onSubmit(Object.fromEntries(new FormData(form).entries()) as Row);
      form.reset();
      setSelectedKind("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  return (
    <form className="panel" onSubmit={send}>
      <h2>{title}</h2>
      {onCancel && (
        <button type="button" className="text-button transaction-close" aria-label="Close transaction form"
          disabled={busy} onClick={onCancel}>&times;</button>
      )}
      <div className="form-grid">
        {fields.map((field) => (
          <label key={field.name}>
            {field.label}
            {field.options ? (
              <select
                aria-label={field.label}
                name={field.name}
                key={
                  field.name === "categoryId" || field.name === "parentId"
                    ? selectedKind
                    : field.name
                }
                onChange={
                  field.name === "kind"
                    ? (e) => setSelectedKind(e.target.value)
                    : undefined
                }
                defaultValue={field.value ?? ""}
                required={!field.optional}
              >
                <option value="" disabled={!field.optional}>
                  Choose…
                </option>
                {field.options
                  .filter(
                    (option) =>
                      !fields.some((f) => f.name === "kind") ||
                      !("kind" in option) ||
                      option.kind === selectedKind,
                  )
                  .map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
              </select>
            ) : (
              <input
                autoFocus={field.autoFocus}
                name={field.name}
                type={field.type ?? "text"}
                defaultValue={field.value}
                required={!field.optional}
                maxLength={
                  field.type === "password"
                    ? 256
                    : field.type === "email"
                      ? 320
                      : 200
                }
                {...(field.name === "amount" || field.name === "initialBalance"
                  ? { inputMode: "decimal", placeholder: "0.00" }
                  : {})}
              />
            )}
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className={onCancel ? "transaction-actions" : undefined}>
        {onCancel && <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button>}
        <button disabled={busy} type="submit">{busy ? "Saving\u2026" : submit}</button>
      </div>
    </form>
  );
}
const empty: Snapshot = {
  accounts: [],
  categories: [],
  entries: [],
  budgets: [],
  recurring: [],
  totals: [],
};
const tabs = [
  "Analytics",
  "Transactions",
  "Transfers",
  "Budgets",
  "Recurring",
  "Import & export",
];
const sections = ["Appearance", "Analytics", "Accounts", "Categories", "Databases", "Security", "About"] as const;
type SettingsSection = typeof sections[number];

export function FinanceApp() {
  const updates = useUpdates();
  const [setupDismissed, setSetupDismissed] = useState(false);
  return (
    <LocalAccess>
      <Wallet
        updates={updates}
        setupDismissed={setupDismissed}
        dismissSetup={() => setSetupDismissed(true)}
      />
    </LocalAccess>
  );
}
function Wallet({
  updates,
  setupDismissed,
  dismissSetup,
}: {
  updates: ReturnType<typeof useUpdates>;
  setupDismissed: boolean;
  dismissSetup: () => void;
}) {
  const { status, lock } = useLocalAccess();
  const [filters, setFilters] = useState<Filters>({ ...clearFilters });
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const [deleting, setDeleting] = useState<Row>();
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  useEffect(() => {
    if (deleting) deleteDialog.current?.showModal();
    else deleteTrigger.current?.focus();
  }, [deleting]);
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState("Analytics");
  const [analyticsPreferences, setAnalyticsPreferences] = useAnalyticsPreferences();
  const [month] = useState(dublinMonth);
  const [data, setData] = useState<Snapshot>(empty);
  const [settings, setSettings] = useState<SettingsSection>();
  const settingsDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = settingsDialog.current;
    if (settings && dialog && !dialog.open) dialog.showModal();
  }, [settings]);

  function closeSettings() {
    settingsDialog.current?.close?.();
    setSettings(undefined);
    setNotice("");
  }

  function openSettings(section: SettingsSection) {
    setNotice("");
    setSettings(section);
  }

  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<{ csv: string; accountId: string; count: number; transactions: Row[]; errors: Row[]; errorCount?: number }>();

  const [previewBusy, setPreviewBusy] = useState(false);
  const previewVersion = useRef(0);
  const [importAccount, setImportAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [automationError, setAutomationError] = useState("");
  const processing = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [creating, setCreating] = useState<"account" | "category" | "transaction">();
  const [renaming, setRenaming] = useState<Row>();
  const renameTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { if (!renaming) renameTrigger.current?.focus(); }, [renaming]);
  const [createBusy, setCreateBusy] = useState(false);
  const createTrigger = useRef<HTMLButtonElement | null>(null);
  const openCreation = (
    kind: "account" | "category" | "transaction",
    trigger: HTMLButtonElement,
  ) => {
    createTrigger.current = trigger;
    setCreating(kind);
  };
  const closeCreation = () => setCreating(undefined);
  useEffect(() => {
    if (!creating) createTrigger.current?.focus();
  }, [creating]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await graphql<SummaryResponse>(
        summaryQuery,
        { month },
      );
      const summary = summarySnapshot(result.financeSummary);
      setData(summary);
      setLoaded(true);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load");
    } finally {
      setLoading(false);
    }
  }, [month]);
  const processSchedules = useCallback(async () => {
    if (processing.current) return;
    processing.current = true;
    try {
      await execute("processRecurring", {});
      setAutomationError("");
    } catch (e) { setAutomationError(e instanceof Error ? e.message : "Unable to update recurring transactions"); }
    finally { await load(); processing.current = false; }
  }, [load]);
  useEffect(() => {
    void processSchedules();
    const timer = window.setInterval(() => { if (!document.hidden) void processSchedules(); }, 60_000);
    const wake = () => { if (!document.hidden) void processSchedules(); };
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", wake); document.removeEventListener("visibilitychange", wake); };
  }, [processSchedules]);
  const save = async (action: string, input: Row) => {
    const values = { ...input };
    if (values.amount) values.amount = toCents(values.amount);
    const result = await execute(action, values);
    setNotice(result);
    await load();
  };
  const importer = useCSVImport(async (message) => { setNotice(message); setPreview(undefined); await load(); });
  const importBusy = importer.busy;
  const act = async (action: string, input: Row = {}) => {
    setError("");
    try {
      setNotice(await execute(action, input));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operation failed");
    }
  };
  const options = (rows: Row[]) =>
    rows.map((row) => ({
      value: row.id,
      ...(row.kind ? { kind: row.kind } : {}),
      label:
        (row.path || row.name) +
        (row.currency ? ` · ${row.currency}` : ""),
    }));
  const account = (id: string) =>
    data.accounts.find((a) => a.id === id)?.name ?? id;
  const category = (id: string) =>
    data.categories.find((c) => c.id === id)?.path ||
    data.categories.find((c) => c.id === id)?.name ||
    "Transfer";
  const eligibleAccounts = data.accounts.filter((a) => a.archived !== "true");
  const destination =
    eligibleAccounts.find((a) => a.id === importAccount) ??
    (eligibleAccounts.length === 1 ? eligibleAccounts[0] : undefined);
  const [historyRevision, setHistoryRevision] = useState(0);
  function openTransaction(trigger: HTMLButtonElement) {
    setNotice("");
    openCreation("transaction", trigger);
  }
  const entryFields: Field[] = [
    { name: "kind", label: "Kind", options: kinds },
    { name: "accountId", label: "Account", options: options(data.accounts) },
    {
      name: "categoryId",
      label: "Category (must match kind)",
      options: options(data.categories),
    },
    { name: "amount", label: "Amount (decimal, account currency)" },
    { name: "date", label: "Date", type: "date", value: today() },
    { name: "description", label: "Description", optional: true },
  ];
  return (
    <div className={collapsed ? "app-shell collapsed" : "app-shell"}>
      {importer.popup}
      <aside className="sidebar">
        <div className="rail-brand">
          <button className="rail-toggle" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg>
          </button>
          <Brand />
        </div>
        <span className="eyebrow">{status.databaseName || "Your local wallet"}</span>
        <nav aria-label="Main navigation">
          <div className="navigation-links">
            {tabs.map((t) => (
              <button
                key={t} title={t} aria-label={t}
                className={tab === t ? "active" : ""}
                aria-current={tab === t ? "page" : undefined}
                onClick={() => {
                  setTab(t);
                  setNotice("");
                }}
              >
                <NavigationIcon name={t} /><span>{t}</span>
              </button>
            ))}
          </div>
          <button
            className="add-transaction" aria-label="Add transaction" title="Add transaction"
            aria-haspopup="dialog"
            onClick={event => openTransaction(event.currentTarget)}
          >
            <SvgIcon className="button-icon" src={plusIcon} /><span>Add transaction</span>
          </button>
          <div className="profile">
            <button aria-label="Settings" title="Settings" aria-haspopup="dialog" onClick={() => openSettings("Appearance")}>
              <span aria-hidden="true" className="settings-gear" /><span>Settings</span>
            </button>
            {status.pinEnabled && (
              <button
                className="text-button" aria-label="Lock now" title="Lock now"
                onClick={async () => {
                  try {
                    await lock();
                  } catch (e) {
                    setError(
                      e instanceof Error ? e.message : "Unable to lock wallet",
                    );
                  }
                }}
              >
                <SvgIcon className="button-icon" src={exitIcon} /><span>Lock now</span>
              </button>
            )}
          </div>
        </nav>
      </aside>
      <main className={tab === "Analytics" ? "analytics-main" : undefined}>
        <header className="page-header">
          <div>
            <NavigationIcon name={tab} />
            <h1>{tab}</h1>

          </div>

          <button className="theme-trigger" aria-haspopup="dialog" aria-label="Change theme"
            title="Change theme" onClick={() => openSettings("Appearance")}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
              <circle cx="12" cy="12" r="9" /><path fill="currentColor" d="M12 3a9 9 0 0 0 0 18Z" />
            </svg>
          </button>
        </header>
        {!settings && notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
        {!settings && error && (
          <p role="alert" className="error">
            {error} <button onClick={() => void load()}>Retry</button>
          </p>
        )}
        {automationError && <p role="alert" className="error">Recurring update failed: {automationError} <button onClick={() => void processSchedules()}>Retry recurring update</button></p>}
        {loading && <p role="status">Refreshing…</p>}
        {loaded &&
          !loading &&
          !error &&
          !setupDismissed &&
          (!data.accounts.length || !data.categories.length) && (
            <section className="panel" aria-labelledby="setup-title">
              <h2 id="setup-title">Complete your wallet setup</h2>
              <p>
                {!data.accounts.length && !data.categories.length
                  ? "Create an account and categories to start recording transactions."
                  : !data.accounts.length
                    ? "Create an account to start recording transactions."
                    : "Create categories to organize your transactions."}
              </p>
              <div className="actions">
                <button
                  onClick={() => {
                    dismissSetup();
                    openSettings(data.accounts.length ? "Categories" : "Accounts");
                  }}
                >
                  Open Settings
                </button>
                <button className="secondary" onClick={dismissSetup}>
                  Configure later
                </button>
              </div>
            </section>
          )}
        <div hidden={tab !== "Analytics"}>
            {loaded && !error && (
              <OverviewCharts onInspect={(start, end, categoryId) => {
                setFilters({ ...clearFilters, start, end, categoryId });
                setTab("Transactions");
                setNotice("");
                window.scrollTo(0, 0);
              }} snapshot={data} month={month} onManage={() => openSettings("Accounts")}
                preferences={analyticsPreferences} />
            )}
            {loaded && !data.accounts.length && (
              <section className="panel empty">
                <h2>A fresh start</h2>
                <p>
                  Create an account, then record your first
                  transaction.
                </p>
                <button onClick={() => openSettings("Accounts")}>
                  Create your first account
                </button>
              </section>
            )}
        </div>
        {settings && (
          <dialog className="settings-dialog" ref={settingsDialog} aria-labelledby="settings-title"
            onCancel={event => { if (event.target === event.currentTarget) closeSettings(); }}
            onClick={event => {
              if (event.target === event.currentTarget) closeSettings();
            }}>
            <div className="settings-layout">
              <header>
                <h2 id="settings-title">Settings</h2>
                <button className="text-button" aria-label="Close settings" onClick={closeSettings}>&times;</button>
              </header>
              <nav aria-label="Settings sections">
                {sections.map(section => section === "Databases" && !status.databaseId ? null : (
                  <button key={section} className={settings === section ? "active" : ""}
                    aria-current={settings === section ? "true" : undefined}
                    onClick={() => openSettings(section)}>
                    <SettingsIcon name={section} />{section}
                  </button>
                ))}
              </nav>
              <div className="settings-content" key={settings}>
                {notice && <p role="status" className="notice">{notice}</p>}
                {error && <p role="alert" className="error">{error}</p>}
                {settings === "Appearance" && <Appearance />}
                {settings === "Analytics" && (
                  <AnalyticsSettings preferences={analyticsPreferences} onChange={setAnalyticsPreferences} />
                )}
                {settings === "Accounts" && (
                  <>
                    <PrimaryCurrency />
                    <AccountList
                      rows={data.accounts}
                      onCreate={(e) => openCreation("account", e.currentTarget)}
                    />
                    {creating === "account" && (
                      <CreationDialog
                        title="Create account"
                        busy={createBusy}
                        onClose={closeCreation}
                      >
                        <Form
                          onBusy={setCreateBusy}
                          title="Add an account"
                          submit="Create account"
                          fields={[
                            { name: "name", label: "Account name" },
                            {
                              name: "type",
                              label: "Account type",
                              options: [
                                "CURRENT",
                                "SAVINGS",
                                "CASH",
                                "CREDIT_CARD",
                              ].map((value) => ({
                                value,
                                label: value.replace("_", " "),
                              })),
                            },
                            {
                              name: "currency",
                              label: "Currency",
                              options: currencies,
                            },
                            {
                              name: "initialBalance",
                              label: "Opening balance",
                              value: "0.00",
                            },
                          ]}
                          onSubmit={async (values) => {
                            await graphql(
                              "mutation Account($input:CreateAccountInput!){createAccount(input:$input){id}}",
                              {
                                input: {
                                  ...values,
                                  initialBalance: toCents(values.initialBalance),
                                },
                              },
                            );
                            setNotice("Account created");
                            await load();
                            closeCreation();
                          }}
                        />
                      </CreationDialog>
                    )}
                  </>
                )}
                {settings === "Categories" && (
                  <>
                    {creating === "category" && (
                      <CreationDialog
                        title="Create category"
                        busy={createBusy}
                        onClose={closeCreation}
                      >
                        <Form
                          onBusy={setCreateBusy}
                          title="Add a category"
                          submit="Create category"
                          fields={[
                            { name: "name", label: "Category name" },
                            { name: "kind", label: "Kind", options: kinds },
                            {
                              name: "parentId",
                              label: "Parent category (optional)",
                              optional: true,
                              options: options(
                                data.categories.filter((c) => !c.parentId),
                              ),
                            },
                          ]}
                          onSubmit={async (values) => {
                            await save("category", values);
                            closeCreation();
                          }}
                        />
                      </CreationDialog>
                    )}
                    {renaming && (
                      <CreationDialog title="Edit category" busy={createBusy} onClose={() => setRenaming(undefined)}>
                        <Form title="Edit category" submit="Save changes" onBusy={setCreateBusy}
                          fields={[{ name: "name", label: "Category name", value: renaming.name, autoFocus: true }]}
                          onSubmit={async (values) => {
                            const name = values.name.trim();
                            if ([...name].length < 1 || [...name].length > 100) throw new Error("Category name must contain 1–100 characters");
                            if (data.categories.some(c => c.id !== renaming.id && c.kind === renaming.kind && (c.parentId || "") === (renaming.parentId || "") && c.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error("A category with this name already exists in this group");
                            await save("renameCategory", { id: renaming.id, name });
                            setRenaming(undefined);
                          }} />
                      </CreationDialog>
                    )}
                    <section className="panel">
                      <div className="section-heading">
                        <h2>Your categories</h2>
                        <button
                          onClick={(e) => openCreation("category", e.currentTarget)}
                        >
                          Create category
                        </button>
                      </div>
                      <ul className="item-list category-list">
                        {data.categories.map((c) => (
                          <li key={c.id}>
                            <div className="category-identity">
                              <CategoryColor category={c} />
                              <strong>{c.path || c.name}</strong>
                              <span className={`badge category-kind-${c.kind.toLowerCase()}`}>
                                {c.kind === "INCOME" ? "Income" : "Expense"}
                              </span>
                            </div>
                            <div className="category-actions">
                            <button className="edit-category" aria-label={`Edit ${c.path || c.name}`} onClick={(e) => { renameTrigger.current = e.currentTarget; setRenaming(c); }}>
                              <SvgIcon className="button-icon" src={pencilIcon} />
                            </button>
                            <button
                              className="delete-category"
                              aria-label={`Delete ${c.path || c.name}`}
                              onClick={(e) => {
                                deleteTrigger.current = e.currentTarget;
                                setDeleting(c);
                                setDeleteError("");
                              }}
                            >
                              <img src={binIcon} alt="" />
                            </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                      {!data.categories.length && <p>No categories yet.</p>}
                    </section>
                  </>
                )}
                {settings === "Databases" && <Databases />}
                {settings === "Security" && <AccessSettings />}
                {settings === "About" && <><About database={status.databaseName || "My database"} />{updates.panel}</>}
              </div>
            </div>
          </dialog>
        )}
        {creating === "transaction" && (
          <CreationDialog title="Add transaction" busy={createBusy} onClose={closeCreation} inlineActions>
            <Form
              title="Record a transaction"
              submit="Save transaction"
              fields={entryFields}
              onBusy={setCreateBusy}
              onCancel={closeCreation}
              onSubmit={async values => {
                await save("transaction", values);
                setHistoryRevision(value => value + 1);
                closeCreation();
              }}
            />
          </CreationDialog>
        )}
        {tab === "Transactions" && (
          <History
            categories={data.categories}
            accounts={data.accounts}
            filters={filters}
            onFilters={setFilters}
            onSaved={async () => { setNotice("Transaction updated"); await load(); }}
            revision={historyRevision}
            onAdd={openTransaction}
          />
        )}
        {deleting && (
          <dialog
            ref={deleteDialog}
            aria-labelledby="delete-category-title"
            className="category-dialog"
            onCancel={(e) => {
              e.preventDefault();
              if (!deleteBusy) setDeleting(undefined);
            }}
          >
            <div className="panel">
              <h2 id="delete-category-title">
                Delete {deleting.path || deleting.name}?
              </h2>
              <p>
                Only categories without children, transactions, budgets or
                schedules can be deleted.
              </p>
              {deleteError && <p role="alert">{deleteError}</p>}
              <div className="actions">
                <button
                  autoFocus
                  disabled={deleteBusy}
                  onClick={() => setDeleting(undefined)}
                >
                  Cancel
                </button>
                <button
                  className="delete-category-confirm"
                  disabled={deleteBusy}
                  onClick={async () => {
                    setDeleteBusy(true);
                    setDeleteError("");
                    try {
                      await execute("deleteCategory", { id: deleting.id });
                      setFilters((f) =>
                        f.categoryId === deleting.id
                          ? { ...f, categoryId: "", subcategoryId: "" }
                          : f.subcategoryId === deleting.id
                            ? { ...f, subcategoryId: "" }
                            : f,
                      );
                      setNotice("Category deleted");
                      setDeleting(undefined);
                      await load();
                    } catch (e) {
                      setDeleteError(
                        e instanceof Error
                          ? e.message
                          : "Unable to delete category",
                      );
                    } finally {
                      setDeleteBusy(false);
                    }
                  }}
                >
                  {deleteBusy ? "Deleting…" : "Delete category"}
                </button>
              </div>
            </div>
          </dialog>
        )}
        {tab === "Transfers" && (
          <>
            <Form
              title="Move money between accounts"
              submit="Save transfer"
              fields={[
                {
                  name: "fromId",
                  label: "From account",
                  options: options(data.accounts),
                },
                {
                  name: "toId",
                  label: "To account (same currency)",
                  options: options(data.accounts),
                },
                { name: "amount", label: "Amount" },
                { name: "date", label: "Date", type: "date", value: today() },
                { name: "description", label: "Description", optional: true },
              ]}
              onSubmit={(values) => save("transfer", values)}
            />
            <p className="muted">
              Both entries are saved together. Currency conversion is not
              supported.
            </p>
          </>
        )}
        {tab === "Budgets" && <Budgets data={data} month={month} refresh={load} />}
        {tab === "Recurring" && <Recurring data={data} refresh={async () => { await processSchedules(); await load(); }} />}
        {tab === "Import & export" && (
          <section className="panel">
            <h2>Portable transaction CSV</h2>
            <p>
              Import income and expense transactions using exact integer cents
              (100 = 1.00). Create accounts and categories first. Imports are
              all-or-nothing. Up to 100,000 records and 32 MiB per file. Identical completed files are not imported twice.
            </p>
            <p>
              Header:{" "}
              <code>date,kind,category_id,amount_cents,description</code>
            </p>
            <label>
              Import into account
              <select
                aria-label="Import into account"
                value={destination?.id ?? ""}
                disabled={importBusy}
                onChange={(e) => { previewVersion.current++; setPreview(undefined); setImportAccount(e.target.value); }}
              >
                <option value="">Choose an account…</option>
                {eligibleAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.currency}
                  </option>
                ))}
              </select>
            </label>
            {destination ? (
              <p>
                Destination: {destination.name} · {destination.currency}
              </p>
            ) : (
              <p>
                {eligibleAccounts.length
                  ? "Choose the destination account before importing."
                  : "Create an account before importing."}
              </p>
            )}
            <p>
              Legacy compatibility: six-column files with account_id keep each
              row’s original account, regardless of this selection.
            </p>
            <label>
              Choose CSV file
              <input
                type="file"
                accept=".csv,text/csv"
                disabled={importBusy}
                onChange={async (e) => {
                  const version = ++previewVersion.current;
                  setPreview(undefined);
                  const file = e.target.files?.[0];
                  if (file) {
                    if (file.size > MAX_CSV_BYTES) {
                      setError("Use a CSV of at most 32 MiB");
                      return;
                    }
                    const text = await file.text();
                    if (version === previewVersion.current) setCsv(text);
                  }
                }}
              />
            </label>
            <label>
              CSV content
              <textarea
                value={csv}
                disabled={importBusy}
                onChange={(e) => { previewVersion.current++; setPreview(undefined); setCsv(e.target.value); }}
                rows={8}
              />
            </label>
            {preview && preview.csv === csv && preview.accountId === (destination?.id ?? "") && <section aria-label="CSV preview">
              <h3>Import preview: {preview.count} transactions</h3>
              <p>Showing up to 50 sample records and 50 errors. The complete file is validated. Limit: 100,000 records and 32 MiB.</p>
              {preview.errors.map((error, i) => <p role="alert" key={i}>CSV record {error.record}: {error.message}</p>)}
              {!!preview.transactions.length && <div className="table-scroll"><table><thead><tr><th>CSV record</th><th>Date</th><th>Account</th><th>Category</th><th>Kind</th><th>Amount</th><th>Description</th></tr></thead><tbody>
                {preview.transactions.map(row => <tr key={row.record}><td>{row.record}</td><td>{row.date}</td><td>{row.account}</td><td>{row.category}</td><td>{row.kind}</td><td>{formatMoney(row.amount, row.currency)} · {row.currency}</td><td>{row.description}{row.recurringMatch && <small>{row.recurringMatch}</small>}</td></tr>)}
              </tbody></table></div>}
              <p>Review these records, then choose Import CSV to confirm. Confirmation validates all records again.</p>
            </section>}
            <div className="actions">
              <button
                disabled={
                  previewBusy || importBusy || !csv ||
                  (!destination &&
                    !csv.startsWith(
                      "date,account_id,category_id,kind,amount_cents,description",
                    ))
                }
                onClick={async () => {
                  const version = ++previewVersion.current;
                  if (new Blob([csv]).size > MAX_CSV_BYTES) { setError("Use a CSV of at most 32 MiB"); return; }
                  setPreview(undefined); setPreviewBusy(true); setError("");
                  const accountId = destination?.id ?? "";
                  try {
                    const result = await graphql<{ previewImport: { count: number; transactions: Row[]; errors: Row[]; errorCount?: number } }>("query PreviewImport($input:FinanceInput!){previewImport(input:$input)}", { input: { csv, accountId } });
                    if (version === previewVersion.current) setPreview({ ...result.previewImport, csv, accountId });
                  } catch (e) { if (version === previewVersion.current) setError(e instanceof Error ? e.message : "Unable to preview CSV"); }
                  finally { setPreviewBusy(false); }
                }}
              >
                {previewBusy ? "Previewing…" : "Preview CSV"}
              </button>
              <button disabled={importBusy || !preview || preview.errors.length > 0 || preview.csv !== csv || preview.accountId !== (destination?.id ?? "")}
                onClick={async () => {
                  if (importBusy || !preview || preview.errors.length || preview.csv !== csv || preview.accountId !== (destination?.id ?? "")) return;
                  await importer.start({ csv: preview.csv, accountId: preview.accountId }, preview.count);
                }}> {importBusy ? "Importing…" : "Import CSV"} </button>
              <button
                className="secondary"
                onClick={async () => {
                  try {
                    const result = await execute("export", {});
                    await saveExport("gentum-transactions.zip", Uint8Array.from(atob(result), (c) => c.charCodeAt(0)));
                  } catch (e) {
                    setError(String(e));
                  }
                }}
              >
                Export CSV
              </button>
              <button
                className="secondary"
                disabled={importBusy}
                onClick={() => {
                  previewVersion.current++; setPreview(undefined);
                  setCsv("date,kind,category_id,amount_cents,description\n");
                }}
              >
                Use CSV template
              </button>
            </div>
            <h3>Category IDs</h3>
            {data.categories.map((c) => (
              <p key={c.id}>
                {c.path || c.name} ({c.kind}) · <code>{c.id}</code>
              </p>
            ))}
            <p className="muted">
              Exports include a separate CSV for every account in a ZIP, named
              by account and currency, with all income and expenses across all
              dates. Linked transfers and schedules are excluded. Spreadsheet
              formula prefixes are escaped with an apostrophe.
            </p>
          </section>
        )}
      </main>
      {!settings && updates.notification}
    </div>
  );
}
function AccountList({
  rows,
  onCreate,
}: {
  rows: Row[];
  onCreate?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Your accounts</h2>
        {onCreate && <button onClick={onCreate}>Create account</button>}
      </div>
      <ul className="item-list">
        {rows.map((a) => (
          <li key={a.id}>
            <div>
              <strong>{a.name}</strong>
              <small>
                {a.type.replace("_", " ")} · {a.currency}
              </small>
            </div>
            <strong className="money">
              {formatMoney(a.balance, a.currency)}
            </strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CreationDialog({
  inlineActions = false,
  title,
  busy,
  onClose,
  children,
}: {
  title: string;
  busy: boolean;
  onClose: () => void;
  inlineActions?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    if (inlineActions) dialog.current?.querySelector("select")?.focus();
  }, [inlineActions]);
  return (
    <dialog
      ref={dialog}
      className={`category-dialog creation-dialog${inlineActions ? " transaction-dialog" : ""}`}
      onClick={event => {
        if (inlineActions && event.target === event.currentTarget && !busy) onClose();
      }}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = dialog.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]",
        );
        if (!controls?.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      {children}
      {!inlineActions && (
        <div className="dialog-footer">
          <button className="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
        </div>
      )}
    </dialog>
  );
}


const paths: Record<string, string> = {
  Analytics: "M4 20V10h4v10zM10 20V4h4v16zM16 20V8h4v12z",
  Transactions: "M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6M9 12h6",
  Transfers: "M3 8h17l-4-4M21 16H4l4 4",
  Budgets: "M10 3a9 9 0 1 0 11 11H10zM14 3v7h7a8 8 0 0 0-7-7z",
  Recurring: "M4 11a8 8 0 0 1 14-5l2 3m0-5v5h-5M20 13a8 8 0 0 1-14 5l-2-3m0 5v-5h5",
  "Import & export": "M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5",
};
function NavigationIcon({ name }: { name: string }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={paths[name]} /></svg>;
}
