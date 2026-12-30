import { useState } from "react";

type SpentChart = "area" | "bars";

export interface AnalyticsPreferences {
  spentChart: SpentChart;
  combineSpentAndIncome: boolean;
}

const storageKey = "gentum:analytics";
export const defaultAnalyticsPreferences: AnalyticsPreferences = {
  spentChart: "area",
  combineSpentAndIncome: false,
};

function readAnalyticsPreferences(): AnalyticsPreferences {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (stored?.spentChart !== "bars" && stored?.spentChart !== "area") {
      return defaultAnalyticsPreferences;
    }
    return {
      spentChart: stored.spentChart,
      combineSpentAndIncome: stored.combineSpentAndIncome === true,
    };
  } catch {
    return defaultAnalyticsPreferences;
  }
}

export function useAnalyticsPreferences() {
  const [preferences, setPreferences] = useState(readAnalyticsPreferences);

  function updatePreferences(next: AnalyticsPreferences) {
    setPreferences(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The preference still applies for this session if storage is unavailable.
    }
  }

  return [preferences, updatePreferences] as const;
}

export function AnalyticsSettings({ preferences, onChange }: {
  preferences: AnalyticsPreferences;
  onChange: (next: AnalyticsPreferences) => void;
}) {
  return (
    <section className="panel analytics-settings">
      <h2>Analytics</h2>
      <label className="analytics-chart-choice">
        Spent chart
        <select value={preferences.spentChart} onChange={(event) =>
          onChange({ ...preferences, spentChart: event.target.value === "bars" ? "bars" : "area" })
        }>
          <option value="area">Area</option>
          <option value="bars">Bars</option>
        </select>
      </label>
      {preferences.spentChart === "bars" && (
        <label className="analytics-combine-choice">
          <input type="checkbox" checked={preferences.combineSpentAndIncome}
            onChange={(event) => onChange({ ...preferences, combineSpentAndIncome: event.target.checked })} />
          Combine Spent and Income
        </label>
      )}
    </section>
  );
}
