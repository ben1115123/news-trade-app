/**
 * Last-seen data, in memory only. Pages show it at once when you switch back to a tab, then refresh
 * behind it. It is gone when the app closes, and bot data is dropped on sign-out (see useBot).
 */
const mem = new Map<string, unknown>()

export const recall = <T>(key: string): T | undefined => mem.get(key) as T | undefined
export const remember = <T>(key: string, value: T): T => {
  mem.set(key, value)
  return value
}
export const forget = (prefix: string) => {
  for (const k of [...mem.keys()]) if (k.startsWith(prefix)) mem.delete(k)
}
