// Simple i18n: the English text is the key. To add a language, add a dictionary
// that maps each English string to its translation and select it in `setLocale`.
// Strings without a translation fall back to English, so partial translations work.

type Dictionary = Record<string, string>

const dictionaries: Record<string, Dictionary> = {
  en: {}
}

let current: Dictionary = dictionaries.en

export function setLocale(locale: string): void {
  current = dictionaries[locale] ?? dictionaries.en
}

/** Translate, then fill `{placeholders}`. */
export function t(text: string, vars?: Record<string, string | number>): string {
  const template = current[text] ?? text
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
}

/** "1 lecture" / "3 lectures". */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${t(n === 1 ? one : many)}`
}
