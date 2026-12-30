import { useId, useRef, useState, type KeyboardEvent } from "react";
import { rangeLabel, type Bucket } from "./CashFlowChart";
import { ChartTooltip } from "./FlowTooltip";

export type GroupedSummarySlot = {
  bucket: Bucket;
  amounts: ({ value: bigint; formatted: string } | undefined)[];
};

const plotWidth = 500;
const baseline = 85;
const plotHeight = 75n;
// Quantize only SVG coordinates, with enough precision for one cent on an int64 scale.
const coordinatePrecision = 10n ** 24n;
const series = [
  { name: "Spent", color: "var(--expense)" },
  { name: "Income", color: "var(--income-chart)" },
] as const;

export function GroupedSummaryBars({
  slots, currency, today,
}: {
  slots: GroupedSummarySlot[];
  currency: string;
  today: string;
}) {
  const [tabStop, setTabStop] = useState<string>();
  const [inspection, setInspection] = useState<{ start: string; anchor: SVGRectElement }>();
  const targetRefs = useRef(new Map<string, SVGRectElement>());
  const focused = useRef<SVGRectElement>(null);
  const tooltipId = useId();
  const helpId = useId();
  const buckets = slots.flatMap(({ bucket, amounts }, index) => {
    if (bucket.start > today) return [];
    return [{
      start: bucket.start,
      index,
      label: rangeLabel(bucket.start, bucket.end),
      amounts,
      values: series.map((_, slot) => amounts[slot]?.formatted ?? "No data"),
    }];
  });
  const observed = buckets.filter(({ amounts }) => amounts.some(Boolean));
  const active = observed.find(({ start }) => start === inspection?.start);
  const tabbable = observed.find(({ start }) => start === tabStop) ?? observed[0];
  const maximum = observed.flatMap(({ amounts }) => amounts)
    .reduce((max, amount) => amount && amount.value > max ? amount.value : max, 0n);
  const slotWidth = plotWidth / slots.length;
  const barWidth = Math.min(9, slotWidth * 0.32);
  const barGap = barWidth / 4;

  function inspect(start: string, anchor: SVGRectElement) {
    setInspection({ start, anchor });
  }

  function clear(anchor: SVGRectElement) {
    setInspection((current) => current?.anchor === anchor ? undefined : current);
  }

  function onKeyDown(event: KeyboardEvent<SVGRectElement>, index: number, start: string) {
    const last = observed.length - 1;
    switch (event.key) {
      case "Escape":
        event.preventDefault();
        clear(event.currentTarget);
        return;
      case "Enter":
      case " ":
        event.preventDefault();
        inspect(start, event.currentTarget);
        return;
      case "ArrowLeft":
      case "ArrowDown":
        index = Math.max(0, index - 1);
        break;
      case "ArrowRight":
      case "ArrowUp":
        index = Math.min(last, index + 1);
        break;
      case "Home":
        index = 0;
        break;
      case "End":
        index = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    const next = observed[index].start;
    if (next === start) inspect(start, event.currentTarget);
    else targetRefs.current.get(next)?.focus();
  }

  return (
    <>
      <svg viewBox={`0 0 ${plotWidth} 100`} preserveAspectRatio="none" role="group">
        <g transform={`translate(0 ${baseline})`} aria-hidden="true">
          <line x1="0" x2={plotWidth} y1="0" y2="0" className="summary-baseline" />
          {observed.flatMap(({ start, index, amounts }) =>
            amounts.map((amount, seriesIndex) => {
              if (!amount) return null;
              const { name, color } = series[seriesIndex];
              const key = `${start}:${name}`;
              const x = (index + 0.5) * slotWidth
                + (seriesIndex - 0.5) * (barWidth + barGap) - barWidth / 2;
              if (amount.value === 0n) {
                return <line key={key} className="summary-grouped-zero"
                  x1={x} x2={x + barWidth} y1="0" y2="0" />;
              }
              const height = maximum > 0n
                ? Number(amount.value * plotHeight * coordinatePrecision / maximum) / Number(coordinatePrecision)
                : 0;
              return <rect key={key} className="summary-grouped-bar"
                x={x} y={-height} width={barWidth} height={height} rx="2" fill={color} />;
            }),
          )}
        </g>
        {observed.map(({ start, index, label, values }, observedIndex) => (
          <rect key={start}
            className="summary-grouped-target"
            x={index * slotWidth} y="10" width={slotWidth} height={baseline - 9}
            fill="transparent"
            role="button"
            tabIndex={start === tabbable?.start ? 0 : -1}
            aria-label={`${label}. Spent: ${values[0]}. Income: ${values[1]}`}
            aria-describedby={helpId}
            ref={(element) => {
              if (element) targetRefs.current.set(start, element);
              else targetRefs.current.delete(start);
            }}
            onFocus={(event) => {
              focused.current = event.currentTarget;
              setTabStop(start);
              inspect(start, event.currentTarget);
            }}
            onBlur={(event) => {
              focused.current = null;
              clear(event.currentTarget);
            }}
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse" && !focused.current) inspect(start, event.currentTarget);
            }}
            onPointerLeave={(event) => {
              if (focused.current !== event.currentTarget) clear(event.currentTarget);
            }}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              inspect(start, event.currentTarget);
            }}
            onKeyDown={(event) => onKeyDown(event, observedIndex, start)} />
        ))}
      </svg>
      {observed.length > 0 && (
        <p id={helpId} className="chart-amounts">Use arrow keys to inspect dates. Press Escape to close the tooltip.</p>
      )}
      {inspection && active && (
        <ChartTooltip anchor={inspection.anchor} id={tooltipId} layoutKey={`${maximum}:${slots.length}`}
          className="summary-grouped-tooltip">
          <span>{active.label}</span>
          <span>Spent: {active.values[0]}</span>
          <span>Income: {active.values[1]}</span>
        </ChartTooltip>
      )}
      <table className="chart-amounts" aria-label={`Spent and Income amounts in ${currency}`}>
        <thead><tr><th>Date</th><th>Spent</th><th>Income</th></tr></thead>
        <tbody>
          {buckets.map(({ start, label, values }) => (
            <tr key={start}><th scope="row">{label}</th><td>{values[0]}</td><td>{values[1]}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
