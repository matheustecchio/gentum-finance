import { historySelection, type HistoryEntry, type HistoryPage, type HistoryResponse } from "./contract";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SvgIcon } from "./SvgIcon";
import pencilIcon from "../../assets/icons/pencil.svg";
import plusIcon from "../../assets/icons/plus.svg";
import "./history.css";
import { execute, graphql, type Row } from "./client";
import { formatMoney, toCents } from "../accounts/money";
export type Filters = {
  search?: string;
  accountId?: string;
  start: string;
  end: string;
  categoryId: string;
  subcategoryId: string;
};
export const clearFilters: Filters = {
  start: "",
  end: "",
  categoryId: "",
  subcategoryId: "",
};
export function historyPages(current: number, total: number): (number | string)[] {
 const pages: (number | string)[] = [];
 let last = 0;
 const start = Math.min(Math.max(1, current - 2), Math.max(1, total - 4));
 const window = Array.from({ length: Math.min(5, total) }, (_, i) => start + i);
 const candidates = [...new Set([1, ...window, total])].filter(n => n >= 1 && n <= total).sort((a, b) => a - b);
 for (const n of candidates) {
  if (last && n - last > 1) pages.push(`gap-${last}`);
  pages.push(n); last = n;
 }
 return pages;
}
export function History({
  categories,
  accounts,
  filters,
  onFilters,
  onSaved,
  onAdd,
  revision = 0,
}: {
  categories: Row[];
  accounts: Row[];
  filters: Filters;
  onFilters: (f: Filters) => void;
  onSaved?: () => Promise<void>;
  onAdd?: (trigger: HTMLButtonElement) => void;
  revision?: number;
}) {
  const [editing, setEditing] = useState<HistoryEntry>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const root = useRef<HTMLElement>(null);
  const returnToEntry = useRef<string | undefined>(undefined);
  const tableScroll = useRef(0);
  const restoreFocus = useRef(false);
  const [editError, setEditError] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [result, setPage] = useState<HistoryPage>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const loadedRevision = useRef(-1);
  const term = filters.search?.trim().toLowerCase();
  const local = Boolean(term || filters.accountId);
  const matches = local && result ? result.entries.filter(entry =>
    (!filters.accountId || entry.accountId === filters.accountId) &&
    (!term || entry.description.toLowerCase().includes(term))
  ) : undefined;
  const page = matches && result ? {
    ...result, totalCount: matches.length,
    entries: matches.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
  } : result;
  const remotePage = local ? 1 : pageNumber;
  const limit = local ? 100 : pageSize;
  const totalPages = Math.max(1, Math.ceil((page?.totalCount ?? 0) / pageSize));
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    setPage(undefined);
    const requestPage = (number: number) => graphql<HistoryResponse>(
      `query History($start:String,$end:String,$categoryId:String,$limit:Int,$page:Int){entryHistory: entryHistoryTyped(start:$start,end:$end,categoryId:$categoryId,limit:$limit,page:$page) ${historySelection}}`,
      { start: filters.start, end: filters.end, categoryId: filters.categoryId, limit, page: number },
    );
    async function fetchHistory() {
      const { entryHistory } = await requestPage(remotePage);
      const last = Math.max(1, Math.ceil(entryHistory.totalCount / limit));
      if (!current) return;
      if (remotePage > last) { setPageNumber(last); return; }
      const entries = [...entryHistory.entries];
      // The API supports dates and category only. Search the entire scoped result.
      for (let n = 2; local && current && n <= last; n++) {
        const next = await requestPage(n);
        entries.push(...next.entryHistory.entries);
      }
      if (current) {
        loadedRevision.current = retry;
        setPage({ ...entryHistory, entries });
      }
    }
    void fetchHistory()
      .catch((e) => {
        if (current)
          setError(e instanceof Error ? e.message : "Unable to load history");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [filters.start, filters.end, filters.categoryId, local, remotePage, limit, retry, revision]);
  useEffect(() => {

    if (!editing && !saving && !loading && page && loadedRevision.current === retry && restoreFocus.current) {
      const buttons = root.current?.querySelectorAll<HTMLButtonElement>("[data-edit-entry]");
      const trigger = [...(buttons ?? [])].find(button => button.dataset.editEntry === returnToEntry.current);
      const target = trigger ?? root.current?.querySelector<HTMLButtonElement>(".history-clear-filters");
      const scroller = root.current?.querySelector(".table-scroll");
      if (scroller) scroller.scrollTop = tableScroll.current;
      target?.focus({ preventScroll: true });
      if (target && document.activeElement === target) restoreFocus.current = false;
    }
  }, [editing, saving, loading, page, retry]);
  useEffect(() => {
    if (page && pageNumber > totalPages) setPageNumber(totalPages);
  }, [page, pageNumber, totalPages]);
  const closeEditor = () => { if (!savingRef.current) { restoreFocus.current = true; setEditing(undefined); } };
  const change = (values: Partial<Filters>) => {
    setPageNumber(1);
    onFilters({ ...filters, ...values });
  };
  return (
    <section ref={root} className="panel transaction-history">
      <h2>Transaction history</h2>
      {editing && <DetailPanel title="Edit transaction" onClose={closeEditor}>
      <form key={editing.id} aria-label="Edit transaction" onSubmit={async (event) => {
        event.preventDefault();
        if (savingRef.current) return;
        savingRef.current = true; setSaving(true); setEditError("");
        const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Row;
        try {
          const amount = toCents(values.amount);
          if (BigInt(amount) <= 0n) throw new Error("Amount must be positive");
          await execute("editTransaction", { ...values, id: editing.id, amount });
          restoreFocus.current = true; setEditing(undefined); setRetry(v => v + 1);
          await onSaved?.();
        } catch (e) { setEditError(e instanceof Error ? e.message : "Unable to save correction"); }
        finally { savingRef.current = false; setSaving(false); }
      }}>
        <h2>Edit transaction</h2>
        <fieldset disabled={saving}>
        <p>{accounts.find(a => a.id === editing.accountId)?.name} · {editing.kind} · {editing.currency}</p>
        <label>Amount<input name="amount" required inputMode="decimal" autoFocus defaultValue={`${BigInt(editing.amount) / 100n}.${(BigInt(editing.amount) % 100n).toString().padStart(2, "0")}`} /></label>
        <label>Date<input name="date" required type="date" min="1900-01-01" max="9998-12-31" defaultValue={editing.date} /></label>
        <label>Description<input name="description" maxLength={200} defaultValue={editing.description} /></label>
        <label>Transaction category<select name="categoryId" required defaultValue={editing.categoryId ?? ""}>
          {categories.filter(c => c.kind === editing.kind).map(c => <option key={c.id} value={c.id}>{c.path || c.name}</option>)}
        </select></label>
        {editError && <p role="alert">{editError}</p>}
        </fieldset>
        <div className="transaction-edit-actions" aria-busy={saving}>
        <button type="button" className="secondary" disabled={saving} onClick={closeEditor}>Cancel</button>
        <button type="submit" disabled={saving}>{saving ? "Saving…" : "Save correction"}</button>
        </div>
      </form></DetailPanel>}
      <HistoryToolbar filters={filters} accounts={accounts} categories={categories}
        change={change} pageSize={pageSize} onSize={size => { setPageNumber(1); setPageSize(size); }}
        onAdd={page && !page.hasEntries ? onAdd : undefined} />
      {loading && <p role="status">Loading history…</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button onClick={() => setRetry((v) => v + 1)}>Retry history</button>
        </div>
      )}
      {page && (
        <>
          {!page.entries.length && (
            <p>
              {page.hasEntries
                ? "No transactions match these filters."
                : "No transactions yet. Add your first transaction."}
            </p>
          )}
          {!!page.entries.length && (
            <HistoryTable>
                  {page.entries.map((e) => (
                    <tr key={e.id} data-selected={editing?.id === e.id}>
                      <td>{e.date}</td>
                      <td>
                        {accounts.find((a) => a.id === e.accountId)?.name ??
                          e.accountId}
                        <small>
                          {categories.find((c) => c.id === e.categoryId)
                            ?.path ||
                            categories.find((c) => c.id === e.categoryId)
                              ?.name ||
                            "Transfer"}
                        </small>
                      </td>
                      <td className={`history-kind kind-${e.kind.toLowerCase()}`}>{e.kind === "INCOME" ? "Income" : e.kind === "EXPENSE" ? "Expense" : e.kind.replace("_", " ")}</td>
                      <td className="history-description">{e.description || "—"}</td>
                      <AmountCell entry={e} />
                      <td>{["INCOME", "EXPENSE"].includes(e.kind) && !e.transferId && !e.recurringId && <button className="history-edit" data-edit-entry={e.id} aria-label="Edit transaction" title="Edit transaction" disabled={saving} onClick={event => { tableScroll.current = event.currentTarget.closest(".table-scroll")?.scrollTop ?? 0; returnToEntry.current = e.id; setEditing({ ...e }); setEditError(""); }}><SvgIcon className="button-icon" src={pencilIcon} /></button>}</td>
                    </tr>
                  ))}
            </HistoryTable>
          )}
        </>
      )}
      {page && page.totalCount > 0 && <nav className="history-pagination" aria-label="History pages">
        <span className="muted">{page.totalCount} transactions · {totalPages} {totalPages === 1 ? "page" : "pages"}</span>
        <div className="history-page-buttons">
          <button aria-label="Previous page" disabled={loading || pageNumber === 1} onClick={() => setPageNumber(n => n - 1)}>Previous</button>
          {historyPages(pageNumber, totalPages).map(n => typeof n === "number"
            ? <button key={n} aria-label={`Page ${n}`} aria-current={n === pageNumber ? "page" : undefined} disabled={loading} onClick={() => setPageNumber(n)}>{n}</button>
            : <span key={n} aria-hidden="true">…</span>)}
          <button aria-label="Next page" disabled={loading || pageNumber >= totalPages} onClick={() => setPageNumber(n => n + 1)}>Next</button>
        </div>
      </nav>}
    </section>
  );
}

