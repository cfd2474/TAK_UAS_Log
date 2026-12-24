import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FilterOption } from '@/lib/pilots';

interface MultiSelectFilterProps {
  label: string;
  options: FilterOption[];
  /** Values that still match flights under the other active filters. */
  available: ReadonlySet<string>;
  selected: string[];
  onChange: (selected: string[]) => void;
  text: { all: string; search: string; empty: string; clear: string };
}

/** A labelled sidebar filter that allows several choices. */
export function MultiSelectFilter({ label, options, available, selected, onChange, text }: MultiSelectFilterProps) {
  const [anchor, setAnchor] = useState<{ top: number; left: number; width: number } | null>(null);
  const [search, setSearch] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // A selected option can lose its last flight. Keep its name for the button.
  const labels = useRef(new Map<string, string>());
  options.forEach((option) => labels.current.set(option.value, option.label));

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    const rank = (option: FilterOption) =>
      selected.includes(option.value) ? 0 : available.has(option.value) ? 1 : 2;
    return options
      .filter((option) => option.label.toLowerCase().includes(query))
      .sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
  }, [options, available, selected, search]);

  const open = () => {
    const rect = buttonRef.current!.getBoundingClientRect();
    setAnchor({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    setHighlighted(0);
  };
  const close = () => {
    setAnchor(null);
    setSearch('');
  };
  const isDisabled = (value: string) => !selected.includes(value) && !available.has(value);
  const toggle = (value: string) => {
    if (isDisabled(value)) return;
    onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  };
  const handleKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && shown.length > 0) {
      setHighlighted((index) => (index + step + shown.length) % shown.length);
    } else if (event.key === 'Enter' && shown[highlighted]) {
      toggle(shown[highlighted].value);
    } else if (event.key === 'Escape') {
      close();
    } else {
      return;
    }
    event.preventDefault();
  };

  return (
    <div className="flex items-center gap-2">
      <label className="text-xs text-gray-400 whitespace-nowrap w-[52px] flex-shrink-0 truncate" title={label}>{label}</label>
      <div className="relative flex-1 min-w-0">
        <button
          ref={buttonRef}
          type="button"
          aria-label={label}
          aria-expanded={anchor !== null}
          onClick={() => (anchor ? close() : open())}
          className="input w-full text-xs h-8 px-3 py-1.5 flex items-center justify-between gap-2"
        >
          <span className={`truncate ${selected.length > 0 ? 'text-gray-100' : 'text-gray-400'}`}>
            {selected.length > 0
              ? selected.map((value) => labels.current.get(value) ?? '?').join(', ')
              : text.all}
          </span>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0"><polyline points="6 9 12 15 18 9" /></svg>
        </button>
        {/* In <body>, because the sidebar offsets and clips fixed elements. */}
        {anchor && createPortal(
          <>
            <div className="fixed inset-0 z-[9998]" onClick={close} />
            <div
              className="fixed z-[9999] max-h-56 rounded-lg border border-gray-700 bg-drone-surface shadow-xl flex flex-col overflow-hidden"
              style={anchor}
            >
              {options.length > 4 && (
                <div className="px-2 pt-2 pb-1 border-b border-gray-700 flex-shrink-0">
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setHighlighted(0); }}
                    onKeyDown={handleKeyDown}
                    placeholder={text.search}
                    autoFocus
                    className="w-full bg-drone-dark text-xs text-gray-200 rounded px-2 py-1 border border-gray-600 focus:border-drone-primary focus:outline-none placeholder-gray-500"
                  />
                </div>
              )}
              <div className="overflow-auto flex-1">
                {shown.length === 0 && <p className="text-xs text-gray-500 px-3 py-2">{text.empty}</p>}
                {shown.map((option, index) => {
                  const isSelected = selected.includes(option.value);
                  const disabled = isDisabled(option.value);
                  const state = disabled
                    ? 'opacity-35 cursor-default'
                    : isSelected
                      ? 'bg-sky-500/20 text-gray-800 dark:text-sky-200'
                      : `text-gray-700 dark:text-gray-300 hover:bg-gray-200/50 dark:hover:bg-gray-700/50 ${index === highlighted ? 'bg-gray-200/50 dark:bg-gray-700/50' : ''}`;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={isSelected}
                      disabled={disabled}
                      title={option.label}
                      onClick={() => toggle(option.value)}
                      onMouseEnter={() => setHighlighted(index)}
                      className={`w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 transition-colors ${state}`}
                    >
                      <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center flex-shrink-0 ${isSelected ? 'border-sky-500 bg-sky-500' : 'border-gray-400 dark:border-gray-600'}`}>
                        {isSelected && (
                          <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                        )}
                      </span>
                      <span className="truncate">{option.label}</span>
                    </button>
                  );
                })}
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { onChange([]); close(); }}
                    className="w-full text-left px-3 py-1.5 text-xs text-gray-400 hover:text-white border-t border-gray-700"
                  >
                    {text.clear}
                  </button>
                )}
              </div>
            </div>
          </>,
          document.body,
        )}
      </div>
    </div>
  );
}
