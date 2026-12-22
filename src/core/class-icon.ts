// What a class is recognised by besides its colour. Without a choice of the
// user's own, the name of the class suggests a symbol.

import type { ClassIcon, Subject } from './types'

/** Every symbol on offer, in the order of the picker, with words that suggest it (English and Norwegian). */
export const GLYPHS = {
  sigma: ['math', 'matematikk', 'calculus', 'algebra', 'analyse', 'tma'],
  function: ['numeri', 'optimer', 'optimiz'],
  pi: ['geometri', 'trigonom'],
  dices: ['statisti', 'sannsyn', 'probab', 'stochast', 'stokast'],
  chart: ['data anal', 'econometri', 'økonometri', 'market', 'marked'],
  atom: ['fysikk', 'physic', 'kvante', 'quantum', 'tfy'],
  magnet: ['elektromagn', 'electromagn'],
  thermometer: ['termo', 'thermo', 'varme'],
  waves: ['fluid', 'strømning', 'hydro', 'marin', 'ocean', 'hav'],
  wind: ['aero', 'vind', 'wind'],
  flask: ['kjemi', 'chem', 'tmt'],
  dna: ['biolog', 'biotek', 'biotech', 'genet', 'molekyl'],
  microscope: ['mikro', 'micro', 'nano', 'lab'],
  leaf: ['miljø', 'environment', 'økolog', 'ecolog', 'bærekraft', 'sustain'],
  mountain: ['geolog', 'geofys', 'berg'],
  telescope: ['astro', 'space', 'romfart'],
  code: ['program', 'software', 'programvare', 'informatikk', 'informatics', 'comput', 'web'],
  network: ['algorit', 'datastruktur', 'data struct', 'graph'],
  terminal: ['operativ', 'operating', 'system'],
  database: ['database', 'datamodell'],
  cpu: ['datamaskin', 'computer arch', 'maskinvare', 'hardware'],
  binary: ['diskret', 'discrete', 'logikk', 'logic', 'krypt', 'crypt'],
  bot: ['robot', 'kunstig', 'artificial', 'machine learn', 'maskinlær'],
  radio: ['kommunikasjon', 'communication', 'network', 'nett', 'telecom', 'signal'],
  circuit: ['elektronikk', 'electronic', 'krets', 'circuit', 'digital'],
  zap: ['elkraft', 'energi', 'energy', 'power'],
  cog: ['maskin', 'mekanikk', 'mechanic', 'machine'],
  wrench: ['verksted', 'produksjon', 'manufactur'],
  building: ['bygg', 'konstruksjon', 'structur', 'civil', 'arkitekt', 'architect'],
  ruler: ['design', 'tegning', 'drawing', 'materi'],
  shield: ['sikkerhet', 'security', 'risk', 'risiko'],
  heart: ['medisin', 'medic', 'helse', 'health', 'anatomi', 'sykepleie', 'nursing'],
  brain: ['psykolog', 'psycholog', 'nevro', 'neuro', 'kognit'],
  dumbbell: ['idrett', 'sport', 'trening', 'bevegelse'],
  coins: ['økonomi', 'econom', 'finans', 'financ', 'regnskap', 'account'],
  handshake: ['ledelse', 'management', 'organisasjon', 'prosjekt', 'project', 'entrepren'],
  scale: ['jus', 'rett', 'law', 'etikk', 'ethic'],
  landmark: ['historie', 'history', 'politi', 'statsvit', 'samfunn'],
  users: ['sosiolog', 'sociolog', 'antropolog', 'pedagog', 'team'],
  lightbulb: ['filosofi', 'philosoph', 'examen', 'exphil', 'innovasjon'],
  globe: ['geografi', 'geograph', 'global', 'internasjonal'],
  languages: ['språk', 'language', 'engelsk', 'english', 'norsk', 'tysk', 'fransk', 'spansk', 'lingvist'],
  book: ['litteratur', 'literature', 'lesing'],
  pen: ['skriv', 'writing', 'journalist'],
  palette: ['kunst', 'art', 'farge'],
  music: ['musikk', 'music'],
  camera: ['foto', 'photo', 'film', 'media', 'medie'],
  gamepad: ['spill', 'game'],
  ship: ['skip', 'nautical', 'maritim'],
  plane: ['fly', 'aviation'],
  rocket: ['startup', 'gründer']
} satisfies Record<string, string[]>

