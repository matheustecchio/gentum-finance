import { expect, test, type Locator } from "@playwright/test";

for (const mode of ["Light", "Dark"]) {
  test(`desktop control states in ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(mode => localStorage.setItem("gentum:appearance", JSON.stringify({ mode })), mode);
    await page.route("**/auth/status", r => r.fulfill({ json: { unlocked: true, setupRequired: false, pinEnabled: false } }));
    await page.route("**/graphql", r => r.fulfill({ json: { data: {
      financeSummary: { accounts: [{ id: "wallet", name: "Demo wallet", currency: "EUR" }], categories: [{ id: "food", name: "Food", kind: "EXPENSE" }], entries: [], totals: [], budgets: [], recurring: [], occurrences: [], breakdown: [] },
      entryHistory: { entries: [{ id: "demo", date: "2026-12-01", accountId: "wallet", categoryId: "food", kind: "EXPENSE", amount: "1234", currency: "EUR", description: "Demo groceries" }], hasEntries: true, totalCount: 1 },
    } } }));
    await page.goto("/");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const shot = async (name: string) => page.screenshot({ path: `test-results/borders-after-${mode}-${name}.png`, fullPage: true });
    const neutral = async (control: Locator) => {
      const border = async (token: string) => page.evaluate(token => {
        const probe = document.createElement("span");
        probe.style.border = `1px solid var(${token})`;
        document.body.append(probe);
        const color = getComputedStyle(probe).borderTopColor;
        probe.remove();
        return color;
      }, token);
      for (const accent of ["Theme", "Gentum", "Graphite", "Blue", "Teal", "Green", "Gold", "Orange", "Rose", "Violet"]) {
        await page.locator("html").evaluate((el, accent) => { el.dataset.accent = accent; }, accent);
        await control.evaluate(el => (el as HTMLElement).blur());
        const rest = await control.evaluate(el => getComputedStyle(el).backgroundImage + getComputedStyle(el).backgroundColor);
        await expect(control).toHaveCSS("border-top-color", await border("--border"));
        await control.hover();
        await expect(control).toHaveCSS("border-top-color", await border("--control-border"));
        expect(await control.evaluate(el => getComputedStyle(el).backgroundImage + getComputedStyle(el).backgroundColor)).not.toBe(rest);
        await control.focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        await expect(control).toBeFocused();
        await expect(control).toHaveCSS("outline-style", "solid");
        await expect(control).toHaveCSS("outline-width", "2px");
        await page.mouse.move(0, 0);
      }
      await page.locator("html").evaluate(el => { el.dataset.accent = "Theme"; });
    };
    await button("Transactions").click();
    const edit = button("Edit transaction");
    await expect(edit).toBeVisible();
    await shot("transactions");
    await neutral(edit);
    await shot("transactions-focus");
    await edit.evaluate(el => (el as HTMLElement).blur());
    await button("Transfers").hover();
    await expect(button("Transfers")).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await expect(button("Transactions")).toHaveAttribute("aria-current", "page");
    expect(await button("Transfers").evaluate(el => getComputedStyle(el).backgroundImage)).toBe("none");
    await expect(button("Transactions")).toHaveCSS("background-image", /linear-gradient/);
    await shot("navigation");
    await button("Import & export").click();
    for (const name of ["Preview CSV", "Import CSV"]) {
      const control = button(name);
      await expect(control).toBeDisabled();
      await expect(control).toHaveCSS("opacity", "0.5");
      const rest = await control.evaluate(el => getComputedStyle(el).cssText + getComputedStyle(el).backgroundColor + getComputedStyle(el).borderTopColor + getComputedStyle(el).filter);
      await control.hover();
      expect(await control.evaluate(el => getComputedStyle(el).cssText + getComputedStyle(el).backgroundColor + getComputedStyle(el).borderTopColor + getComputedStyle(el).filter)).toBe(rest);
    }
    await shot("csv");
    await neutral(button("Export CSV"));
    await neutral(button("Use CSV template"));
    await button("Recurring").click();
    await shot("recurring");
    await neutral(button("Create recurring schedule"));
    await shot("recurring-focus");
  });
}
