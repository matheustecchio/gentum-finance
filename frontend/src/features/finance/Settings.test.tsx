import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { FinanceApp } from "./FinanceApp";
Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
  configurable: true,
  value: function (this: HTMLDialogElement) {
    this.open = true;
  },
});
afterEach(() => {
  window.localStorage.removeItem("gentum:analytics");
  vi.unstubAllGlobals();
});
const account = {
  id: "a",
  name: "Wallet",
  type: "CASH",
  currency: "EUR",
  balance: "0",
};
const category = { id: "c", name: "Food", kind: "EXPENSE" };
function ledger(
  accounts: (typeof account)[],
  categories: (typeof category)[],
  failure = "",
) {
  let rejectSave = true;
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/auth/status")
      return new Response(
        JSON.stringify({
          setupRequired: false,
          unlocked: true,
          pinEnabled: false,
        }),
      );
    const body = JSON.parse(String(init?.body));
    if (body.query.startsWith("mutation")) {
      if (rejectSave)
        return new Response(
          JSON.stringify({ errors: [{ message: "Try again" }] }),
        );
      if (body.query.includes("createAccount"))
        accounts.push({
          ...account,
          ...body.variables.input,
          balance: body.variables.input.initialBalance,
        });
      else categories.push({ ...category, ...body.variables.input, id: "new" });
      return new Response(
        JSON.stringify({
          data: body.query.includes("createAccount")
            ? { createAccount: { id: "new" } }
            : { executeFinance: "Saved" },
        }),
      );
    }
    return new Response(
      JSON.stringify(
        failure
          ? { errors: [{ message: failure }] }
          : {
              data: {
                financeSummary: {
                  occurrences: [],
                  breakdown: [],
                  accounts,
                  categories,
                  entries: [],
                  budgets: [],
                  recurring: [],
                  totals: [],
                },
              },
            },
      ),
    );
  });
  vi.stubGlobal("fetch", fetcher);
  return {
    fetcher,
    allowSave: () => {
      rejectSave = false;
    },
  };
}

it("applies Analytics chart preferences immediately and restores them after remount", async () => {
  const { fetcher } = ledger([account], [category]);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (JSON.parse(String(init?.body ?? "{}")).query?.includes("cashFlowPage")) {
      return Response.json({
        data: {
          cashFlowPage: {
            start: "2026-10-01", end: "2026-10-31", today: "2026-10-21",
            grouping: "month", previous: "", next: "", buckets: [], flows: [],
            selectedStart: "2026-10-01", selectedEnd: "2026-10-31",
            totals: [{ currency: "EUR", expense: "100", income: "200", net: "100" }],
            incoming: [], outgoing: [], entries: [],
            trendBuckets: [{ start: "2026-10-19", end: "2026-10-19" }],
            trendFlows: [{ month: "2026-10-19", currency: "EUR", expense: "100", income: "200", cumulativeExpense: "100", cumulativeIncome: "200" }],
          },
        },
      });
    }
    return fetcher(url, init);
  });
  const openAnalyticsSettings = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    const dialog = screen.getByRole("dialog", { name: "Settings" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Analytics" }));
    return within(dialog);
  };
  const initial = render(<FinanceApp />);
  expect(await screen.findByRole("img", { name: /^Spending:/ })).toBeVisible();
  const settings = await openAnalyticsSettings();
  const spentChart = settings.getByRole("combobox", { name: "Spent chart" });
  expect(spentChart).toHaveDisplayValue("Area");
  expect(settings.queryByRole("checkbox", { name: "Combine Spent and Income" })).toBeNull();
  await userEvent.selectOptions(spentChart, "Bars");
  const combine = settings.getByRole("checkbox", { name: "Combine Spent and Income" });
  expect(combine).not.toBeChecked();
  await userEvent.click(combine);
  await userEvent.click(settings.getByRole("button", { name: "Close settings" }));
  expect(screen.getByRole("group", { name: /^Spent and Income:/ })).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "Transactions" }));
  await userEvent.click(within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("button", { name: "Analytics" }));
  expect(await screen.findByRole("group", { name: /^Spent and Income:/ })).toBeVisible();
  initial.unmount();
  render(<FinanceApp />);
  expect(await screen.findByRole("group", { name: /^Spent and Income:/ })).toBeVisible();
  const restored = await openAnalyticsSettings();
  expect(restored.getByRole("checkbox", { name: "Combine Spent and Income" })).toBeChecked();
  await userEvent.selectOptions(restored.getByRole("combobox", { name: "Spent chart" }), "Area");
  expect(restored.queryByRole("checkbox", { name: "Combine Spent and Income" })).toBeNull();
  await userEvent.click(restored.getByRole("button", { name: "Close settings" }));
  expect(screen.getByRole("img", { name: /^Spending:/ })).toBeVisible();
  expect(screen.getByRole("img", { name: /^Income:/ })).toBeVisible();
  expect(screen.queryByRole("group", { name: /^Spent and Income:/ })).toBeNull();
});

it.each([
  ["{", "Area"],
  ["null", "Area"],
  ['{"spentChart":"pie","combineSpentAndIncome":true}', "Area"],
  ['{"spentChart":"bars","combineSpentAndIncome":"true"}', "Bars"],
])(
  "uses safe defaults for malformed Analytics preferences (%s)",
  async (stored, chart) => {
    localStorage.setItem("gentum:analytics", stored);
    ledger([account], [category]);
    render(<FinanceApp />);
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    const dialog = within(screen.getByRole("dialog", { name: "Settings" }));
    await userEvent.click(dialog.getByRole("button", { name: "Analytics" }));
    const spentChart = dialog.getByRole("combobox", { name: "Spent chart" });
    expect(spentChart).toHaveDisplayValue(chart);
    await userEvent.selectOptions(spentChart, "Bars");
    expect(dialog.getByRole("checkbox", { name: "Combine Spent and Income" })).not.toBeChecked();
  },
);

