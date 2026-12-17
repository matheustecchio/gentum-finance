import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSchema, parse, validate } from "graphql";
import { describe, expect, it } from "vitest";
import { historySelection, summaryQuery, summarySnapshot, type FinanceSummary } from "./contract";

describe("typed finance contract", () => {
  it("validates every migrated frontend selection against the documented schema", () => {
    const docs = readFileSync(resolve("../docs/api/graphql.md"), "utf8");
    const sdl = docs.match(/```graphql\r?\n(scalar Cents[\s\S]*?)\r?\n```/)?.[1];
    expect(sdl).toBeDefined();
    const schema = buildSchema(sdl!);
    expect(validate(schema, parse(summaryQuery))).toEqual([]);
    for (const file of ["History.tsx", "Budgets.tsx", "Recurring.tsx"]) {
      const source = readFileSync(resolve("src/features/finance", file), "utf8");
      const query = source.match(/`(query [^`]*entryHistoryTyped[^`]*)`/)?.[1];
      expect(query).toBeDefined();
      expect(validate(schema, parse(query!.replace("${historySelection}", historySelection)))).toEqual([]);
    }
    expect(validate(schema, parse(`{ entryHistoryTyped { entries { unknown } } }`))).toHaveLength(1);
  });

  it("preserves precision, optional values and native scalars at the editor boundary", () => {
    const summary: FinanceSummary = {
      accounts: [{ id: "a", name: "Cash", currency: "EUR", type: "CASH", archived: false,
        initialBalance: "-9223372036854775808", balance: "9223372036854775807" }],
      categories: [{ id: "c", name: "Food", color: "#123456", path: "Food", kind: "EXPENSE", parentId: null }],
      budgets: [{ id: "b", seriesId: "s", name: "Food", currency: "EUR", amount: "9223372036854775807",
        spent: "18446744073709551614", remaining: "-18446744073709551614", frequency: "monthly",
        planStartDate: "2026-10-01", effectiveDate: "2026-10-01", startDate: "2026-10-01", endDate: "2026-10-31",
        nextDate: "2026-11-01", month: "2026-10", stopDate: null, categoryId: "c", alert: true, active: true,
        latestVersion: false, categoryIds: ["c", "d"], accountIds: [], entryIds: ["e"] }],
      recurring: [{ id: "r", accountId: "a", categoryId: "c", kind: "EXPENSE", amount: "9007199254740993",
        description: "", nextDate: "2026-10-01", active: true, frequency: "monthly", mode: "manual", anchorDay: 31, anchorMonth: 1 }],
      occurrences: [{ id: null, entryId: null, recurringId: "r", accountId: "a", categoryId: "c", kind: "EXPENSE",
        amount: "9007199254740993", description: "", date: "2026-10-01", status: "upcoming" }],
      totals: [{ currency: "EUR", income: "9007199254740993", expense: "0", net: "9007199254740993" }],
      breakdown: [],
    };
    const snapshot = summarySnapshot(summary);
    expect(snapshot.accounts[0]).toMatchObject({ initialBalance: "-9223372036854775808", balance: "9223372036854775807", archived: "false" });
    expect(snapshot.categories[0].parentId).toBe("");
    expect(snapshot.budgets[0]).toMatchObject({ spent: "18446744073709551614", remaining: "-18446744073709551614",
      alert: "true", latestVersion: "false", categoryIds: "c,d", accountIds: "", entryIds: "e", stopDate: "" });
    expect(snapshot.recurring[0]).toMatchObject({ anchorDay: "31", anchorMonth: "1", amount: "9007199254740993" });
    expect(snapshot.occurrences?.[0]).toMatchObject({ id: "", entryId: "", status: "upcoming" });
    expect(snapshot.totals[0].income).toBe("9007199254740993");
    expect(snapshot.entries).toEqual([]);
    expect(summary.accounts[0].archived).toBe(false);
  });

  it("keeps empty lists available to editors", () => {
    expect(summarySnapshot({ accounts: [], categories: [], budgets: [], recurring: [], occurrences: [], totals: [], breakdown: [] }))
      .toEqual({ accounts: [], categories: [], budgets: [], recurring: [], occurrences: [], totals: [], breakdown: [], entries: [] });
  });
});
