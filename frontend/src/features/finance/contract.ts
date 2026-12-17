import type { Snapshot, Row } from "./client";

export type EntryKind = "INCOME" | "EXPENSE" | "TRANSFER_IN" | "TRANSFER_OUT";
type CategoryKind = "INCOME" | "EXPENSE";
type RecurringFrequency = "weekly" | "fortnightly" | "monthly" | "yearly";
export type HistoryEntry = {
  id: string; accountId: string; categoryId: string | null;
  kind: EntryKind; amount: string; description: string; date: string;
  currency: string; transferId: string | null; recurringId: string | null;
};
export type HistoryPage = {
  entries: HistoryEntry[]; nextCursor: string | null; hasEntries: boolean; totalCount: number;
};
export type HistoryResponse = { entryHistory: HistoryPage };
export const historySelection = `{
  entries { id accountId categoryId kind amount description date currency transferId recurringId }
  nextCursor hasEntries totalCount
}`;

type SummaryAccount = {
  id: string; name: string; currency: string; type: "CURRENT" | "SAVINGS" | "CASH" | "CREDIT_CARD";
  archived: boolean; initialBalance: string; balance: string;
};
type SummaryCategory = { id: string; name: string; color: string; path: string; kind: CategoryKind; parentId: string | null };
type SummaryBudget = {
  id: string; seriesId: string; name: string; currency: string; amount: string;
  spent: string; remaining: string; frequency: "once" | "weekly" | "monthly" | "yearly";
  planStartDate: string; effectiveDate: string; startDate: string; endDate: string;
  nextDate: string; month: string; stopDate: string | null; categoryId: string | null;
  alert: boolean; active: boolean; latestVersion: boolean;
  categoryIds: string[]; accountIds: string[]; entryIds: string[];
};
type SummaryRecurring = {
  id: string; accountId: string; categoryId: string; kind: CategoryKind;
  amount: string; description: string; nextDate: string; active: boolean;
  frequency: RecurringFrequency; mode: "manual" | "automatic"; anchorDay: number; anchorMonth: number;
};
type SummaryOccurrence = {
  id: string | null; entryId: string | null; recurringId: string; accountId: string;
  categoryId: string; kind: CategoryKind; amount: string; description: string; date: string;
  status: "pending" | "posted" | "linked" | "skipped" | "upcoming";
};
export type FinanceSummary = {
  accounts: SummaryAccount[]; categories: SummaryCategory[]; budgets: SummaryBudget[];
  recurring: SummaryRecurring[]; occurrences: SummaryOccurrence[];
  totals: { currency: string; income: string; expense: string; net: string }[];
  breakdown: { categoryId: string; currency: string; direct: string; total: string }[];
};
export type SummaryResponse = { financeSummary: FinanceSummary };
export const summaryQuery = `query Finance($month:String!) {
  financeSummary: financeSummaryTyped(month:$month) {
    accounts { id name currency type archived initialBalance balance }
    categories { id name color path kind parentId }
    budgets { id seriesId name currency amount spent remaining frequency planStartDate effectiveDate startDate endDate nextDate month stopDate categoryId alert active latestVersion categoryIds accountIds entryIds }
    recurring { id accountId categoryId kind amount description nextDate active frequency mode anchorDay anchorMonth }
    occurrences { id entryId recurringId accountId categoryId kind amount description date status }
    totals { currency income expense net }
    breakdown { categoryId currency direct total }
  }
}`;

// Existing editors still use dynamic string rows. Keep this compatibility at one
// boundary while the transport has a concrete, nullable, field-selected contract.
export function summarySnapshot(summary: FinanceSummary): Snapshot {
  const rows = (items: object[]): Row[] => items.map(item => Object.fromEntries(
    Object.entries(item).map(([key, value]) => [key, Array.isArray(value) ? value.join(",") : value == null ? "" : String(value)]),
  ));
  return {
    accounts: rows(summary.accounts), categories: rows(summary.categories), budgets: rows(summary.budgets),
    recurring: rows(summary.recurring), occurrences: rows(summary.occurrences), totals: rows(summary.totals),
    breakdown: rows(summary.breakdown), entries: [],
  };
}
