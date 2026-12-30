import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Analytics, calendarDay, validRange } from "./Analytics";
import { bucketLabel } from "./CashFlowChart";
import { calendarBucketLabel } from "./CalendarFlowChart";
import type { Snapshot } from "./client";
const snapshot: Snapshot = {
  accounts: [{ currency: "EUR" }],
  categories: [],
  entries: [],
  totals: [],
  budgets: [],
  recurring: [],
};
const buckets = [
  { start: "2026-10-12", end: "2026-10-18" },
  { start: "2026-10-19", end: "2026-10-25" },
];
beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-21T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const income = {
  categoryId: "salary",
  name: "Salary",
  currency: "EUR",
  amount: "9007199254740993",
  count: "2",
  percentage: "100%",
  color: "#ad5e84",
};
const expense = {
  categoryId: "food",
  name: "Groceries",
  currency: "EUR",
  amount: "100",
  count: "1",
  percentage: "100%",
  color: "#ecc05b",
};
function page(selected = "") {
  return {
    start: "2026-10-19",
    end: "2026-10-25",
    today: "2026-10-21",
    grouping: "day",
    previous: "2026-10-18",
    next: "",
    selectedStart: selected || "2026-10-19",
    selectedEnd: selected || "2026-10-25",
    buckets: Array.from({ length: 7 }, (_, i) => ({
      start: `2026-10-${19 + i}`,
      end: `2026-10-${19 + i}`,
    })),
    flows: [
      {
        month: "2026-10-19",
        currency: "EUR",
        income: "9007199254740993",
        expense: "100",
      },
    ],
    totals: [
      {
        currency: "EUR",
        income: "9007199254740993",
        expense: "100",
        net: "9007199254740893",
      },
    ],
    incoming: [income],
    outgoing: [expense],
    entries: [
      {
        id: "tx",
        date: "2026-10-19",
        description: "Fictional salary",
        account: "Wallet",
        kind: "INCOME",
        currency: "EUR",
        amount: "9007199254740993",
      },
    ],
    trendBuckets: [{ start: "2026-10-19", end: "2026-10-19" }],
    trendFlows: [
      {
        month: "2026-10-19",
        currency: "EUR",
        income: "9007199254740993",
        expense: "100",
        cumulativeIncome: "9007199254740993",
        cumulativeExpense: "100",
      },
    ],
  };
}
function fixture() {
  return vi.fn(async (_url: string, init?: RequestInit) => {
    const b = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({ data: { cashFlowPage: page(b.variables.selected) } }),
    );
  });
}
async function openCash() {
  fireEvent.click(
    await screen.findByRole("button", { name: /Net cash flow · EUR/ }),
  );
  await screen.findByRole("heading", { name: "Money In" });
}
it("uses Dublin dates, readable labels and custom ranges beyond five years", () => {
  expect(calendarDay(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01");
  expect(
    bucketLabel(
      { start: "2026-10-01", end: "2026-10-21" },
      "month",
      "2026-10-21",
    ),
  ).toBe("October 2026 · current");
  expect(bucketLabel(buckets[0], "week", "2026-10-21")).toBe("18 Oct 2026");
  expect(
    bucketLabel(
      { start: "2026-07-01", end: "2026-12-31" },
      "halfYear",
      "2027-01-01",
    ),
  ).toBe("S2 2026");
  expect(
    bucketLabel(
      { start: "2026-01-01", end: "2026-06-30" },
      "halfYear",
      "2027-01-01",
    ),
  ).toBe("S1 2026");
  for (let k = 1; k <= 4; k++)
    expect(
      bucketLabel(
        {
          start: `2026-${String(k * 3 - 2).padStart(2, "0")}-01`,
          end: "2026-12-31",
        },
        "quarter",
        "2027-01-01",
      ),
    ).toBe(`K${k} 2026`);
  expect(validRange("2026-02-30", "2026-03-01", "2026-10-21")).toBe(false);
  expect(validRange("2016-01-01", "2026-10-21", "2026-10-21")).toBe(true);
});

it.each([
  ["2026-06-30T23:30:00Z", "2026-06-01", "Jun"],
  ["2026-01-01T00:00:00Z", "2025-12-01", "Dec"],
])("opens on the previous Dublin calendar month at %s", async (now, anchor, month) => {
  vi.setSystemTime(new Date(now));
  const fetcher = fixture();
  vi.stubGlobal("fetch", fetcher);
  render(<Analytics snapshot={snapshot} />);

  await screen.findByRole("button", { name: /Net cash flow · EUR/ });
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).variables)
    .toMatchObject({ period: "month", anchor });
  const calendar = screen.getByRole("group", { name: "Cash flow calendar" });
  expect(within(calendar).getByRole("button", { name: anchor.slice(0, 4) })).toBeVisible();
  expect(within(calendar).getByRole("button", { name: month })).toHaveAttribute("aria-pressed", "true");
});

