import { expect, test } from "@playwright/test";

for (const width of [1280, 390, 320]) {
  test("Inspect and correct spending at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.install({ time: new Date("2026-10-24T12:00:00Z") });
    await page.addInitScript(() => localStorage.setItem("gentum:appearance", JSON.stringify({ theme: "System" })));
    await page.route("**/auth/status", r => r.fulfill({ json: { unlocked: true, setupRequired: false, pinEnabled: false, databaseName: "Household" } }));
    const accounts = [{ id: "a", currency: "EUR", name: width === 1280 ? "Everyday" : "Very long personal account ".repeat(4) }];
    const categories = [{ id: "food", kind: "EXPENSE", name: "Groceries" }];
    const extra = [
      { categoryId: "travel", name: "Transport", amount: "7450" },
      { categoryId: "home", name: "Home", amount: "6200" },
      { categoryId: "dining", name: "Dining", amount: "4260" },
      { categoryId: "other", name: "Shopping", amount: "2450" },
    ];
    categories.push(...extra.map(row => ({ id: row.categoryId, name: row.name, kind: "EXPENSE" })));
    const buckets = Array.from({ length: 7 }, (_, i) => ({ start: "2026-10-" + (18+i), end: "2026-10-" + (18+i) }));
    const entries = ["Market Square", "Green Grocer", "Corner Bakery", "Fresh Produce", "Westside Market"].map((description, i) => ({
      id: String(i), accountId: "a", categoryId: "food", date: buckets[6-i].start, description,
      amount: "3200", kind: "EXPENSE", currency: "EUR",
    }));
    let saves = 0;
    await page.route("**/graphql", async r => {
      const { variables, query } = r.request().postDataJSON();
      if (variables.action === "editTransaction") {
        saves++;
        await new Promise(resolve => setTimeout(resolve, 350));
        if (saves === 1) return r.fulfill({ json: { errors: [{ message: "Please retry" }] } });
        entries[0].amount = variables.input.amount;
      }
      if (query.includes("entryHistoryTyped")) expect(variables).toMatchObject({ categoryId: "food", start: buckets[0].start, end: buckets[6].end });
      const expense = entries[0].amount === "3200" ? "16000" : "16100";
      const scoped = Boolean(variables.categoryId);
      const daily = [0, 0, 3200, 3200, 3200, 3200, Number(entries[0].amount)];
      const income = scoped ? daily.map(() => 0) : [0, 62500, 0, 0, 18500, 0, 0];
      if (!scoped) extra.forEach((row, i) => daily[i * 2] += Number(row.amount));
      let cumulative = 0;
      const flows = buckets.map((b,i) => ({
        month: b.start, currency: "EUR", income: String(income[i]), expense: String(daily[i]),
        cumulativeExpense: String(cumulative += daily[i]),
      }));
      const received = income.reduce((sum, value) => sum + value, 0);
      const outgoing = [{ categoryId:"food", name:"Groceries", amount:expense }, ...(scoped ? [] : extra)];
      await r.fulfill({ json: { data: {
        executeFinance: "Saved",
        financeSummary: { accounts, categories, entries: [], totals: [], budgets: [], recurring: [], occurrences: [], breakdown: [] },
        overview: { currency:"EUR", today:buckets[6].end, wealth:buckets.map((b,i)=>({ date:b.start, amount: width === 1280 ? String(380000-i*3200) : "-9007199254740993" })), flows:[], rateError:"" },
        entryHistory: { entries, hasEntries:true, totalCount:entries.length },
        cashFlowPage: {
          start:buckets[0].start, end:buckets[6].end, today:buckets[6].end, grouping:"day", previous:"", next:"",
          selectedStart:buckets[0].start, selectedEnd:buckets[6].end, buckets, trendBuckets:buckets, trendFlows:flows, flows,
          totals:[{ currency:"EUR", expense:String(cumulative), net:String(received-cumulative), income:String(received) }], incoming:[], entries:[],
          outgoing:outgoing.map(row => ({ ...row, currency:"EUR", count:row.categoryId === "food" ? "5" : "1", percentage:Math.round(Number(row.amount)*100/cumulative)+"%" })),
        },
      } } });
    });
    const button = (name:string) => page.getByRole("button", { name, exact:true });
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const preview = async (view:string) => {
      await fits();
      if (width !== 1280 || !process.env.GENTUM_PREVIEWS) return;
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await page.screenshot({ path: process.env.GENTUM_PREVIEWS + "/" + view + "-" + colorScheme + ".png" });
      }
    };
    await page.goto("/");
    await button("Week").click();
    await expect(page.locator(".spent-summary")).toBeVisible();
    await preview("analytics");
    if (width === 1280) {
      for (const theme of ["Linen", "Midnight", "Carbon", "System"]) {
        await button("Change theme").click();
        if (theme !== "System") await button(theme === "Linen" ? "Light" : "Dark").click();
        await button(theme).click();
        await page.keyboard.press("Escape");
        if (theme === "System") await expect(page.locator("html")).toHaveAttribute("data-mode", theme);
        else await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await fits();
        await page.mouse.move(0, 0);
        if (theme !== "System" && process.env.GENTUM_PREVIEWS)
          await page.screenshot({path: process.env.GENTUM_PREVIEWS + "/" + theme + ".png"});
      }
    }
    await page.locator(".spent-summary").click();
    await button("Open Groceries transactions").click();
    await button("View filtered transactions").click();
    await button("Collapse navigation").click();
    const edit = button("Edit transaction").first();
    await edit.click();
    await preview("transactions");
    await page.keyboard.press("Escape");
    await expect(edit).toBeFocused();
    await edit.click();
    const amount = page.getByLabel("Amount", { exact:true });
    await amount.fill("33.00");
    await button("Save correction").dblclick();
    await expect(page.getByText("Please retry")).toBeVisible();
    expect(saves).toBe(1);
    await expect(amount).toHaveValue("33.00");
    await button("Save correction").click();
    await expect(page.getByText("Transaction updated")).toBeVisible();
    await expect(edit).toBeFocused();
    await button("Expand navigation").click();
    await button("Analytics").click();
    await expect(button("Week")).toHaveAttribute("aria-pressed","true");
    await expect(button("Open Groceries transactions")).toContainText("161.00");
    await fits();
  });
}
