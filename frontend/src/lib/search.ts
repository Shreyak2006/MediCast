/** Normalize a search value for accent-insensitive, case-insensitive matching. */
export function normalizeSearch(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .trim()
}

/**
 * Every whitespace-separated token must appear somewhere in the searchable
 * fields. This lets "nair admin" match a member named Priya Nair with the
 * Admin role without requiring a specific column order.
 */
export function matchesSearch(
  query: string,
  fields: Array<string | null | undefined>,
): boolean {
  const tokens = normalizeSearch(query).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true

  const haystack = normalizeSearch(
    fields.filter((field): field is string => Boolean(field)).join(' '),
  )
  return tokens.every((token) => haystack.includes(token))
}

export function filterBySearch<T>(
  items: T[],
  query: string,
  fields: (item: T) => Array<string | null | undefined>,
): T[] {
  if (normalizeSearch(query) === '') return items
  return items.filter((item) => matchesSearch(query, fields(item)))
}
