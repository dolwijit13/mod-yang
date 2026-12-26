"use client";

import { useEffect, useRef, useState } from "react";
import {
  buildSelectionFromInput,
  findExactOptionMatch,
  type ComboboxOption,
  type ComboboxValue,
} from "@/lib/combobox";

interface SearchableComboboxProps<T = unknown> {
  label: string;
  placeholder: string;
  value: ComboboxValue<T>;
  onChange: (next: ComboboxValue<T>) => void;
  fetchOptions?: (query: string) => Promise<ComboboxOption<T>[]>;
  required?: boolean;
  maxLength?: number;
  disabled?: boolean;
  disabledHint?: string;
  createPrefix?: string;
  emptyText?: string;
  allowCreate?: boolean;
  showMatchedBadge?: boolean;
}

export function SearchableCombobox<T = unknown>({
  label,
  placeholder,
  value,
  onChange,
  fetchOptions,
  required = false,
  maxLength = 120,
  disabled = false,
  disabledHint,
  createPrefix = "เพิ่มใหม่",
  emptyText = "พิมพ์เพื่อค้นหาหรือเพิ่มใหม่",
  allowCreate = true,
  showMatchedBadge = true,
}: SearchableComboboxProps<T>) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<ComboboxOption<T>[]>([]);
  const [loading, setLoading] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!open || disabled || !fetchOptions) return;

    const reqId = ++requestIdRef.current;
    const timer = setTimeout(() => {
      setLoading(true);
      fetchOptions(value.label)
        .then((result) => {
          if (requestIdRef.current === reqId) {
            setOptions(result);
          }
        })
        .catch(() => {
          if (requestIdRef.current === reqId) {
            setOptions([]);
          }
        })
        .finally(() => {
          if (requestIdRef.current === reqId) {
            setLoading(false);
          }
        });
    }, 150);

    return () => clearTimeout(timer);
  }, [open, disabled, fetchOptions, value.label]);

  const trimmed = value.label.trim();
  const exactMatch = findExactOptionMatch(options, value.label);
  const canCreate = allowCreate && trimmed.length > 0 && !exactMatch;

  function handleSelectOption(option: ComboboxOption<T>) {
    onChange({ id: option.id, label: option.label, data: option.data });
    setOpen(false);
  }

  function handleClear() {
    onChange({ id: null, label: "" });
    setOptions([]);
  }

  return (
    <div className="relative">
      <div className="mb-1 flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-[var(--muted)]">
          {label}
          {required ? " *" : ""}
        </label>
        {showMatchedBadge && value.id !== null && !disabled && (
          <span className="rounded bg-[var(--accent)]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
            รายการเดิม
          </span>
        )}
      </div>

      <div className="relative">
        <input
          type="text"
          required={required}
          maxLength={maxLength}
          disabled={disabled}
          value={value.label}
          placeholder={disabled && disabledHint ? disabledHint : placeholder}
          autoComplete="off"
          onFocus={() => {
            if (!disabled) setOpen(true);
          }}
          onBlur={() => {
            if (!disabled && options.length > 0 && value.id === null && trimmed) {
              const matched = buildSelectionFromInput(options, value.label);
              if (matched.id !== null) {
                onChange(matched);
              }
            }
            setOpen(false);
          }}
          onChange={(e) => {
            const nextText = e.target.value;
            onChange({ id: null, label: nextText });
            if (!open) setOpen(true);
          }}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2.5 pl-3 pr-9 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        />

        {value.label && !disabled && (
          <button
            type="button"
            aria-label={`ล้างค่า ${label}`}
            onPointerDown={(e) => {
              e.preventDefault();
              handleClear();
            }}
            className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-sm text-[var(--muted)] hover:bg-[var(--border)]/60 hover:text-[var(--ink)]"
          >
            ×
          </button>
        )}
      </div>

      {disabled && disabledHint && (
        <p className="mt-1 text-[11px] text-[var(--muted)]">{disabledHint}</p>
      )}

      {open && !disabled && (
        <ul
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 shadow-sm"
        >
          {loading && (
            <li className="px-3 py-2 text-xs text-[var(--muted)]">กำลังค้นหา...</li>
          )}

          {!loading && options.length === 0 && !canCreate && (
            <li className="px-3 py-2 text-xs text-[var(--muted)]">{emptyText}</li>
          )}

          {!loading &&
            options.map((opt) => (
              <li key={opt.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={value.id === opt.id}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleSelectOption(opt);
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors hover:bg-[var(--bg)] ${
                    value.id === opt.id
                      ? "bg-[var(--accent)]/5 font-semibold text-[var(--accent)]"
                      : "text-[var(--ink)]"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate">{opt.label}</p>
                    {opt.subtitle && (
                      <p className="truncate text-[11px] font-normal text-[var(--muted)]">
                        {opt.subtitle}
                      </p>
                    )}
                  </div>
                  {opt.badge && (
                    <span className="shrink-0 rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                      {opt.badge}
                    </span>
                  )}
                </button>
              </li>
            ))}

          {!loading && canCreate && (
            <li>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onChange({ id: null, label: trimmed });
                  setOpen(false);
                }}
                className="flex w-full items-center gap-1.5 border-t border-[var(--border)] px-3 py-2.5 text-left text-sm font-medium text-[var(--accent)] hover:bg-[var(--bg)]"
              >
                <span>+ {createPrefix}:</span>
                <span className="truncate">&ldquo;{trimmed}&rdquo;</span>
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
