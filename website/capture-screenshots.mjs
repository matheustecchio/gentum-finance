// Run after npm ci in frontend and npm run dev -- --mode test --port 5187.
// Only loopback test transport is used; all financial data below is fictional.
import { chromium } from '../frontend/node_modules/@playwright/test/index.mjs';
import { fileURLToPath } from 'node:url';
const browser = await chromium.launch({ headless: true, ...(process.env.GENTUM_CHROME_PATH ? { executablePath: process.env.GENTUM_CHROME_PATH } : {}) });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, colorScheme: 'dark', reducedMotion: 'reduce', locale: 'en-IE' });
const page = await context.newPage();
await page.clock.install({ time: new Date('2026-12-26T12:00:00Z') });
await page.addInitScript(() => localStorage.setItem('gentum:appearance', JSON.stringify({ mode: 'Dark', Dark: 'Carbon', Light: 'White', font: 'Segoe UI', style: 'Classic', accent: 'Theme' })));
const accounts = [{ id: 'checking', name: 'Checking', currency: 'EUR', type: 'CURRENT', balance: '395770', initialBalance: '230000', archived: false }, { id: 'savings', name: 'Savings', currency: 'EUR', type: 'SAVINGS', balance: '825000', initialBalance: '800000', archived: false }];
const categoryData = [['groceries', 'Groceries', 28000, 40000], ['transport', 'Transport', 6000, 15000], ['home', 'Home', 85000, 100000], ['dining', 'Dining', 10230, 20000]];
const categories = [...categoryData.map(([id, name]) => ({ id, name, kind: 'EXPENSE', path: name, parentId: null, color: '' })), { id: 'salary', name: 'Salary', path: 'Salary', kind: 'INCOME', parentId: null, color: '' }];
const budgets = categoryData.map(([id, name, spent, amount]) => ({ id, seriesId: id, name, amount: String(amount), spent: String(spent), remaining: String(amount-spent), currency: 'EUR', categoryIds: [id], accountIds: ['checking'], entryIds: [], frequency: 'monthly', month: '2026-12', planStartDate: '2026-12-01', effectiveDate: '2026-12-01', startDate: '2026-12-01', endDate: '2026-12-31', nextDate: '2027-01-01', active: true, latestVersion: true, alert: true }));
const entries = [
  ['transfer-out', 'checking', null, 'TRANSFER_OUT', '25000', 'Monthly savings', '2026-12-24', 'transfer-1'],
  ['transfer-in', 'savings', null, 'TRANSFER_IN', '25000', 'Monthly savings', '2026-12-24', 'transfer-1'],
  ['market', 'checking', 'groceries', 'EXPENSE', '6800', 'Fresh Market', '2026-12-23'],
  ['dinner', 'checking', 'dining', 'EXPENSE', '5230', 'Dinner with friends', '2026-12-21'],
  ['transport', 'checking', 'transport', 'EXPENSE', '6000', 'Monthly travel pass', '2026-12-18'],
  ['grocer', 'checking', 'groceries', 'EXPENSE', '21200', 'Weekly groceries', '2026-12-15'],
  ['lunch', 'checking', 'dining', 'EXPENSE', '5000', 'Weekend lunch', '2026-12-12'],
  ['rent', 'checking', 'home', 'EXPENSE', '85000', 'December rent', '2026-12-03'],
  ['pay', 'checking', 'salary', 'INCOME', '320000', 'December salary', '2026-12-01'],
].map(([id, accountId, categoryId, kind, amount, description, date, transferId]) => ({ id, accountId, categoryId, kind, amount, description, date, transferId: transferId ?? null, recurringId: null, currency: 'EUR' }));
const buckets = Array.from({ length: 31 }, (_, i) => { const date = `2026-12-${String(i+1).padStart(2, '0')}`; return { start: date, end: date }; });
let cumulative = 0;
const flows = buckets.map(b => { const rows = entries.filter(e => e.date === b.start); const expense = rows.filter(e => e.kind === 'EXPENSE').reduce((n,e) => n+Number(e.amount),0); return { month:b.start, currency:'EUR', income:String(rows.filter(e => e.kind === 'INCOME').reduce((n,e)=>n+Number(e.amount),0)), expense:String(expense), net:String(rows.filter(e=>e.kind==='INCOME').reduce((n,e)=>n+Number(e.amount),0)-expense), cumulativeExpense:String(cumulative+=expense) }; });
await page.route('**/auth/status', r => r.fulfill({ json: { unlocked:true, setupRequired:false, pinEnabled:false, databaseName:'Personal' } }));
await page.route('**/graphql', r => r.fulfill({ json: { data: {
  financeSummary:{ accounts, categories, budgets, recurring:[], occurrences:[], totals:[], breakdown:[] },
  overview:{ currency:'EUR', today:'2026-12-26', wealth:buckets.filter(b=>b.start<='2026-12-26').map(b=>({date:b.start,amount:String(1030000+flows.filter(f=>f.month<=b.start).reduce((sum,f)=>sum+Number(f.net),0))})), flows:[], converted:false, rateDate:'', rateError:'' },
  entryHistory:{ entries, hasEntries:true, totalCount:entries.length, nextCursor:null },
  cashFlowPage:{ start:'2026-12-01', end:'2026-12-31', today:'2026-12-26', grouping:'day', previous:'', next:'', selectedStart:'2026-12-01', selectedEnd:'2026-12-31', buckets, trendBuckets:buckets, flows, trendFlows:flows, comparisonBuckets:[], comparisonFlows:[], totals:[{ currency:'EUR', income:'320000', expense:'129230', net:'190770' }], incoming:[{categoryId:'salary',name:'Salary',currency:'EUR',amount:'320000',count:'1',percentage:'100%'}], outgoing:categoryData.map(([categoryId,name,amount])=>({categoryId,name,amount:String(amount),currency:'EUR',count:'2',percentage:Math.round(amount*100/129230)+'%'})), entries:[] },
} } }));
const errors=[];
page.on('pageerror', e=>errors.push(e.message));
await page.goto(process.env.GENTUM_E2E_URL ?? 'http://127.0.0.1:5187');
await page.locator('.spent-summary').waitFor();
await page.evaluate(()=>document.fonts.ready);
if (await page.locator('html').getAttribute('data-theme') !== 'Carbon' || await page.locator('html').getAttribute('data-accent') !== 'Theme') throw Error('Wrong appearance');
for (const [view, label] of [['analytics','Analytics'], ['transactions','Transactions'], ['budgets','Budgets']]) {
  await page.getByRole('navigation', { name:'Main navigation' }).getByRole('button', { name:label, exact:true }).click();
  if (view==='transactions') await page.getByRole('cell', {name:'TRANSFER OUT',exact:true}).waitFor();
  if (view==='budgets') await page.getByRole('progressbar').first().waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.mouse.move(0,0);
  await page.screenshot({path:fileURLToPath(new URL(`assets/${view}.png`,import.meta.url))});
}
if(errors.length) throw Error(errors.join('\n'));
await browser.close();
console.log('Captured current React app: 2160 × 1350, Carbon / Theme, fictional December 2026 ledger.');
