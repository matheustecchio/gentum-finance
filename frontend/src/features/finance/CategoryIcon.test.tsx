import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { CategoryIcon, categoryGlyph } from "./CategoryIcon";
import { AnalyticsIcon } from "./AnalyticsIcon";
import { MoneyBreakdown } from "./MoneyBreakdown";

it("maps the complete starter catalog and child paths", () => {
  const names = ['Income', 'Wages', 'Interest/dividends', 'Daily Living', 'Groceries', 'Dining out', 'Well-being', 'Clothes', 'Recreation', 'Gifts', 'Medical Expenses', 'Health dues', 'Medicines', 'Bills & Subscriptions', 'Phone plan', 'Digital subscriptions', 'Education', 'Home', 'Rent', 'Tools & Equipment', 'Furniture & Repairs', 'Services', 'Utilities', 'Transportation', 'Public transportation', 'Gas & Fuel', 'Insurance', 'Repairs', 'Car Wash & Services', 'Parking & Tolls', 'Vacations'];
  for (const name of names) expect(categoryGlyph(name), name).not.toBe('category');
  expect(categoryGlyph('Miscellaneous')).toBe('category');
  expect(categoryGlyph('Daily Living / Groceries')).toBe('groceries');
  expect(categoryGlyph('Income / Interest/dividends')).toBe('interest');
  expect(categoryGlyph('  GROCERIES  ')).toBe('groceries');
  expect(categoryGlyph('cash')).toBe('cash');
});

it("uses a neutral fallback for custom names, including chart keywords", () => {
  for (const name of ['My custom income', 'Home project', 'Bar outings', 'Pipeline', 'Daily Living / Custom', '', 'toString', '__proto__'])
    expect(categoryGlyph(name)).toBe('category');
});

it("keeps icons decorative and category labels, amounts and colors accessible", () => {
  const { container } = render(<MoneyBreakdown title="Expenses" currency="EUR" total="12300" kind="expense"
    rows={[{ categoryId:'custom', name:'My custom income', amount:'12300', count:'1', percentage:'100%', color:'#123456' }]} />);
  expect(screen.getByRole('button', { name:'Open My custom income transactions' })).toBeVisible();
  expect(screen.getByText('My custom income')).toBeVisible();
  expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  expect(container.querySelector('.money-category-icon')).toHaveStyle({ borderColor:'#123456' });
  const fallback = render(<CategoryIcon name="unknown" />).container.querySelector('path')?.getAttribute('d');
  expect(container.querySelector('path')?.getAttribute('d')).toBe(fallback);
});

it.each([['Spent','chart-line'], ['Wealth','chart-line'], ['Line','chart-line'], ['Income','chart-bar'], ['Bar','chart-bar'], ['Cash flow','transfer'], ['Pie','chart-pie']])('retains the %s chart glyph', (name, asset) => {
  const { container } = render(<AnalyticsIcon name={name} />);
  expect(container.querySelector('.asset-icon')?.getAttribute('style')).toContain(asset);
});
