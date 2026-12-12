import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  description?: string;
  statusLabel?: string;
};

export type SelectGroup = {
  label: string;
  options: SelectOption[];
};

type ChangeEvent = { target: { name: string; value: string } };

type SelectProps = {
  name?: string;
  options?: SelectOption[];
  groups?: SelectGroup[];
  value?: string | string[];
  defaultValue?: string | string[];
  onChange?: (event: ChangeEvent) => void;
  multiple?: boolean;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  searchable?: boolean;
  flags?: boolean;
  loading?: boolean;
  emptyLabel?: string;
  className?: string;
  menuTheme?: 'default' | 'warm-glass' | 'payment-method';
  'aria-label'?: string;
};

function flagEmoji(code: string) {
  if (!/^[A-Za-z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...code.toUpperCase().split('').map((char) => 127397 + char.charCodeAt(0)));
}

function flatten(options: SelectOption[] | undefined, groups: SelectGroup[] | undefined) {
  return [...(options || []), ...(groups || []).flatMap((group) => group.options)];
}

export function Select({
  name,
  options,
  groups,
  value,
  defaultValue,
  onChange,
  multiple = false,
  required = false,
  disabled = false,
  placeholder,
  searchable,
  flags = false,
  loading = false,
  emptyLabel = 'No matches',
  className,
  menuTheme = 'default',
  'aria-label': ariaLabel,
}: SelectProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const visibleRef = useRef<SelectOption[]>([]);
  const activeRef = useRef(0);
  const chooseRef = useRef<(option: SelectOption) => void>(() => undefined);
  const flat = useMemo(() => flatten(options, groups), [options, groups]);
  const controlled = value !== undefined;
  const initial = Array.isArray(defaultValue) ? defaultValue : defaultValue ? [defaultValue] : [];
  const [internal, setInternal] = useState<string[]>(initial);
  const selected = (controlled ? (Array.isArray(value) ? value : value ? [value] : []) : internal).filter((item) => item !== undefined);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [invalid, setInvalid] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [placement, setPlacement] = useState({ top: 0, left: 0, width: 240, maxHeight: 280, upward: false });
  const showSearch = searchable ?? flat.length > 8;

  useEffect(() => {
    if (controlled || selected.length || placeholder) return;
    const hasBlank = flat.some((option) => option.value === '');
    const first = flat.find((option) => !option.disabled);
    if (!hasBlank && first) setInternal([first.value]);
  }, [flat, controlled, selected.length, placeholder]);

  useEffect(() => {
    const form = rootRef.current?.closest('form');
    if (!form || !required) return undefined;
    const block = (event: Event) => {
      if (selected.filter(Boolean).length) {
        setInvalid(false);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setInvalid(true);
      triggerRef.current?.focus({ preventScroll: true });
    };
    form.addEventListener('submit', block, true);
    return () => form.removeEventListener('submit', block, true);
  }, [required, selected]);

  const filteredGroups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const match = (option: SelectOption) => !needle || option.label.toLowerCase().includes(needle) || option.value.toLowerCase().includes(needle);
    const loose = (options || []).filter(match);
    const grouped = (groups || [])
      .map((group) => ({ ...group, options: group.options.filter(match) }))
      .filter((group) => group.options.length);
    return [...(loose.length ? [{ label: '', options: loose }] : []), ...grouped];
  }, [groups, options, query]);
  const visible = filteredGroups.flatMap((group) => group.options);
  visibleRef.current = visible;
  activeRef.current = active;

  function commit(next: string[]) {
    if (!controlled) setInternal(next);
    setInvalid(false);
    onChange?.({ target: { name: name || '', value: multiple ? next.join(',') : (next[0] || '') } });
  }

  function choose(option: SelectOption) {
    if (option.disabled) return;
    if (multiple) {
      const next = selected.includes(option.value) ? selected.filter((item) => item !== option.value) : [...selected, option.value];
      commit(next);
      return;
    }
    commit([option.value]);
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus({ preventScroll: true });
  }
  chooseRef.current = choose;

  function place() {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const useSheet = showSearch && window.matchMedia('(max-width: 720px)').matches;
    setSheet(useSheet);
    if (useSheet) return;
    const width = Math.min(Math.max(rect.width, 220), window.innerWidth - 16);
    let left = rect.left;
    if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - width);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const upward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(320, upward ? spaceAbove : spaceBelow));
    const top = upward ? Math.max(8, rect.top - 6 - maxHeight) : rect.bottom + 6;
    setPlacement({ top, left, width, maxHeight, upward });
  }

  useEffect(() => {
    if (!open) return undefined;
    place();
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
      setQuery('');
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setQuery('');
        triggerRef.current?.focus({ preventScroll: true });
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const items = visibleRef.current;
        setActive((index) => {
          if (!items.length) return 0;
          const step = event.key === 'ArrowDown' ? 1 : -1;
          let next = index;
          for (let attempt = 0; attempt < items.length; attempt += 1) {
            next = (next + step + items.length) % items.length;
            if (!items[next]?.disabled) return next;
          }
          return index;
        });
      }
      if (event.key === 'Enter') {
        const option = visibleRef.current[activeRef.current];
        if (!option) return;
        event.preventDefault();
        chooseRef.current(option);
      }
    };
    const onLayout = () => place();
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onLayout);
    window.addEventListener('scroll', onLayout, true);
    const timer = window.setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 20);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onLayout);
      window.removeEventListener('scroll', onLayout, true);
      window.clearTimeout(timer);
    };
  }, [open, showSearch]);

  useEffect(() => {
    if (!open) return undefined;
    const token = {};
    const onAnother = (event: Event) => {
      if ((event as CustomEvent).detail === token) return;
      setOpen(false);
      setQuery('');
    };
    window.addEventListener('petlov-select-open', onAnother);
    window.dispatchEvent(new CustomEvent('petlov-select-open', { detail: token }));
    return () => window.removeEventListener('petlov-select-open', onAnother);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const current = visible.findIndex((option) => selected.includes(option.value));
    setActive(current >= 0 ? current : 0);
    const node = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const scroller = listRef.current?.querySelector<HTMLElement>('.petlov-select-options');
    if (node && scroller) {
      const bounds = scroller.getBoundingClientRect();
      const target = node.getBoundingClientRect();
      if (target.top < bounds.top) scroller.scrollTop -= bounds.top - target.top;
      else if (target.bottom > bounds.bottom) scroller.scrollTop += target.bottom - bounds.bottom;
    }
  }, [open]);

  function onTriggerKey(event: ReactKeyboardEvent) {
    if (disabled) return;
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      setOpen(true);
    }
  }

  function onListKey(event: ReactKeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        let next = index;
        for (let attempt = 0; attempt < visible.length; attempt += 1) {
          next = (next + step + visible.length) % Math.max(visible.length, 1);
          if (!visible[next]?.disabled) return next;
        }
        return index;
      });
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    }
    if (event.key === 'End') {
      event.preventDefault();
      setActive(Math.max(visible.length - 1, 0));
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const option = visible[active];
        chooseRef.current(option);
    }
  }

  const labels = selected.map((item) => flat.find((option) => option.value === item)?.label || item).filter(Boolean);
  const blankLabel = flat.find((option) => option.value === '')?.label;
  const summary = labels.length ? labels.join(', ') : (blankLabel || placeholder || 'Choose');
  const currentValue = multiple ? selected.join(',') : (selected[0] || '');

  const menu = open ? (
    <div
      ref={listRef}
      className={(sheet ? 'petlov-select-sheet' : `petlov-select-menu${placement.upward ? ' upward' : ''}`) + (menuTheme === 'warm-glass' ? ' petlov-select-warm-glass' : menuTheme === 'payment-method' ? ' petlov-select-payment-method' : '')}
      style={sheet ? undefined : { top: placement.top, left: placement.left, width: placement.width, maxHeight: placement.maxHeight }}
      onKeyDown={onListKey}
    >
      {sheet ? <button type="button" className="petlov-select-scrim" aria-label="Close" onClick={() => setOpen(false)} /> : null}
      <div className={sheet ? 'petlov-select-panel' : 'petlov-select-panel inline'} role="presentation">
        {showSearch ? (
          <input
            ref={searchRef}
            className="petlov-select-search"
            value={query}
            placeholder="Search"
            aria-label="Search options"
            onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          />
        ) : null}
        <div id={listId} className="petlov-select-options" role="listbox" aria-multiselectable={multiple || undefined}>
          {loading ? <p className="petlov-select-note">Loading options</p> : null}
          {!loading && visible.length === 0 ? <p className="petlov-select-note">{emptyLabel}</p> : null}
          {filteredGroups.map((group) => (
            <div key={group.label || 'options'}>
              {group.label ? <p className="petlov-select-group">{group.label}</p> : null}
              {group.options.map((option) => {
                const index = visible.indexOf(option);
                const isSelected = selected.includes(option.value) || (option.value === '' && !selected.some(Boolean));
                return (
                  <button
                    key={`${group.label}-${option.value}-${option.label}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled || undefined}
                    disabled={option.disabled}
                    className={index === active ? 'petlov-select-option active' : 'petlov-select-option'}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(option)}
                  >
                    {flags && option.value ? <span className="petlov-select-flag" aria-hidden="true">{flagEmoji(option.value)}</span> : null}
                    <span className={option.description ? "petlov-select-option-copy" : undefined}><span>{option.label}</span>{option.description&&<small>{option.description}</small>}</span>{option.statusLabel&&<span className="petlov-select-option-status">{option.statusLabel}</span>}
                    {isSelected ? <svg className="petlov-select-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.3 6.3 11.4 12.8 4.6" /></svg> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={className ? `petlov-select ${className}` : 'petlov-select'} data-select={name || undefined} data-value={currentValue}>
      {name && !multiple ? <input type="hidden" name={name} value={currentValue} /> : null}
      {name && multiple ? selected.map((item) => <input key={item} type="hidden" name={name} value={item} />) : null}
      <button
        ref={triggerRef}
        type="button"
        className={invalid ? 'petlov-select-trigger invalid' : 'petlov-select-trigger'}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup="listbox"
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => { if (!disabled) setOpen((state) => !state); }}
        onKeyDown={onTriggerKey}
      >
        <span className={labels.length ? '' : 'placeholder'}>{flags && selected[0] ? <span className="petlov-select-flag" aria-hidden="true">{flagEmoji(selected[0])}</span> : null}{summary}</span>
        <svg className={open ? 'petlov-select-chevron open' : 'petlov-select-chevron'} viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6.2 8 10.2 12 6.2" /></svg>
      </button>
      {invalid ? <span className="petlov-select-error">Choose an option to continue.</span> : null}
      {menu ? createPortal(menu, rootRef.current?.closest('dialog[open]') || document.body) : null}
    </div>
  );
}
