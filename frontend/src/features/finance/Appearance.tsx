import { useState, useSyncExternalStore } from "react";

const modes = ["System", "Light", "Dark"] as const;
const palettes = {
  Dark: ["Carbon", "Carbon Darker", "Midnight", "Dracula", "Mocha", "Nord"],
  Light: ["White", "Linen", "Latte", "Rose Pine Dawn", "Solarized Light", "Frost"],
} as const;
const systemDark = window.matchMedia?.("(prefers-color-scheme: dark)");
function subscribe(listener: () => void) {
  systemDark?.addEventListener("change", listener);
  return () => systemDark?.removeEventListener("change", listener);
}
function systemMode() {
  return systemDark?.matches ? "Dark" : "Light";
}
const fonts = ["Segoe UI", "Geist", "JetBrains Mono", "System Sans", "Georgia", "Consolas"] as const;
const styles = ["Classic", "Rounded", "Bended", "Sharped"] as const;
const accents = ["Theme", "Gentum", "Graphite", "Blue", "Teal", "Green", "Gold", "Orange", "Rose", "Violet"] as const;
type Preferences = {
  accent: typeof accents[number];
  mode: typeof modes[number];
  Dark: typeof palettes.Dark[number];
  Light: typeof palettes.Light[number];
  font: typeof fonts[number];
  style: typeof styles[number];
};
const defaults: Preferences = { mode: "Dark", Dark: "Carbon", Light: "White", font: "Segoe UI", style: "Classic", accent: "Theme" };
const key = "gentum:appearance";

export function readAppearance(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    const previous = saved.theme === "Black" ? "Carbon Darker" : saved.theme;
    const light = palettes.Light.find(name => name === previous);
    const legacyStyle = new Map([["Lagoon", "Rounded"], ["Iris", "Bended"], ["Amber", "Sharped"]]);
    return {
      mode: modes.find(mode => mode === saved.mode) ??
        (previous === "System" ? "System" : light ? "Light" : "Dark"),
      Dark: palettes.Dark.find(name => name === (saved.Dark ?? previous)) ?? defaults.Dark,
      Light: palettes.Light.find(name => name === saved.Light) ?? light ?? defaults.Light,
      accent: accents.find(value => value === saved.accent) ?? defaults.accent,
      font: fonts.find(value => value === saved.font) ?? defaults.font,
      style: styles.find(value => value === (legacyStyle.get(saved.style) ?? saved.style)) ?? defaults.style,
    };
  } catch {
    return defaults;
  }
}

let current = defaults;

export function applyAppearance(values: Preferences) {
  current = values;
  const { mode, font, style, accent } = values;
  const scheme = mode === "System" ? systemMode() : mode;
  Object.assign(document.documentElement.dataset, {
    theme: values[scheme], scheme, mode, font, style, accent,
  });
}

// Keep following the OS even when Settings is closed or storage is unavailable.
subscribe(() => {
  if (current.mode === "System") applyAppearance(current);
});

export function Appearance() {
  const [values, setValues] = useState(readAppearance);
  const osMode = useSyncExternalStore(subscribe, systemMode);
  const scheme = values.mode === "System" ? osMode : values.mode;
  const [temporary, setTemporary] = useState(false);

  function update(change: Partial<Preferences>) {
    const next = { ...values, ...change };
    setValues(next);
    applyAppearance(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  return (
    <section className="appearance">
      <div className="section-heading">
        <h2>Appearance</h2>
        <button className="text-button" onClick={() => update(defaults)}>Reset defaults</button>
      </div>
      <section aria-labelledby="theme-title">
        <div className="theme-heading">
          <h3 id="theme-title">Theme</h3>
          <div className="mode-switch" role="group" aria-label="Color mode">
            {modes.map(mode => (
              <button key={mode} aria-pressed={values.mode === mode}
                onClick={() => update({ mode })}>{mode}</button>
            ))}
          </div>
        </div>
        <div className="theme-options">
          {palettes[scheme].map(theme => (
            <button key={theme} aria-pressed={values[scheme] === theme} onClick={() => update({ [scheme]: theme })}>
              <span aria-hidden="true" className="theme-preview" data-preview={theme} />
              {theme}
            </button>
          ))}
        </div>
      </section>
      <label className="font-choice">Font
        <select value={values.font} onChange={event => update({ font: event.target.value as Preferences["font"] })}>
          {fonts.map(font => <option key={font} value={font}>{font}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>Style</legend>
        <div className="style-options">
          {styles.map(style => (
            <button key={style} data-shape={style} aria-pressed={values.style === style}
              onClick={() => update({ style })}>{style}</button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Accent color</legend>
        <div className="accent-options">
          {accents.map(accent => (
            <button key={accent} data-accent={accent} title={accent === "Theme" ? "Use the theme color" : accent}
              aria-label={accent} aria-pressed={values.accent === accent}
              onClick={() => update({ accent })}>
              <span aria-hidden="true" />
              {accent === "Theme" && "Theme"}
            </button>
          ))}
        </div>
      </fieldset>
      <small role="status">{temporary ? "Could not save your preferences on this device." : "Changes are saved automatically on this device."}</small>
    </section>
  );
}
