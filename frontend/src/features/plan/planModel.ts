import type { PlanBlock, PlanBlockType, PlanLegOption, PlanMapLeg, PlanPlaceKind, PlanTransportMode, TravelPlan } from '../../types'
import { planId } from '../../components/travel/plan/planImport'

export const blockId = () => planId('blk')

/** Turns any stored plan (v1 days/notes/sheets or v2 blocks) into a block list. */
export function planToBlocks(plan?: TravelPlan | null): PlanBlock[] {
  if (!plan) return []
  if (Array.isArray(plan.blocks)) return plan.blocks
  const blocks: PlanBlock[] = []
  if (plan.notes?.trim()) blocks.push({ id: blockId(), type: 'text', md: plan.notes })
  for (const sheet of plan.sheets ?? []) blocks.push({ id: blockId(), type: 'sheet', sheet })
  if (plan.days?.length) blocks.push({ id: blockId(), type: 'days', title: 'Rozpiska dni', rows: plan.days })
  return blocks
}

export function newBlock(type: PlanBlockType, people = 1): PlanBlock {
  const id = blockId()
  switch (type) {
    case 'text': return { id, type, md: '' }
    case 'callout': return { id, type, md: '', tone: 'tip' }
    case 'days': return { id, type, title: 'Rozpiska dni', rows: [] }
    case 'checklist': return { id, type, title: 'Przygotowania', items: [{ id: planId('it'), text: '', done: false }] }
    case 'map': return { id, type, title: 'Mapka wyjazdu', places: [], legs: [], people: Math.max(1, people), currency: 'PLN' }
    case 'divider': return { id, type }
    case 'image': return { id, type, title: 'Wycinki', images: [], md: '', layout: 'grid' }
    case 'sheet': return {
      id, type, sheet: {
        id: planId('sheet'), title: 'Nowa tabela', kind: 'table', source: 'manual', createdAt: new Date().toISOString(),
        cells: Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => ({ v: '' }))),
        view: { headerRow: true, headerCol: true, colors: true, merge: false, transpose: false, density: 'normal', wrap: true },
      },
    }
  }
}

export const BLOCK_LABEL: Record<PlanBlockType, string> = {
  text: 'Tekst', callout: 'Ramka', days: 'Rozpiska dni', sheet: 'Tabela', checklist: 'Lista przygotowań', map: 'Mapka wyjazdu', divider: 'Separator', image: 'Obrazy i wycinki',
}

export const MODE_LABEL: Record<PlanTransportMode, string> = {
  train: 'Pociąg', bus: 'Autobus', car: 'Samochód', flight: 'Samolot', ferry: 'Prom', walk: 'Pieszo', bike: 'Rower', taxi: 'Taksówka', metro: 'Metro / tramwaj', other: 'Inny',
}
export const MODES = Object.keys(MODE_LABEL) as PlanTransportMode[]

export const KIND_LABEL: Record<PlanPlaceKind, string> = {
  city: 'Miasto', stay: 'Nocleg', sight: 'Atrakcja', food: 'Jedzenie', transit: 'Przesiadka', other: 'Inne',
}
export const KINDS = Object.keys(KIND_LABEL) as PlanPlaceKind[]

/** The option that counts for the trip: the chosen one, else the first. */
export const pickedOption = (leg: PlanMapLeg): PlanLegOption | undefined => leg.options.find(o => o.chosen) ?? leg.options[0]

export interface OptionCost { perPerson?: number; total?: number; currency: string }
export function optionCost(opt: PlanLegOption, people: number, fallbackCurrency: string): OptionCost {
  const currency = opt.currency || fallbackCurrency
  if (opt.price == null) return { currency }
  return opt.priceBasis === 'group'
    ? { total: opt.price, perPerson: opt.price / Math.max(1, people), currency }
    : { perPerson: opt.price, total: opt.price * Math.max(1, people), currency }
}

/** Sum of picked options per currency. */
export function mapTotals(legs: PlanMapLeg[], people: number, currency: string) {
  const totals = new Map<string, { perPerson: number; total: number }>()
  let missing = 0
  for (const leg of legs) {
    const opt = pickedOption(leg)
    if (!opt) continue
    const c = optionCost(opt, people, currency)
    if (c.total == null) { missing++; continue }
    const t = totals.get(c.currency) ?? { perPerson: 0, total: 0 }
    t.perPerson += c.perPerson ?? 0; t.total += c.total
    totals.set(c.currency, t)
  }
  return { totals: [...totals.entries()].map(([cur, v]) => ({ currency: cur, ...v })), missing }
}

export const money = (n: number, currency: string) =>
  `${n.toLocaleString('pl-PL', { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 })} ${currency}`

export const shortPl = (iso?: string) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return ''
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`)
  return d.toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/** Headings and cards, for the outline panel. */
export function outline(blocks: PlanBlock[]) {
  const out: Array<{ id: string; label: string; level: number; type: PlanBlockType }> = []
  for (const b of blocks) {
    if (b.type === 'text' || b.type === 'callout') {
      for (const m of b.md.matchAll(/^(#{1,3})\s+(.+)$/gm)) out.push({ id: b.id, label: m[2].replace(/[*_`~]/g, ''), level: m[1].length, type: b.type })
    } else if (b.type !== 'divider') {
      out.push({ id: b.id, label: (b.type === 'sheet' ? b.sheet.title : b.title) || BLOCK_LABEL[b.type], level: 3, type: b.type })
    }
  }
  return out
}