export type Glyph = keyof typeof GLYPHS
export const GLYPH_NAMES = Object.keys(GLYPHS) as Glyph[]

/** Pictures are drawn small everywhere, so they are stored small. */
export const ICON_PIXELS = 128
const MAX_PICTURE = 90_000

/** The symbol whose keyword is the longest one found in the name, or found first in the code. */
export function suggestGlyph(s: Pick<Subject, 'code' | 'name'>): Glyph | null {
  let best: { glyph: Glyph; length: number } | null = null
  const name = s.name.toLowerCase()
  for (const glyph of GLYPH_NAMES)
    for (const word of GLYPHS[glyph]) {
      // Short words ("art", "jus", "lab") must stand on their own, or "party" is a painting.
      const hit = word.length > 4 ? name.includes(word) : new RegExp(`(^|[^\\p{L}])${word}([^\\p{L}]|$)`, 'u').test(name)
      if (hit && word.length > (best?.length ?? 0)) best = { glyph, length: word.length }
    }
  if (best) return best.glyph
  const code = s.code.toLowerCase()
  const letters = code.match(/^\p{L}+/u)?.[0] ?? ''
  // "TMA" is known as it is. "MATH" and "PHYS" are the start of a word that is.
  return GLYPH_NAMES.find((g) => (GLYPHS[g] as string[]).some((w) => (w.length === 3 && code.startsWith(w)) || (letters.length > 3 && w.startsWith(letters)))) ?? null
}

/** Symbols for a search. Both the start of a word and a longer form of one count, so "math" and "mathematics" find the same. */
export function searchGlyphs(query: string): Glyph[] {
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean)
  return GLYPH_NAMES.filter((g) => {
    const words = [g, ...GLYPHS[g].flatMap((w) => [w, ...w.split(' ')])]
    return wanted.every((q) => words.some((w) => w.startsWith(q) || (w.length > 3 && q.startsWith(w))))
  })
}

/** What to draw: the user's choice, else the suggestion, else the first letters of the code. */
export function classIcon(s: Pick<Subject, 'code' | 'name' | 'icon'>): ClassIcon {
  if (s.icon) return s.icon
  const glyph = suggestGlyph(s)
  return glyph ? { kind: 'glyph', name: glyph } : { kind: 'letters' }
}

export const classLetters = (code: string): string => (code.match(/\p{L}+/u)?.[0] ?? code).slice(0, 2).toUpperCase() || '?'

/** Anything a file or backup may hold, checked. An `emoji` string is how earlier versions stored it. */
export function readClassIcon(icon: unknown, emoji?: unknown): ClassIcon | undefined {
  const v = (typeof icon === 'object' && icon ? icon : {}) as Record<string, unknown>
  if (v.kind === 'letters') return { kind: 'letters' }
  if (v.kind === 'glyph' && GLYPH_NAMES.includes(v.name as Glyph)) return { kind: 'glyph', name: v.name as Glyph }
  if (v.kind === 'picture' && typeof v.dataUrl === 'string' && v.dataUrl.length <= MAX_PICTURE && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v.dataUrl)) return { kind: 'picture', dataUrl: v.dataUrl, ...(v.plate === 'light' || v.plate === 'dark' ? { plate: v.plate } : {}) }
  const text = v.kind === 'emoji' ? v.value : emoji
  return typeof text === 'string' && text.trim() ? { kind: 'emoji', value: firstGrapheme(text.trim()) } : undefined
}

/** One emoji can be many characters (👩‍🔬), so it is cut by what the eye sees. */
export function firstGrapheme(text: string): string {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)][0]?.segment ?? ''
}

/** The first emoji in what someone typed, or null when there is none. */
export function findEmoji(text: string): string | null {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].find((s) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(s.segment))?.segment ?? null
}
