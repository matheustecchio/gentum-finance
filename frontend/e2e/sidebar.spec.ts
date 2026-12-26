import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 480 },
  { width: 851, height: 400 },
  { width: 850, height: 700 },
  { width: 390, height: 844 },
]) {
  for (const pinEnabled of [false, true]) {
    test(`sidebar placement and keyboard at ${viewport.width}x${viewport.height}, PIN ${pinEnabled}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.route("**/auth/status", (route) => route.fulfill({
        json: { setupRequired: false, unlocked: true, pinEnabled },
      }));
      await page.route("**/graphql", (route) => route.fulfill({
        json: { data: { financeSummary: {
          accounts: [], categories: [], entries: [], budgets: [], recurring: [], occurrences: [], breakdown: [], totals: [],
        } } },
      }));
      await page.goto("/");
      const sidebar = page.locator(".sidebar");
      const nav = page.getByRole("navigation", { name: "Main navigation" });
      const add = page.getByRole("button", { name: "Add transaction", exact: true });
      const wallet = sidebar.getByRole("img", { name: "Gentum", exact: true });
      await expect(wallet).toBeVisible();
      await expect(sidebar.locator(".wordmark")).toHaveText("Gentum");
      await expect(add).toHaveCount(1);
      await expect(nav.getByRole("button")).toHaveText([
        "Analytics", "Transactions", "Transfers",
        "Budgets", "Recurring", "Import & export", "Add transaction", "Settings", ...(pinEnabled ? ["Lock now"] : []),
      ]);
      await expect(add.locator(".asset-icon")).toBeVisible();
      await expect(add.locator(".asset-icon")).not.toHaveCSS("mask-image", "none");
      await expect(add).toHaveCSS("background-color", "rgb(121, 172, 255)");
      await expect(add).toHaveCSS("background-image", /linear-gradient.*121, 172, 255.*128, 237, 153/);
      await expect(nav.locator(".active")).toHaveCSS("background-image", /linear-gradient/);
      await sidebar.getByRole("button", { name: "Collapse navigation" }).focus();
      for (const button of await nav.getByRole("button").all()) {
        await page.keyboard.press("Tab");
        await expect(button).toBeFocused();
        await expect(button).toBeInViewport({ ratio: 1 });
      }
      await add.focus();
      await expect(add).toHaveCSS("outline-style", "solid");
      await expect(add).toHaveCSS("outline-width", "2px");
      await page.keyboard.press("Enter");
      const transaction = page.getByRole("dialog", { name: "Add transaction" });
      await expect(transaction).toBeVisible();
      await expect(transaction.getByRole("heading", { name: "Record a transaction" })).toBeVisible();
      await expect(transaction.getByLabel("Kind", { exact: true })).toBeFocused();
      await transaction.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(add).toBeFocused();
      await add.click();
      await page.keyboard.press("Escape");
      await expect(transaction).toHaveCount(0);
      await expect(add).toBeFocused();
      await expect(nav.getByRole("button", { name: "Analytics" })).toHaveAttribute("aria-current", "page");
      const inactiveBackground = await nav.getByRole("button", { name: "Transactions", exact: true })
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      await expect.poll(() => add.evaluate((el) => getComputedStyle(el).backgroundColor))
        .not.toEqual(inactiveBackground);
      const addBox = (await add.boundingBox())!;
      await expect(sidebar.locator(".app-version, .active-database")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Lock now" })).toHaveCount(pinEnabled ? 1 : 0);
      const profileBox = (await sidebar.locator(".profile").boundingBox())!;
      const settingsBox = (await nav.getByRole("button", { name: "Settings", exact: true }).boundingBox())!;

      if (viewport.width === 1440) {
        expect(profileBox.y + profileBox.height).toBeCloseTo(viewport.height - 32, 0);
        expect(profileBox.y - addBox.y - addBox.height).toBeCloseTo(24, 0);
      }
      if (viewport.width > 850) {
        expect(settingsBox.y - addBox.y - addBox.height).toBeGreaterThanOrEqual(24);
        await sidebar.locator(".profile").scrollIntoViewIfNeeded();
        const bottom = (await sidebar.locator(".profile").boundingBox())!;
        expect(bottom.y + bottom.height).toBeLessThanOrEqual(viewport.height);
      } else {
        await expect(nav).toHaveCSS("flex-direction", "row");
        await expect(nav).toHaveCSS("flex-wrap", "wrap");
        expect(profileBox.y + profileBox.height).toBeLessThan(viewport.height);
        expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      }
      const settings = nav.getByRole("button", { name: "Settings", exact: true });
      await settings.click();
      const popup = page.getByRole("dialog", { name: "Settings" });
      if (!pinEnabled) {
        for (const theme of ["Midnight", "Carbon"]) {
          await popup.getByRole("button", { name: theme, exact: true }).click();
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        }
        await popup.getByRole("button", { name: "Light", exact: true }).click();
        await popup.getByRole("button", { name: "White" }).click();
        await expect(add).toHaveCSS("background-color", "rgb(36, 92, 209)");
        await expect(add).toHaveCSS("background-image", /linear-gradient.*36, 92, 209.*6, 115, 68/);
        await popup.getByLabel("Font").selectOption("System Sans");
        await popup.getByRole("button", { name: "Blue" }).click();
        await expect(add).toHaveCSS("background-image", /linear-gradient.*24, 87, 182.*0, 106, 133/);
        await popup.getByRole("button", { name: "Rounded" }).click();
        await expect(popup.getByRole("button", { name: "Blue" })).toHaveAttribute("aria-pressed", "true");
        await expect(page.locator("html")).toHaveCSS("background-color", "rgb(255, 255, 255)");
        await page.reload();
        await settings.click();
        await expect(popup.getByLabel("Font")).toHaveValue("System Sans");
        await expect(popup.getByRole("button", { name: "Blue" })).toHaveAttribute("aria-pressed", "true");
        await expect(popup.getByRole("button", { name: "Rounded" })).toHaveAttribute("aria-pressed", "true");
        await popup.getByRole("button", { name: "System", exact: true }).click();
        await page.emulateMedia({ colorScheme: "dark" });
        await expect(page.locator("html")).toHaveCSS("background-color", "rgb(10, 10, 10)");
        await page.emulateMedia({ colorScheme: "light" });
        await expect(page.locator("html")).toHaveCSS("background-color", "rgb(255, 255, 255)");
        await popup.getByRole("button", { name: "Reset defaults" }).click();
        await expect(popup.getByLabel("Font")).toHaveValue("Segoe UI");
        await expect(popup.getByRole("button", { name: "Theme" })).toHaveAttribute("aria-pressed", "true");
      }
      await popup.getByRole("button", { name: "About" }).click();
      await expect(popup.getByRole("heading", { name: "Gentum", exact: true })).toBeVisible();
      await expect(popup.locator(".active-database")).toHaveText("My database");
      await expect(popup.locator(".app-version")).toHaveText(`v${version}`);
      await page.keyboard.press("Escape");
      await expect(popup).toHaveCount(0);
      await expect(settings).toBeFocused();
      if (viewport.width > 850) {
        await sidebar.getByRole("button", { name: "Collapse navigation" }).click();
        await expect(wallet).toBeVisible();
        await expect(sidebar.locator(".wordmark")).toBeHidden();
      }
      await expect(add).toHaveAttribute("aria-haspopup", "dialog");
    });
  }
}

test("migrates appearance, keeps both schemes and separates shape from accent", async ({ page }) => {
  await page.route("**/auth/status", r => r.fulfill({ json: { unlocked: true, setupRequired: false, pinEnabled: false } }));
  await page.route("**/graphql", r => r.fulfill({ json: { data: { financeSummary: {
    accounts: [], categories: [], budgets: [], recurring: [], occurrences: [], breakdown: [], totals: [],
  } } } }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("gentum:appearance"))
      localStorage.setItem("gentum:appearance", JSON.stringify({theme:"Black", style:"Iris", accent:"Auto"}));
  });
  await page.goto("/");
  const button = (name:string) => page.getByRole("button", {name, exact:true});
  const html = page.locator("html");
  await button("Settings").click();
  const accents = page.getByRole("group", { name: "Accent color" }).getByRole("button");
  const add = button("Add transaction");
  const brand = /linear-gradient.*121, 172, 255.*128, 237, 153/;
  await expect(accents.first()).toHaveAccessibleName("Theme");
  await expect(button("Theme")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Carbon Darker")).toHaveAttribute("aria-pressed","true");
  await expect(add).toHaveCSS("background-image", brand);
  await button("Carbon").click();
  await expect(add).toHaveCSS("background-image", brand);
  await button("Midnight").click();
  await expect(add).toHaveCSS("background-image", /linear-gradient.*193, 206, 255.*145, 188, 255/);
  await expect(button("Bended")).toHaveAttribute("aria-pressed","true");
  const accent = () => html.evaluate(el => getComputedStyle(el).getPropertyValue("--accent"));
  for (const [mode, names] of [
    ["Dark", ["Carbon","Carbon Darker","Midnight","Dracula","Nord","Mocha"]],
    ["Light", ["White","Linen","Rose Pine Dawn","Solarized Light","Frost","Latte"]],
  ] as const) {
    await button(mode).click();
    await expect(page.locator(".theme-options button")).toHaveCount(6);
    for (const name of names) {
      await button(name).click();
      await expect(html).toHaveAttribute("data-theme",name);
      await expect(html).toHaveCSS("color-scheme",mode.toLowerCase());
    }
    for (const option of await accents.all()) {
      await option.click();
      const swatch = option.locator("span");
      await expect(swatch).toHaveCSS("background-image", /^linear-gradient/);
      const gradient = await swatch.evaluate(el => getComputedStyle(el).backgroundImage);
      await expect(add).toHaveCSS("background-image", gradient);
      await expect(page.locator(".sidebar .navigation-links .active")).toHaveCSS("background-image", /^linear-gradient/);
    }
    await button("Theme").click();
    const before = await accent();
    for (const shape of ["Classic","Rounded","Bended","Sharped"]) {
      await button(shape).click();
      expect(await accent()).toBe(before);
    }
    if (process.env.GENTUM_PREVIEWS)
      await page.locator(".appearance > section").screenshot({path: process.env.GENTUM_PREVIEWS + "/themes-" + mode + ".png"});
  }
  await button("System").click();
  await page.keyboard.press("Escape");
  await page.reload();
  await page.emulateMedia({colorScheme:"dark"});
  await expect(html).toHaveAttribute("data-theme","Mocha");
  await page.emulateMedia({colorScheme:"light"});
  await expect(html).toHaveAttribute("data-theme","Latte");
});