for (const [hasAccount, hasCategory] of [
  [false, false],
  [false, true],
  [true, false],
  [true, true],
]) {
  it(`invites incomplete setup once per visit: account ${hasAccount}, category ${hasCategory}`, async () => {
    ledger(hasAccount ? [account] : [], hasCategory ? [category] : []);
    const view = render(<FinanceApp />);
    expect(
      screen.queryByText("Complete your wallet setup"),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("Refreshing…")).not.toBeInTheDocument(),
    );
    if (hasAccount && hasCategory) {
      expect(
        screen.queryByText("Complete your wallet setup"),
      ).not.toBeInTheDocument();
      return;
    }
    await screen.findByText("Complete your wallet setup");
    await userEvent.click(
      screen.getByRole("button", { name: "Configure later" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.queryByLabelText("Reporting month")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Complete your wallet setup"),
    ).not.toBeInTheDocument();
    view.unmount();
    render(<FinanceApp />);
    await screen.findByText("Complete your wallet setup");
    await userEvent.click(
      screen.getByRole("button", { name: "Open Settings" }),
    );
    expect(screen.getByRole("heading", { name: "Settings" })).toBeVisible();
    expect(
      screen.queryByText("Complete your wallet setup"),
    ).not.toBeInTheDocument();
  });
}
it("suppresses setup invitation on load failure", async () => {
  ledger([], [], "Load failed");
  render(<FinanceApp />);
  await screen.findByText("Load failed");
  expect(
    screen.queryByText("Complete your wallet setup"),
  ).not.toBeInTheDocument();
});
for (const kind of ["account", "category"] as const) {
  it(`keeps ${kind} values on save errors, closes and refreshes after success`, async () => {
    const { fetcher, allowSave } = ledger([], []);
    render(<FinanceApp />);
    await screen.findByText("Complete your wallet setup");
    await userEvent.click(
      screen.getByRole("button", { name: "Create your first account" }),
    );
    if (kind === "category") await userEvent.click(screen.getByRole("button", { name: "Categories" }));
    const trigger = screen.getByRole("button", { name: `Create ${kind}` });
    await userEvent.click(trigger);
    let dialog = screen.getByRole("dialog", { name: `Create ${kind}` });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    dialog = screen.getByRole("dialog", { name: `Create ${kind}` });
    await userEvent.type(
      screen.getByLabelText(
        kind === "account" ? "Account name" : "Category name",
      ),
      "New fixture",
    );
    if (kind === "account") {
      await userEvent.selectOptions(
        screen.getByLabelText("Account type"),
        "CASH",
      );
      await userEvent.selectOptions(screen.getByLabelText("Currency"), "EUR");
      await userEvent.clear(screen.getByLabelText("Opening balance"));
      await userEvent.type(
        screen.getByLabelText("Opening balance"),
        "90071992547409.93",
      );
    } else
      await userEvent.selectOptions(screen.getByLabelText("Kind"), "EXPENSE");
    await userEvent.click(
      within(dialog).getByRole("button", { name: `Create ${kind}` }),
    );
    await within(dialog).findByText("Try again");
    expect(
      screen.getByLabelText(
        kind === "account" ? "Account name" : "Category name",
      ),
    ).toHaveValue("New fixture");
    allowSave();
    await userEvent.click(
      within(dialog).getByRole("button", { name: `Create ${kind}` }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: `Create ${kind}` })).not.toBeInTheDocument(),
    );
    expect(screen.getByText("New fixture")).toBeVisible();
    expect(trigger).toHaveFocus();
    if (kind === "account")
      expect(
        fetcher.mock.calls.some(([, init]) =>
          String(init?.body).includes('"initialBalance":"9007199254740993"'),
        ),
      ).toBe(true);
  });
}

it("keeps setup dismissed through PIN recovery acknowledgement and lock/unlock in the same visit", async () => {
  const { fetcher } = ledger([], []);
  let pinEnabled = false;
  let unlocked = true;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/auth/status")
        return new Response(
          JSON.stringify({ setupRequired: false, pinEnabled, unlocked }),
        );
      if (url === "/auth/pin") {
        pinEnabled = true;
        return new Response(
          JSON.stringify({ recoveryCode: "fictional-recovery-code" }),
        );
      }
      if (url === "/auth/lock" || url === "/auth/unlock") {
        unlocked = url === "/auth/unlock";
        return new Response("{}");
      }
      return fetcher(url, init);
    }),
  );
  render(<FinanceApp />);
  await screen.findByText("Complete your wallet setup");
  await userEvent.click(
    screen.getByRole("button", { name: "Configure later" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Settings" }));
  await userEvent.click(screen.getByRole("button", { name: "Security" }));
  await userEvent.type(screen.getByLabelText("PIN (4 digits)"), "0123");
  await userEvent.type(screen.getByLabelText("Confirm PIN"), "0123");
  await userEvent.click(screen.getByRole("button", { name: "Enable PIN" }));
  await screen.findByText("Save your recovery code");
  await userEvent.click(screen.getByLabelText("I have saved my recovery code"));
  await userEvent.click(
    screen.getByRole("button", { name: "Continue to wallet" }),
  );
  await screen.findByText("A fresh start");
  expect(
    screen.queryByText("Complete your wallet setup"),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Lock now" }));
  await userEvent.type(await screen.findByLabelText("PIN (4 digits)"), "0123");
  await userEvent.click(screen.getByRole("button", { name: "Unlock" }));
  await screen.findByText("A fresh start");
  expect(
    screen.queryByText("Complete your wallet setup"),
  ).not.toBeInTheDocument();
});