function DetailPanel({ title, onClose, children }: {
  title: string; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="transaction-edit-dialog" aria-label={title}
      onCancel={event => { event.preventDefault(); onClose(); }}>
      {children}
    </dialog>
  );
}

function AmountCell({ entry }: { entry: HistoryEntry }) {
  return (
    <td className={`money history-amount kind-${entry.kind.toLowerCase()}`}>
      {formatMoney(entry.amount, entry.currency)}{" "}
      <small>{entry.currency}</small>
    </td>
  );
}

function HistoryTable({ children }: { children: ReactNode }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Account / category</th>
            <th>Kind</th>
            <th className="history-description">Description</th>
            <th className="history-amount">Amount</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function HistoryToolbar({ filters, accounts, categories, change, pageSize, onSize, onAdd }: {
  filters: Filters;
  accounts: Row[];
  categories: Row[];
  change: (values: Partial<Filters>) => void;
  pageSize: number;
  onSize: (size: number) => void;
  onAdd?: (trigger: HTMLButtonElement) => void;
}) {
  return (
    <>
      <div className="form-grid history-fields">
        <label>Search<input type="search" placeholder="Description" value={filters.search ?? ""} onChange={event => change({ search: event.target.value })} /></label>
        <label>Filter account<select value={filters.accountId ?? ""} onChange={event => change({ accountId: event.target.value })}>
          <option value="">All accounts</option>
          {accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select></label>
        <label>
          Start date
          <input
            type="date"
            value={filters.start}
            onChange={(e) => change({ start: e.target.value })}
          />
        </label>
        <label>
          End date
          <input
            type="date"
            value={filters.end}
            onChange={(e) => change({ end: e.target.value })}
          />
        </label>
        <label>
          Category
          <select
            aria-label="Category"
            value={filters.categoryId}
            onChange={(e) =>
              change({ categoryId: e.target.value, subcategoryId: "" })
            }
          >
            <option value="">All categories</option>
            {["INCOME", "EXPENSE"].map((kind) => (
              <optgroup
                key={kind}
                label={kind === "INCOME" ? "Income" : "Expense"}
              >
                {categories
                  .filter((c) => !c.parentId && c.kind === kind)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      <div className="history-toolbar">
        <div className="history-filter-actions">
          {(["search", "accountId", "categoryId", "start", "end"] as const).map(key => {
            const value = filters[key];
            if (!value) return null;
            const label = key === "accountId" ? accounts.find(a => a.id === value)?.name :
              key === "categoryId" ? categories.find(c => c.id === value)?.name :
              key === "start" ? "From " + value : key === "end" ? "Until " + value : value;
            return <button key={key} className="filter-chip" aria-label={`Remove ${label ?? value}`}
              onClick={() => change(key === "categoryId" ? { categoryId: "", subcategoryId: "" } : { [key]: "" })}>
              {label ?? value} &times;
            </button>;
          })}
          <button className="secondary history-clear-filters" onClick={() => { change({ ...clearFilters, search: "", accountId: "" }); }}>Clear filters</button>
          <label className="history-page-size">
            <select aria-label="Rows per page" value={pageSize} onChange={e => { onSize(Number(e.target.value)); }}>
              {[10, 25, 50, 100].map(size => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
        </div>
        {onAdd && <button aria-haspopup="dialog" onClick={event => onAdd(event.currentTarget)}><SvgIcon className="button-icon" src={plusIcon} />Add transaction</button>}
      </div>
    </>
  );
}
