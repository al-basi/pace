// The mark a class is recognised by: its symbol, emoji, picture or letters, on its colour.

import { shortName } from '../../core/subjects'
import { Atom, Binary, BookOpen, Bot, Brain, Building2, Camera, ChartLine, CircuitBoard, CodeXml, Cog, Coins, Cpu, Database, Dices, Dna, Dumbbell, FlaskConical, Gamepad2, Globe, Handshake, HeartPulse, Landmark, Languages, Leaf, Lightbulb, Magnet, Microscope, Mountain, Music, Network, Palette, PenTool, Pi, Plane, Radio, Rocket, Ruler, Scale, Shield, Ship, Sigma, SquareFunction, Telescope, Terminal, Thermometer, Users, Waves, Wind, Wrench, Zap } from 'lucide-react'
import { classIcon, classLetters, type Glyph } from '../../core/class-icon'
import type { Subject } from '../../core/types'
import { colorVar, cx, inkOn } from './ui'

export const GLYPH_ICONS: Record<Glyph, typeof Atom> = {
  sigma: Sigma, function: SquareFunction, pi: Pi, dices: Dices, chart: ChartLine, atom: Atom, magnet: Magnet, thermometer: Thermometer, waves: Waves, wind: Wind,
  flask: FlaskConical, dna: Dna, microscope: Microscope, leaf: Leaf, mountain: Mountain, telescope: Telescope, code: CodeXml, network: Network, terminal: Terminal, database: Database,
  cpu: Cpu, binary: Binary, bot: Bot, radio: Radio, circuit: CircuitBoard, zap: Zap, cog: Cog, wrench: Wrench, building: Building2, ruler: Ruler,
  shield: Shield, heart: HeartPulse, brain: Brain, dumbbell: Dumbbell, coins: Coins, handshake: Handshake, scale: Scale, landmark: Landmark, users: Users, lightbulb: Lightbulb,
  globe: Globe, languages: Languages, book: BookOpen, pen: PenTool, palette: Palette, music: Music, camera: Camera, gamepad: Gamepad2, ship: Ship, plane: Plane, rocket: Rocket
}

/** `plain` draws only the symbol in the colour of the text around it, for tight places. */
export function ClassMark({ s, size = 28, plain }: { s: Pick<Subject, 'code' | 'name' | 'alias' | 'color' | 'icon'>; size?: number; plain?: boolean }) {
  const icon = classIcon(s)
  // Letters repeat the code that stands next to it, so in tight places they say nothing.
  if (plain && icon.kind === 'letters') return null
  const Glyph = icon.kind === 'glyph' ? GLYPH_ICONS[icon.name] : null
  return (
    <span className={cx('class-mark', plain && 'plain', icon.kind, icon.kind === 'picture' && icon.plate && `plate-${icon.plate}`)} style={{ ...colorVar(s.color), '--mark': plain ? '1.15em' : `${size}px`, '--mark-ink': inkOn(s.color) } as React.CSSProperties} aria-hidden="true">
      {Glyph ? <Glyph /> : icon.kind === 'picture' ? <img src={icon.dataUrl} alt="" /> : icon.kind === 'emoji' ? icon.value : classLetters(shortName(s))}
    </span>
  )
}