it("keeps the selected month across years and uses the annual report when that month is in the future", async () => {
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const { anchor } = JSON.parse(String(init?.body)).variables;
    return Response.json({ data: { cashFlowPage: {
      ...page(), start: anchor, end: anchor === "2025-12-01" ? "2025-12-31" : anchor,
      flows: [], totals: [], incoming: [], outgoing: [], trendFlows: [],
    } } });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<Analytics snapshot={snapshot} />);
  const calendar = within(screen.getByRole("group", { name: "Cash flow calendar" }));
  const button = (name: string) => calendar.getByRole("button", { name });
  const expectRequest = (period: string, anchor: string) =>
    expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body)).variables)
      .toMatchObject({ period, anchor });

  expect(button("Next year")).toBeDisabled();
  expect(button("Nov")).toBeDisabled();
  expect(button("Oct")).toBeEnabled();
  fireEvent.click(button("Oct"));
  expectRequest("month", "2026-10-01");
  fireEvent.click(button("Previous year"));
  expectRequest("month", "2025-10-01");
  expect(button("Oct")).toHaveAttribute("aria-pressed", "true");
  expect(button("Dec")).toBeEnabled();
  fireEvent.click(button("Dec"));
  expectRequest("month", "2025-12-01");
  expect(await screen.findByText(/1\s*[–-]\s*31 Dec 2025/)).toBeVisible();
  expect(screen.getByText("No expenses in this period.")).toBeVisible();

  fireEvent.click(button("Next year"));
  expectRequest("year", "2026-01-01");
  expect(button("2026")).toHaveAttribute("aria-pressed", "true");
  expect(button("Dec")).toBeDisabled();
  fireEvent.click(button("Previous year"));
  expectRequest("year", "2025-01-01");
  fireEvent.click(button("Jan"));
  expectRequest("month", "2025-01-01");
  expect(button("Jan")).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button("2025"));
  expectRequest("year", "2025-01-01");
  expect(button("2025")).toHaveAttribute("aria-pressed", "true");
  expect(button("Jan")).toHaveAttribute("aria-pressed", "false");
  await screen.findByText("No expenses in this period.");
});

