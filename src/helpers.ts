/**
 * Parses a custom settings payload. The UEM console stores it as free text, so
 * this returns `null` for empty input and for text that is not valid JSON
 * instead of throwing.
 */
export function parseCustomSettings<T = unknown>(raw: string | null | undefined): T | null {
  if (raw == null) return null;
  const text = raw.trim();
  if (text.length === 0) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
