import type { Period } from "./PeriodControls";

type CalendarPeriod = Extract<Period, "month" | "year">;
const firstYear = 1900;
const lastYear = 9998;
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function previousCalendarMonth(today: string) {
  const previous = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  if (previous.getUTCFullYear() < firstYear) return `${firstYear}-01-01`;
  if (previous.getUTCFullYear() > lastYear) return `${lastYear}-12-01`;
  return previous.toISOString().slice(0, 10);
}

export function AnalyticsCalendar({ period, anchor, today, onSelect }: {
  period: Period;
  anchor: string;
  today: string;
  onSelect: (period: CalendarPeriod, anchor: string) => void;
}) {
  const year = Math.min(Number(anchor.slice(0, 4)), lastYear);
  const currentYear = Math.min(Number(today.slice(0, 4)), lastYear);
  const selectedMonth = period === "month" ? anchor.slice(5, 7) : "";

  const selectYear = (destination: number) => {
    const sameMonth = `${destination}-${selectedMonth}-01`;
    if (selectedMonth && sameMonth <= today) onSelect("month", sameMonth);
    else onSelect("year", `${destination}-01-01`);
  };

  return (
    <div className="analytics-calendar" role="group" aria-label="Cash flow calendar">
      <div className="analytics-calendar-year">
        <button type="button" aria-label="Previous year" disabled={year <= firstYear} onClick={() => selectYear(year - 1)}>←</button>
        <button type="button" aria-pressed={period === "year"} onClick={() => onSelect("year", `${year}-01-01`)}>{year}</button>
        <button type="button" aria-label="Next year" disabled={year >= currentYear} onClick={() => selectYear(year + 1)}>→</button>
      </div>
      <div className="analytics-calendar-months">
        {months.map((label, index) => {
          const month = String(index + 1).padStart(2, "0");
          const start = `${year}-${month}-01`;
          return (
            <button type="button" key={label} disabled={start > today} aria-pressed={month === selectedMonth}
              onClick={() => onSelect("month", start)}>
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