it("stops at the earliest supported year", async () => {
  vi.setSystemTime(new Date("1900-01-15T12:00:00Z"));
  const fetcher = fixture();
  vi.stubGlobal("fetch", fetcher);
  render(<Analytics snapshot={snapshot} />);
  await screen.findByRole("button", { name: /Net cash flow · EUR/ });

  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).variables)
    .toMatchObject({ period: "month", anchor: "1900-01-01" });
  expect(screen.getByRole("button", { name: "1900" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Previous year" })).toBeDisabled();
});

it("keeps the detail report open and clears the bucket and transaction page on a calendar jump", async () => {
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const { selected } = JSON.parse(String(init?.body)).variables;
    return Response.json({ data: { cashFlowPage: { ...page(selected), nextOffset: 50 } } });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<Analytics snapshot={snapshot} />);
  await openCash();
  fireEvent.click(screen.getByRole("button", { name: /19 Oct 2026 Income/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Open Salary transactions" }));
  fireEvent.click(await screen.findByRole("button", { name: "Older transactions" }));
  expect(await screen.findByRole("button", { name: "Newer transactions" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Oct" }));

  expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body)).variables)
    .toMatchObject({ period: "month", anchor: "2026-10-01", selected: "", offset: 0, categoryId: "salary" });
  expect(await screen.findByRole("heading", { name: "Transactions" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Show full period" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Newer transactions" })).toBeNull();
});

it("opens the financial dashboard and exposes separate income and expense bars with exact amounts", async () => {
  vi.stubGlobal("fetch", fixture());
  render(<Analytics snapshot={snapshot} />);
  expect(
    await screen.findByRole("button", { name: /Spent · EUR/ }),
  ).toBeVisible();
  await openCash();
  expect(screen.getByLabelText("Net cash flow in EUR")).toHaveTextContent(
    "€90,071,992,547,408.93",
  );
  expect(document.querySelectorAll(".calendar-slot")).toHaveLength(7);
  expect(document.querySelector(".calendar-bar.flow-net")).toBeNull();
  expect(
    calendarBucketLabel(
      { start: "2026-10-19", end: "2026-10-19" },
      "day",
      "week",
      900,
    ),
  ).toBe("Monday");
  const bar = screen.getByRole("button", { name: /19 Oct 2026 Income/ });
  fireEvent.focus(bar);
  expect(screen.getByRole("tooltip", { hidden: true })).toHaveTextContent(
    "€90,071,992,547,409.93",
  );
  fireEvent.keyDown(bar, { key: "Escape" });
  expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
});
it("selects a date, clears it and opens dated category transactions", async () => {
  const fetcher = fixture();
  vi.stubGlobal("fetch", fetcher);
  render(<Analytics snapshot={snapshot} />);
  await openCash();
  fireEvent.click(screen.getByRole("button", { name: /19 Oct 2026 Income/ }));
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(
        (c) =>
          JSON.parse(String(c[1]?.body)).variables.selected === "2026-10-19",
      ),
    ).toBe(true),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Show full period" }),
  );
  await screen.findByRole("heading", { name: "Money In" });
  fireEvent.click(
    screen.getByRole("button", { name: "Open Salary transactions" }),
  );
  expect(await screen.findByText("Fictional salary")).toBeVisible();
  expect(
    JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body)).variables
      .categoryId,
  ).toBe("salary");
  fireEvent.click(screen.getByRole("button", { name: "Clear category" }));
  await waitFor(() =>
    expect(screen.queryByRole("heading", { name: "Transactions" })).toBeNull(),
  );
});
it("changes calendar presets and saves Monday or Sunday week starts", async () => {
  const fetcher = fixture();
  vi.stubGlobal("fetch", fetcher);
  render(<Analytics snapshot={snapshot} />);
  await openCash();
  const more = screen.getByRole("button", { name: "More cash flow periods" });
  for (const [label, period] of [["Week", "week"], ["Semester", "halfYear"], ["5 years", "fiveYears"], ["All", "all"]]) {
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("button", { name: label }));
    await screen.findByRole("heading", { name: "Money In" });
    expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body)).variables.period).toBe(period);
  }
  fireEvent.click(more);
  fireEvent.change(screen.getByLabelText("Week starts on"), {
    target: { value: "0" },
  });
  expect(localStorage.getItem("gentum:week-start")).toBe("0");
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(
        (c) => JSON.parse(String(c[1]?.body)).variables.weekStart === 0,
      ),
    ).toBe(true),
  );
  fireEvent.click(screen.getByRole("button", { name: "Quarter" }));
  await screen.findByRole("heading", { name: "Money In" });
  expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body)).variables)
    .toMatchObject({ period: "quarter", weekStart: 0 });
  expect(screen.queryByRole("button", { name: "4 months" })).toBeNull();
});
it("opens Custom in a modal and restores focus without requesting on cancel", async () => {
  const fetcher = fixture();
  vi.stubGlobal("fetch", fetcher);
  render(<Analytics snapshot={snapshot} />);
  await openCash();
  const more = screen.getByRole("button", { name: "More cash flow periods" });
  fireEvent.click(more);
  fireEvent.click(screen.getByRole("button", { name: "Custom" }));
  expect(
    screen.getByRole("dialog", { name: "Custom date range" }),
  ).toBeVisible();
  const count = fetcher.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(more).toHaveFocus();
  expect(fetcher).toHaveBeenCalledTimes(count);
  fireEvent.click(more);
  fireEvent.click(screen.getByRole("button", { name: "Custom" }));
  fireEvent.change(screen.getByLabelText("Start date"), {
    target: { value: "2016-01-01" },
  });
  fireEvent.change(screen.getByLabelText("End date"), {
    target: { value: "2017-05-04" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await waitFor(() =>
    expect(
      JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body)).variables,
    ).toMatchObject({ period: "custom", start: "2016-01-01", end: "2017-05-04" }),
  );
  expect(more).toHaveFocus();
  expect(screen.getByRole("button", { name: "2017" })).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(screen.getByRole("button", { name: "Jun" }));
  expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body)).variables)
    .toMatchObject({ period: "month", anchor: "2017-06-01" });
});
it("ignores a stale page and retries the current calendar filter", async () => {
  let resolve: ((value: Response) => void) | undefined;
  let count = 0;
  const fetcher = vi.fn(async () => {
    count++;
    if (count === 1)
      return new Promise<Response>((r) => {
        resolve = r;
      });
    if (count === 2) throw new Error("Offline");
    return new Response(JSON.stringify({ data: { cashFlowPage: page() } }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<Analytics snapshot={snapshot} />);
  fireEvent.click(screen.getByRole("button", { name: "2026" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
  await act(async () => {
    resolve?.(
      new Response(
        JSON.stringify({
          data: {
            cashFlowPage: {
              ...page(),
              totals: [
                { currency: "EUR", income: "1", expense: "0", net: "1" },
              ],
            },
          },
        }),
      ),
    );
  });
  expect(
    screen.queryByRole("button", { name: /Net cash flow · EUR/ }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry cash flow" }));
  expect(
    await screen.findByRole("button", { name: /Net cash flow · EUR/ }),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "2026" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
it("opens Spent and Income, switches chart styles and returns to the dashboard", async () => {
  vi.stubGlobal("fetch", fixture());
  render(<Analytics snapshot={snapshot} />);
  fireEvent.click(await screen.findByRole("button", { name: /Spent · EUR/ }));
  expect(
    screen.getByRole("img", { name: "Cumulative expense in EUR" }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "pie chart" }));
  expect(screen.getByRole("img", { name: "Categories in EUR" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Income" }));
  expect(screen.getByRole("button", { name: "bar chart" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: "Back to Analytics" }));
  expect(
    await screen.findByRole("button", { name: /Spent · EUR/ }),
  ).toBeVisible();
});
it("uses individual daily expense and income in separate bars and restores cumulative Area", async () => {
  const data = page();
  data.trendFlows[0] = {
    ...data.trendFlows[0], expense: "200", income: "100", cumulativeExpense: "500",
  };
  vi.stubGlobal("fetch", async () => Response.json({ data: { cashFlowPage: data } }));
  const view = render(<Analytics snapshot={snapshot}
    preferences={{ spentChart: "bars", combineSpentAndIncome: false }} />);
  const spent = await screen.findByRole("img", { name: /^Spent:.*19 Oct/ });
  const income = screen.getByRole("img", { name: /^Income:.*19 Oct/ });
  expect(spent.querySelector("rect title")).toHaveTextContent(/Spent.*€2\.00/);
  expect(income.querySelector("rect title")).toHaveTextContent(/Income.*€1\.00/);
  view.rerender(<Analytics snapshot={snapshot}
    preferences={{ spentChart: "area", combineSpentAndIncome: true }} />);
  expect(screen.getByRole("img", { name: /^Spending:/ }).querySelector(".summary-point"))
    .toHaveAttribute("title", expect.stringContaining("€5.00"));
  expect(screen.getByRole("img", { name: /^Income:/ })).toBeVisible();
});

it("compares monthly bars on one scale per currency, leaves gaps and opens both metric details", async () => {
  const data = page();
  const yearly = {
    ...data,
    start: "2026-01-01",
    end: "2026-12-31",
    grouping: "month",
    trendBuckets: Array.from({ length: 12 }, (_, i) => ({
      start: `2026-${String(i + 1).padStart(2, "0")}-01`,
      end: new Date(Date.UTC(2026, i + 1, 0)).toISOString().slice(0, 10),
    })),
    trendFlows: [
      { month: "2026-01-01", currency: "EUR", expense: "9007199254740993", income: "18014398509481986", cumulativeExpense: "9007199254740993" },
      { month: "2026-03-01", currency: "EUR", expense: "0", cumulativeExpense: "9007199254740993" },
      { month: "2026-11-01", currency: "EUR", expense: "100", income: "300", cumulativeExpense: "9007199254741093" },
      { month: "2026-01-01", currency: "USD", expense: "25", income: "50", cumulativeExpense: "25" },
    ],
    totals: [
      { currency: "EUR", expense: "9007199254740993", income: "18014398509481986", net: "9007199254740993" },
      { currency: "USD", expense: "25", income: "50", net: "25" },
    ],
  };
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    const { variables } = JSON.parse(String(init?.body));
    return Response.json({ data: { cashFlowPage: variables.period === "year" ? yearly : data } });
  });
  render(<Analytics snapshot={snapshot}
    preferences={{ spentChart: "bars", combineSpentAndIncome: true }} />);
  await screen.findByRole("group", { name: /^Spent and Income:/ });
  const calendar = within(screen.getByRole("group", { name: "Cash flow calendar" }));
  const year = calendar.getByRole("button", { name: /^2026$/ });
  fireEvent.click(year);
  expect(year).toHaveAttribute("aria-pressed", "true");
  const [eur, usd] = await screen.findAllByRole("group", { name: /^Spent and Income:.*Jan.*Dec/ });
  const eurBars = eur.querySelectorAll(".summary-grouped-bar");
  const usdBars = usd.querySelectorAll(".summary-grouped-bar");
  const [spent, income] = eurBars;
  expect(eurBars).toHaveLength(2);
  expect(usdBars).toHaveLength(2);
  expect(usdBars[1].getAttribute("height")).toBe("75");
  expect(within(eur).getByRole("button", {
    name: /Jan.*Spent: €90,071,992,547,409\.93.*Income: €180,143,985,094,819\.86/,
  })).toBeInTheDocument();
  expect(within(eur).getByRole("button", {
    name: /Mar.*Spent: €0\.00.*Income: No data/,
  })).toBeInTheDocument();
  expect(within(eur).queryByRole("button", { name: /Feb|Nov/ })).toBeNull();
  const zeroMarks = eur.querySelectorAll("line.summary-grouped-zero");
  expect(zeroMarks).toHaveLength(1);
  expect(zeroMarks[0].getAttribute("y1")).toBe(zeroMarks[0].getAttribute("y2"));
  expect(eur.querySelectorAll(".summary-axis span")).toHaveLength(12);
  expect(eur.querySelectorAll(".summary-axis .is-future")).toHaveLength(2);
  expect(spent.getAttribute("fill")).not.toBe(income.getAttribute("fill"));
  const height = (bar: Element) => Number(bar.getAttribute("height"));
  const bottom = (bar: Element) => Number(bar.getAttribute("y")) + height(bar);
  expect(height(income)).toBeCloseTo(height(spent) * 2);
  expect(bottom(income)).toBe(bottom(spent));
  expect(Number(spent.getAttribute("x")) + Number(spent.getAttribute("width")))
    .toBeLessThanOrEqual(Number(income.getAttribute("x")));

  const spentDetails = screen.getByRole("button", { name: /Spent · EUR/ });
  expect(spentDetails).toHaveTextContent("€90,071,992,547,409.93");
  fireEvent.click(spentDetails);
  expect(screen.getByRole("heading", { name: "Spent" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Back to Analytics" }));
  const incomeDetails = screen.getByRole("button", { name: /Income · EUR/ });
  expect(incomeDetails).toHaveTextContent("€180,143,985,094,819.86");
  fireEvent.click(incomeDetails);
  expect(screen.getByRole("heading", { name: "Income" })).toBeVisible();
});

it("keeps a one-cent grouped bar proportional to a million-cent bar", async () => {
  const data = page();
  data.trendFlows[0] = {
    ...data.trendFlows[0], expense: "1", income: "1000000",
  };
  vi.stubGlobal("fetch", async () => Response.json({ data: { cashFlowPage: data } }));
  render(<Analytics snapshot={snapshot}
    preferences={{ spentChart: "bars", combineSpentAndIncome: true }} />);
  const chart = await screen.findByRole("group", { name: /^Spent and Income:/ });
  const [spent, income] = chart.querySelectorAll(".summary-grouped-bar");
  const height = (bar: Element) => Number(bar.getAttribute("height"));
  expect(height(spent)).toBeGreaterThan(0);
  expect(height(income) / height(spent)).toBeCloseTo(1_000_000);
  expect(within(chart).getByRole("button", {
    name: /19 Oct 2026.*Spent: €0\.01.*Income: €10,000\.00/,
  })).toHaveAttribute("fill", "transparent");
});

it("inspects both exact amounts by keyboard and exposes a date-by-date table", async () => {
  const data = page();
  data.trendBuckets = data.buckets;
  data.trendFlows.push({
    ...data.trendFlows[0], month: "2026-10-21", expense: "0", income: "600",
  });
  vi.stubGlobal("fetch", async () => Response.json({ data: { cashFlowPage: data } }));
  render(<Analytics snapshot={snapshot}
    preferences={{ spentChart: "bars", combineSpentAndIncome: true }} />);
  const chart = within(await screen.findByRole("group", { name: /^Spent and Income:/ }));
  const first = chart.getByRole("button", {
    name: /19 Oct 2026.*Spent: €1\.00.*Income: €90,071,992,547,409\.93/,
  });
  const last = chart.getByRole("button", {
    name: /21 Oct 2026.*Spent: €0\.00.*Income: €6\.00/,
  });
  screen.getByRole("button", { name: /Income · EUR/ }).focus();
  await userEvent.tab();
  expect(first).toHaveFocus();
  expect(screen.getByRole("tooltip", { hidden: true }))
    .toHaveTextContent(/19 Oct 2026.*Spent: €1\.00.*Income: €90,071,992,547,409\.93/);
  await userEvent.keyboard("{ArrowRight}");
  expect(last).toHaveFocus();
  expect(screen.getByRole("tooltip", { hidden: true })).toHaveTextContent(/21 Oct 2026.*Spent: €0\.00.*Income: €6\.00/);
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
  await userEvent.keyboard("{Enter}");
  expect(screen.getByRole("tooltip", { hidden: true })).toHaveTextContent("€6.00");
  await userEvent.tab();
  expect(screen.getByRole("button", { name: /View all/ })).toHaveFocus();
  expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();

  const table = chart.getByRole("table", { name: "Spent and Income amounts in EUR" });
  expect(within(table).getByRole("row", { name: "19 Oct 2026 €1.00 €90,071,992,547,409.93" })).toBeInTheDocument();
  expect(within(table).getByRole("row", { name: "20 Oct 2026 No data No data" })).toBeInTheDocument();
  expect(within(table).getByRole("row", { name: "21 Oct 2026 €0.00 €6.00" })).toBeInTheDocument();
  expect(within(table).queryByRole("row", { name: /22 Oct 2026/ })).toBeNull();
});

it("pages calendar months by keyboard across December and January", async () => {
  vi.setSystemTime(new Date("2026-01-21T12:00:00Z"));
  const december = { start: "2025-12-01", end: "2025-12-31", previous: "2025-11-30", next: "2026-01-01" };
  const reports = {
    "2025-11-30": { start: "2025-11-01", end: "2025-11-30", previous: "2025-10-31", next: "2025-12-01" },
    "2025-12-01": december,
    "2025-12-31": december,
    "2026-01-01": { start: "2026-01-01", end: "2026-01-31", previous: "2025-12-31", next: "" },
  };
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const { anchor } = JSON.parse(String(init?.body)).variables;
    const report = reports[anchor as keyof typeof reports];
    return Response.json({ data: { cashFlowPage: {
      ...page(), ...report, today: "2026-01-21", grouping: "month",
      selectedStart: report.start, selectedEnd: report.end, buckets: [{ start: report.start, end: report.end }],
      flows: [], totals: [], incoming: [], outgoing: [], trendFlows: [], trendBuckets: [],
    } } });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<Analytics snapshot={snapshot} />);
  await openCash();
  const viewport = screen.getByRole("group", { name: "Cash flow period navigation" });
  const calendar = within(screen.getByRole("group", { name: "Cash flow calendar" }));
  const month = (name: string) => calendar.getByRole("button", { name });
  const next = () => screen.getByRole("button", { name: "Next period" });
  expect(month("Dec")).toHaveAttribute("aria-pressed", "true");
  expect(next()).toBeEnabled();
  viewport.focus();
  const navigate = async (key: string, anchor: string, label: string) => {
    fireEvent.keyDown(viewport, { key });
    await screen.findByRole("button", { name: "Next period" });
    expect(viewport).toHaveFocus();
    expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body)).variables)
      .toMatchObject({ period: "month", anchor });
    expect(month(label)).toHaveAttribute("aria-pressed", "true");
    expect(month(anchor.slice(0, 4))).toBeVisible();
  };
  await navigate("ArrowLeft", "2025-11-30", "Nov");
  await navigate("ArrowRight", "2025-12-01", "Dec");
  await navigate("ArrowRight", "2026-01-01", "Jan");
  expect(next()).toBeDisabled();
  expect(month("Feb")).toBeDisabled();
  fireEvent.keyDown(viewport, { key: "ArrowRight" });
  expect(fetcher).toHaveBeenCalledTimes(4);
  await navigate("ArrowLeft", "2025-12-31", "Dec");
  expect(next()).toBeEnabled();
});
it("shows exact category counts, percentages and all categories on demand", async () => {
  const data = page();
  data.incoming = Array.from({ length: 4 }, (_, i) => ({
    ...income,
    categoryId: String(i),
    name: `Income ${i}`,
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ data: { cashFlowPage: data } })),
    ),
  );
  render(<Analytics snapshot={snapshot} />);
  await openCash();
  const list = screen.getByRole("list", { name: "Money In categories in EUR" });
  expect(within(list).getAllByRole("listitem")).toHaveLength(3);
  expect(list).toHaveTextContent("2 transactions");
  expect(list).toHaveTextContent("100%");
  fireEvent.click(screen.getByRole("button", { name: "See all" }));
  expect(within(list).getAllByRole("listitem")).toHaveLength(4);
});

it("labels the dashboard current wealth with its FX date and cached quote status", async () => {
  vi.stubGlobal("fetch", fixture());
  const overview = {
    currency: "EUR",
    today: "2026-10-21",
    wealth: [{ date: "2026-10-21", amount: "100" }],
    flows: [],
    rateDate: "2026-10-20",
    rateCached: true,
    rateError: "",
    converted: true,
  };
  const view = render(<Analytics snapshot={snapshot} overview={overview} />);
  expect(
    screen.getByText(
      "Current total estimated · ECB rates 2026-10-20 · Cached rates (refresh unavailable)",
    ),
  ).toBeVisible();
  view.rerender(
    <Analytics
      snapshot={snapshot}
      overview={{ ...overview, converted: false }}
    />,
  );
  expect(screen.queryByText(/Current total estimated/)).toBeNull();
});

it("labels every semester month, keeps missing months in place and leaves future income unplotted", async () => {
  const semester = Array.from({ length: 6 }, (_, i) => ({
    start: `2026-${String(i + 7).padStart(2, "0")}-01`,
    end: `2026-${String(i + 7).padStart(2, "0")}-${[31, 31, 30, 31, 30, 31][i]}`,
  }));
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    const { variables } = JSON.parse(String(init?.body));
    return Response.json({ data: { cashFlowPage: variables.period === "halfYear" ? {
      ...page(), start: "2026-07-01", end: "2026-12-31", grouping: "month",
      buckets: semester, trendBuckets: semester,
      trendFlows: [
        { month: "2026-07-01", currency: "EUR", income: "100", cumulativeExpense: "20" },
        { month: "2026-09-01", currency: "EUR", income: "300", cumulativeExpense: "60" },
      ],
    } : page() } });
  }));
  render(<Analytics snapshot={snapshot} overview={{
    currency: "EUR", today: "2026-10-21", rateDate: "", rateError: "", converted: false, flows: [],
    wealth: [{ date: "2026-10-01", amount: "100" }, { date: "2026-10-21", amount: "400" }],
  }} />);
  await screen.findByRole("button", { name: /Income · EUR/ });
  fireEvent.click(screen.getByRole("button", { name: "More cash flow periods" }));
  fireEvent.click(screen.getByRole("button", { name: "Semester" }));
  const incomeChart = await screen.findByRole("img", { name: /Income:.*Jul.*Dec/ });
  expect([...incomeChart.querySelectorAll(".summary-axis span")].map((node) => node.textContent))
    .toEqual(["Jul", "Aug", "Sept", "Oct", "Nov", "Dec"]);
  expect(incomeChart.querySelectorAll("rect")).toHaveLength(2);
  const titles = [...incomeChart.querySelectorAll("rect title")].map((node) => node.textContent);
  expect(titles[0]).toMatch(/Jul.*€1.00/);
  expect(titles[1]).toMatch(/Sept.*€3.00/);
  expect(incomeChart.querySelectorAll(".is-future")).toHaveLength(2);
  const wealth = screen.getByRole("img", { name: /Wealth:.*Oct/ });
  expect(wealth).toHaveTextContent("1 Oct");
  expect(wealth).toHaveTextContent("21 Oct");
});


it("keeps the wealth card available when an unsupported history amount cannot be formatted", async () => {
  vi.stubGlobal("fetch", fixture());
  render(<Analytics snapshot={snapshot} overview={{
    currency: "EUR", today: "2026-10-21", rateDate: "", rateError: "", converted: false, flows: [],
    wealth: [{ date: "2026-10-01", amount: "9223372036857491017" }, { date: "2026-10-21", amount: "100" }],
  }} />);
  const wealth = await screen.findByRole("button", { name: /Total Wealth/ });
  expect(wealth).toHaveTextContent("€1.00");
  expect(wealth.querySelectorAll(".summary-point")).toHaveLength(1);
});

it("shows small balance changes across the 30-day wealth preview", async () => {
  vi.stubGlobal("fetch", fixture());
  const wealth = Array.from({ length: 31 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 8, 21 + i)).toISOString().slice(0, 10),
    amount: i < 8 ? "100000000" : i < 20 ? "100010000" : "100006000",
  }));
  render(<Analytics snapshot={snapshot} overview={{
    currency: "EUR", today: "2026-10-21", rateDate: "", rateError: "", converted: false, flows: [], wealth,
  }} />);
  await screen.findByRole("button", { name: /Spent · EUR/ });
  const chart = screen.getByRole("img", { name: /Wealth:/ });
  const markers = [...chart.querySelectorAll<HTMLElement>(".summary-point")];
  const heights = markers.map((point) => parseFloat(point.style.top));
  expect(markers).toHaveLength(31);
  expect(markers[8]).toHaveAttribute("title", expect.stringContaining("€1,000,100.00"));
  expect(markers[20]).toHaveAttribute("title", expect.stringContaining("€1,000,060.00"));
  expect(heights[0] - heights[8]).toBeGreaterThan(10);
  expect(heights[20] - heights[19]).toBeGreaterThan(10);
  expect(heights[8]).toBe(heights[19]);
  expect(heights[20]).toBe(heights[30]);
});

it("keeps a flat wealth history level and plots only available days", async () => {
  vi.stubGlobal("fetch", fixture());
  render(<Analytics snapshot={snapshot} overview={{
    currency: "EUR", today: "2026-10-21", rateDate: "", rateError: "", converted: false, flows: [],
    wealth: [{ date: "2026-10-20", amount: "100000000" }, { date: "2026-10-21", amount: "100000000" }],
  }} />);
  await screen.findByRole("button", { name: /Spent · EUR/ });
  const chart = screen.getByRole("img", { name: /Wealth:.*20.*21 Oct/ });
  const heights = [...chart.querySelectorAll<HTMLElement>(".summary-point")].map((point) => parseFloat(point.style.top));
  expect(heights).toHaveLength(2);
  expect(heights[0]).toBe(heights[1]);
  expect(heights[0]).toBeGreaterThan(25);
  expect(heights[0]).toBeLessThan(75);
});
