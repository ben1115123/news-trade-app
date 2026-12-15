// Icon set for GlassIcon: Phosphor Icons (MIT), drawn duotone or filled in white on the glass tile.
import { ArrowsLeftRight } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight'
import { Article } from '@phosphor-icons/react/dist/csr/Article'
import { Basketball } from '@phosphor-icons/react/dist/csr/Basketball'
import { BookmarkSimple } from '@phosphor-icons/react/dist/csr/BookmarkSimple'
import { Bug } from '@phosphor-icons/react/dist/csr/Bug'
import { CheckCircle } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { Detective } from '@phosphor-icons/react/dist/csr/Detective'
import { FirstAidKit } from '@phosphor-icons/react/dist/csr/FirstAidKit'
import { FishSimple } from '@phosphor-icons/react/dist/csr/FishSimple'
import { Gavel } from '@phosphor-icons/react/dist/csr/Gavel'
import { Key } from '@phosphor-icons/react/dist/csr/Key'
import { Lightning } from '@phosphor-icons/react/dist/csr/Lightning'
import { LockKey } from '@phosphor-icons/react/dist/csr/LockKey'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { Pulse } from '@phosphor-icons/react/dist/csr/Pulse'
import { ShieldCheck } from '@phosphor-icons/react/dist/csr/ShieldCheck'
import { Sparkle } from '@phosphor-icons/react/dist/csr/Sparkle'
import { Star } from '@phosphor-icons/react/dist/csr/Star'
import { Warning } from '@phosphor-icons/react/dist/csr/Warning'
import type { Icon } from '@phosphor-icons/react'

export const ICONS = {
  bot: Pulse,
  nba: Basketball,
  shield: ShieldCheck,
  saved: BookmarkSimple,
  alert: Warning,
  bolt: Lightning,
  lock: LockKey,
  radar: Detective,
  bug: Bug,
  hook: FishSimple,
  check: CheckCircle,
  key: Key,
  gavel: Gavel,
  spark: Sparkle,
  doc: Article,
  trade: ArrowsLeftRight,
  plus: FirstAidKit,
  star: Star,
  search: MagnifyingGlass,
} satisfies Record<string, Icon>

export type GlyphName = keyof typeof ICONS
