import {
  Stamp, Magnet, Mail, Star, Shirt, Utensils, Briefcase, Heart, Palette, KeyRound,
  Wine, Diamond, Gift, Package, BookOpen, ShoppingBag,
} from '../components/icons/symbols'
import type { LucideIcon } from '../components/icons/symbols'

/**
 * Icon for a purchase category. Categories are free text in older records
 * ("Magnes" next to "Magnesy", "Pocztówka" next to "Pocztówki"), so the
 * match is by stem, case-insensitive.
 */
const BY_STEM: Array<[string, LucideIcon]> = [
  ['wiz', Stamp],
  ['magnes', Magnet],
  ['pocztów', Mail],
  ['figur', Star],
  ['tkanin', Shirt],
  ['koszul', Shirt],
  ['ubra', Shirt],
  ['jedzen', Utensils],
  ['słodycz', Utensils],
  ['kaw', Utensils],
  ['herbat', Utensils],
  ['akcesor', Briefcase],
  ['plusz', Heart],
  ['sztuk', Palette],
  ['obraz', Palette],
  ['brelo', KeyRound],
  ['alkohol', Wine],
  ['wino', Wine],
  ['biżuter', Diamond],
  ['pamiąt', Gift],
  ['książ', BookOpen],
  ['inne', Package],
]

export function purchaseCategoryIcon(category?: string | null): LucideIcon {
  const key = (category ?? '').trim().toLowerCase()
  return BY_STEM.find(([stem]) => key.startsWith(stem))?.[1] ?? ShoppingBag
}
