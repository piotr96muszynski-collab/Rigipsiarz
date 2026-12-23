import { useState } from 'react';
import { THEME_OPTIONS, setThemePref, themePref, type ThemePref } from './theme';

/** Wybór wyglądu aplikacji: jasny, ciemny albo jak w telefonie */
export function ThemeField({ onChange, bare }: { onChange?: (v: ThemePref) => void; bare?: boolean } = {}) {
  const [value, setValue] = useState<ThemePref>(themePref);
  const pick = (v: ThemePref) => {
    setValue(v);
    setThemePref(v);
    onChange?.(v);
  };
  return (
    <div className="field">
      {!bare && <span className="label">Wygląd aplikacji</span>}
      <div className="seg" role="radiogroup" aria-label="Wygląd aplikacji">
        {THEME_OPTIONS.map((o) => (
          <button type="button" key={o.value} role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => pick(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
      <small className="hint">Jasny najlepiej widać w słońcu.</small>
    </div>
  );
}
