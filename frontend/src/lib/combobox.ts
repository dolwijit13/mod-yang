export interface ComboboxOption<T = unknown> {
  id: number;
  label: string;
  subtitle?: string;
  badge?: string;
  data?: T;
}

export interface ComboboxValue<T = unknown> {
  id: number | null;
  label: string;
  data?: T;
}

export function findExactOptionMatch<T>(
  options: ComboboxOption<T>[],
  inputText: string
): ComboboxOption<T> | null {
  const normalized = inputText.trim().toLowerCase();
  if (!normalized) return null;

  return (
    options.find((opt) => opt.label.trim().toLowerCase() === normalized) ?? null
  );
}

export function buildSelectionFromInput<T>(
  options: ComboboxOption<T>[],
  inputText: string
): ComboboxValue<T> {
  const trimmed = inputText.trim();
  if (!trimmed) return { id: null, label: "" };

  const match = findExactOptionMatch(options, trimmed);
  if (match) {
    return { id: match.id, label: match.label, data: match.data };
  }

  return { id: null, label: trimmed };
}
