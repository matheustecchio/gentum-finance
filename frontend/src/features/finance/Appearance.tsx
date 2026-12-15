import { useState } from "react";

const themes = ["Black", "White", "System"] as const;
const fonts = ["JetBrains Mono", "System Sans", "Georgia", "Consolas"] as const;
const styles = ["Classic", "Lagoon", "Iris", "Amber"] as const;
const accents = ["Auto", "Graphite", "Blue", "Teal", "Green", "Gold", "Orange", "Rose", "Violet"] as const;
type Preferences = {
  accent: typeof accents[number];
  theme: typeof themes[number];
  font: typeof fonts[number];
  style: typeof styles[number];
};
const defaults: Preferences = { theme: "Black", font: "JetBrains Mono", style: "Classic", accent: "Auto" };
const key = "gentum:appearance";

export function readAppearance(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return {
      accent: accents.find(value => value === saved.accent) ?? defaults.accent,
      theme: themes.find(value => value === saved.theme) ?? defaults.theme,
      font: fonts.find(value => value === saved.font) ?? defaults.font,
      style: styles.find(value => value === saved.style) ?? defaults.style,
    };
  } catch {
    return defaults;
  }
}

export function applyAppearance({ theme, font, style, accent }: Preferences) {
  Object.assign(document.documentElement.dataset, { theme, font, style, accent });
}

export function Appearance() {
  const [values, setValues] = useState(readAppearance);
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
      <fieldset>
        <legend>Theme</legend>
        <div className="theme-options">
          {themes.map(theme => (
            <button key={theme} aria-pressed={values.theme === theme} onClick={() => update({ theme })}>
              <span aria-hidden="true" className="theme-preview" data-preview={theme} />
              {theme}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="font-choice">Font
        <select value={values.font} onChange={event => update({ font: event.target.value as Preferences["font"] })}>
          {fonts.map(font => <option key={font} value={font}>{font}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>Style</legend>
        <div className="style-options">
          {styles.map(style => (
            <button key={style} data-swatch={style} aria-pressed={values.style === style}
              onClick={() => update({ style })}>{style}</button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Accent color</legend>
        <div className="accent-options">
          {accents.map(accent => (
            <button key={accent} data-accent={accent} title={accent === "Auto" ? "Use the style color" : accent}
              aria-label={accent} aria-pressed={values.accent === accent}
              onClick={() => update({ accent })}>
              {accent === "Auto" ? "Auto" : <span aria-hidden="true" />}
            </button>
          ))}
        </div>
      </fieldset>
      <small role="status">{temporary ? "Could not save your preferences on this device." : "Changes are saved automatically on this device."}</small>
    </section>
  );
}
