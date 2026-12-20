/**
 * A lookup table with no inherited keys. Spoken words and model output index these tables, and a plain object
 * answers "constructor", "toString" or "__proto__" with a built-in function (Opensky tests `open constructor`
 * and `__proto__` for this; Freedive's parser crashed on the first one). Frozen as well.
 */
export function lookupTable<T>(entries: Record<string, T>): Readonly<Record<string, T>> {
  return Object.freeze(Object.assign(Object.create(null) as Record<string, T>, entries))
}
