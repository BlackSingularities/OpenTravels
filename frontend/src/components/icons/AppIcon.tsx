import { forwardRef, type CSSProperties, type ReactNode, type SVGProps } from 'react'
import { TRANSPORT_ICON_MARKUP, type TransportIconName } from './transportIconGlyphs'

export type AppIconName =
  | 'home' | 'dashboard' | 'gallery' | 'map' | 'plane' | 'car' | 'train' | 'bus'
  | 'ferry' | 'metro' | 'tram' | 'taxi' | 'bicycle' | 'walk' | 'hotel' | 'expense'
  | 'food' | 'attraction' | 'camera' | 'countries' | 'trips' | 'planner' | 'ai' | 'route'
  | 'cable-car' | 'scooter' | 'tuk-tuk' | 'mixed' | 'recorder' | 'mic' | 'phone' | 'external'
  | 'statistics' | 'settings' | 'search' | 'chevron-down' | 'close' | 'moon' | 'sun'
  | 'logout' | 'shield' | 'user-plus' | 'login' | 'folder' | 'bot' | 'wand'
  | 'lock' | 'crown' | 'calendar' | 'clock' | 'city' | 'wallet' | 'people'
  | 'edit' | 'more' | 'arrow-right' | 'check' | 'compass' | 'store' | 'pin'
  | 'gift' | 'photo' | 'ticket' | 'bed' | 'distance' | 'layers' | 'filter'
  | 'helicopter' | 'motorcycle' | 'plus' | 'chevron-up' | 'chevron-left'
  | 'chevron-right' | 'arrow-left' | 'trash' | 'copy' | 'refresh' | 'undo'
  | 'redo' | 'save' | 'eye' | 'eye-off' | 'info' | 'alert' | 'upload'
  | 'file' | 'mail' | 'share' | 'link' | 'wifi' | 'tree' | 'video' | 'play'
  | 'menu' | 'receipt' | 'list' | 'grid' | 'printer' | 'sunrise' | 'moon-stars' | 'thermometer' | 'arrow-up-right' | 'key'
  | 'minus' | 'maximize' | 'minimize' | 'locate' | 'stop' | 'record'
  | 'edit-square' | 'share-out' | 'present'

const transportGlyph = (name: TransportIconName): ReactNode => (
  <g dangerouslySetInnerHTML={{ __html: TRANSPORT_ICON_MARKUP[name] }} />
)

const glyphs: Record<AppIconName, ReactNode> = {
  home: <><path d="M3.5 10.7 12 3.6l8.5 7.1"/><path d="M5.7 9.2v10.7h12.6V9.2M9.4 19.9v-6.2h5.2v6.2"/></>,
  dashboard: <><rect x="3.2" y="3.2" width="7.1" height="7.1" rx="1.8"/><rect x="13.7" y="3.2" width="7.1" height="4.5" rx="1.6"/><rect x="3.2" y="13.7" width="7.1" height="7.1" rx="1.8"/><rect x="13.7" y="10.9" width="7.1" height="9.9" rx="1.8"/></>,
  gallery: <><rect x="3" y="4" width="18" height="16" rx="2.7"/><circle cx="8.2" cy="9" r="1.4"/><path d="m5 17 4.4-4.3 3.2 3 2.3-2.1L19 17"/></>,
  map: <><path d="m3.5 5.8 5-2.2 7 2.8 5-2.2v14l-5 2.2-7-2.8-5 2.2z"/><path d="M8.5 3.6v14M15.5 6.4v14"/></>,
  plane: transportGlyph('plane'),
  car: transportGlyph('car'),
  train: transportGlyph('train'),
  bus: transportGlyph('bus'),
  ferry: transportGlyph('ferry'),
  metro: transportGlyph('metro'),
  tram: transportGlyph('tram'),
  taxi: transportGlyph('taxi'),
  bicycle: transportGlyph('bicycle'),
  walk: transportGlyph('walk'),
  'cable-car': transportGlyph('cable-car'),
  scooter: transportGlyph('scooter'),
  'tuk-tuk': transportGlyph('tuk-tuk'),
  mixed: transportGlyph('mixed'),
  hotel: <><path d="M3.3 20.5V5.2h17.4v15.3M6.5 8.4h2.2M11 8.4h2.2M15.5 8.4h2.2M6.5 12.4h2.2M15.5 12.4h2.2M9.8 20.5v-4.8h4.4v4.8"/></>,
  expense: <><rect x="3" y="5" width="18" height="14" rx="2.7"/><path d="M3 9h18M7 14h4M17 14h.1"/></>,
  food: <><path d="M7.2 3v7.2M4.8 3v4.4c0 1.6 1.1 2.8 2.4 2.8s2.4-1.2 2.4-2.8V3M7.2 10.2V21M16.5 3v18M16.5 3c2.2 1.5 3.2 4.2 2.6 7.4h-2.6"/></>,
  attraction: <><path d="m12 2.8 2.5 5.1 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/></>,
  camera: <><path d="M4.2 7.2h3l1.3-2.3h7l1.3 2.3h3A1.8 1.8 0 0 1 20.6 9v9.2a1.8 1.8 0 0 1-1.8 1.8H4.2a1.8 1.8 0 0 1-1.8-1.8V9a1.8 1.8 0 0 1 1.8-1.8Z"/><circle cx="12" cy="13.5" r="3.5"/></>,
  countries: <><circle cx="12" cy="12" r="9"/><path d="M3.3 12h17.4M12 3c2.4 2.5 3.7 5.5 3.7 9s-1.3 6.5-3.7 9c-2.4-2.5-3.7-5.5-3.7-9S9.6 5.5 12 3"/></>,
  trips: <><rect x="3.5" y="7" width="17" height="13.5" rx="3"/><path d="M8.5 7V5.2c0-1 .8-1.7 1.7-1.7h3.6c.9 0 1.7.7 1.7 1.7V7M7.3 12.2h.1M16.8 15.8h.1"/><path d="M7.8 12.3c2.3-2.1 5.2-2 6.3.1 1 1.8.1 3-1.8 3.5" strokeDasharray="1.2 2"/><path d="M3.5 11h17M8 20.5v-2M16 20.5v-2"/></>,
  planner: <><path d="m3.5 5.7 5.3-2.4 6.4 2.4 5.3-2.4v15l-5.3 2.4-6.4-2.4-5.3 2.4z"/><path d="M8.8 3.3v15M15.2 5.7v15"/><path d="M6 14.8c1.6-3.2 4-1.5 5.4-4.1 1.1-2 3.1-2.6 5.4-1.7" strokeDasharray="1.1 2"/><circle cx="6" cy="14.8" r="1.2" fill="currentColor" stroke="none"/><path d="m18.5 6.7.6-1.3.6 1.3 1.3.6-1.3.6-.6 1.3-.6-1.3-1.3-.6z"/></>,
  ai: <><path d="M8 5.5h8A3.5 3.5 0 0 1 19.5 9v6A3.5 3.5 0 0 1 16 18.5H8A3.5 3.5 0 0 1 4.5 15V9A3.5 3.5 0 0 1 8 5.5ZM12 2v3.5M2 11h2.5M19.5 11H22"/><circle cx="9" cy="11" r="1"/><circle cx="15" cy="11" r="1"/><path d="M8.5 15c2.3 1.4 4.7 1.4 7 0"/></>,
  route: transportGlyph('route'),
  recorder: <><path d="M5 18.5c2.2-1.6 3.3-4.6 5.6-5.4 2.6-.9 4.3 1.6 6.6.4" strokeDasharray="1.2 2.2"/><circle cx="5" cy="18.5" r="1.4" fill="currentColor" stroke="none"/><path d="M17.5 3.8a4.2 4.2 0 0 1 4.2 4.2c0 3-4.2 7.2-4.2 7.2s-4.2-4.2-4.2-7.2a4.2 4.2 0 0 1 4.2-4.2z"/><circle cx="17.5" cy="8" r="1.5"/></>,
  statistics: <><path d="M3.5 3.5v17h17"/><path d="M6.5 17v-4h3v4M11 17V9.5h3V17M15.5 17v-6h3v6"/><path d="m6.5 10 4-3.4 3.4 1.5 4.4-4.1"/><circle cx="6.5" cy="10" r=".8" fill="currentColor" stroke="none"/><circle cx="10.5" cy="6.6" r=".8" fill="currentColor" stroke="none"/><circle cx="13.9" cy="8.1" r=".8" fill="currentColor" stroke="none"/><circle cx="18.3" cy="4" r=".8" fill="currentColor" stroke="none"/></>,
  settings: <><circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6 1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.8"/><path d="m15.5 15.5 5 5"/></>,
  'chevron-down': <path d="m5 9 7 7 7-7"/>,
  close: <path d="m5 5 14 14M19 5 5 19"/>,
  moon: <path d="M20 15.3A8.6 8.6 0 0 1 8.7 4a8.7 8.7 0 1 0 11.3 11.3Z"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
  logout: <><path d="M10 4H5v16h5M14 8l4 4-4 4M8 12h10"/></>,
  shield: <path d="M12 2.8 19 5v5.8c0 4.7-2.9 8.1-7 10.4-4.1-2.3-7-5.7-7-10.4V5z"/>,
  'user-plus': <><circle cx="9" cy="8" r="3.3"/><path d="M3.5 20c.4-4.3 2.3-6.5 5.5-6.5s5.1 2.2 5.5 6.5M18 8v6M15 11h6"/></>,
  login: <><path d="M14 4h5v16h-5M10 8l4 4-4 4M14 12H3"/></>,
  folder: <path d="M3 6.5h7l2-2h9v14H3z"/>,
  bot: <><rect x="4" y="6" width="16" height="13" rx="3"/><path d="M12 3v3M8 11h.1M16 11h.1M8.5 15h7M2 10v5M22 10v5"/></>,
  wand: <><path d="m4 20 10.5-10.5M13 5l1-2 1 2 2 1-2 1-1 2-1-2-2-1zM18 12l.8-1.6.8 1.6 1.6.8-1.6.8-.8 1.6-.8-1.6-1.6-.8zM5 9l.8-1.6L6.6 9l1.6.8-1.6.8-.8 1.6L5 10.6l-1.6-.8z"/></>,
  lock: <><rect x="4.5" y="10" width="15" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
  crown: <><path d="m3 7 4.5 4L12 4l4.5 7L21 7l-2 11H5zM6 21h12"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M7 2.8v4.5M17 2.8v4.5M3 9h18M7 13h2M11 13h2M15 13h2M7 17h2M11 17h2"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.4 2"/></>,
  city: <><path d="M3.5 21V7h7v14M10.5 21V3h10v18M6.5 10h1M6.5 14h1M6.5 18h1M14 7h1M18 7h1M14 11h1M18 11h1M14 15h1M18 15h1M2 21h20"/></>,
  wallet: <><path d="M4.5 5h13A2.5 2.5 0 0 1 20 7.5v11H4.5A2.5 2.5 0 0 1 2 16V7.5A2.5 2.5 0 0 1 4.5 5Z"/><path d="M15 10h6v5h-6a2.5 2.5 0 0 1 0-5ZM5 5V3.5h12"/></>,
  people: <><circle cx="9" cy="8" r="3"/><path d="M3.5 20c.4-4.2 2.2-6.3 5.5-6.3s5.1 2.1 5.5 6.3M15.5 5.5a3 3 0 0 1 0 5.7M16 14c2.8.3 4.3 2.3 4.5 6"/></>,
  edit: <><path d="m4 20 4.2-1 11-11a2.1 2.1 0 0 0-3-3l-11 11zM14.8 6.4l3 3M4 20h7"/></>,
  more: <><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none"/></>,
  'arrow-right': <path d="M4 12h16M14 6l6 6-6 6"/>,
  check: <path d="m4 12.5 5 5L20 6.5"/>,
  compass: <><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.1 4.9-4.9 2.1 2.1-4.9z"/></>,
  store: <><path d="M4 9v11h16V9M3 9l2-5h14l2 5M3 9c0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0 0 2 3 2 3 0M9 20v-6h6v6"/></>,
  pin: <><path d="M12 21s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12Z"/><circle cx="12" cy="9" r="2.4"/></>,
  gift: <><rect x="3" y="9" width="18" height="12" rx="1.5"/><path d="M2.5 6h19v4h-19zM12 6v15M12 6H8.7C5.8 6 5 2.5 7.5 2.5 9.5 2.5 12 6 12 6Zm0 0h3.3c2.9 0 3.7-3.5 1.2-3.5C14.5 2.5 12 6 12 6Z"/></>,
  photo: <><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8" cy="9" r="1.3"/><path d="m4.5 17 5-5 3.3 3.3 2.1-2.1 4.6 3.8"/></>,
  ticket: <path d="M4 5h16v4a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6zM12 7v2M12 11v2M12 15v2"/>,
  bed: <><path d="M3 20V8M21 20v-7H3M7 13V8h6a3 3 0 0 1 3 3v2M3 17h18"/></>,
  distance: <><path d="M6.2 20.5s3.2-2.8 3.2-6.1a3.2 3.2 0 1 0-6.4 0c0 3.3 3.2 6.1 3.2 6.1Z"/><circle cx="6.2" cy="14.3" r="1"/><path d="M17.8 11.2S21 8.4 21 5.1a3.2 3.2 0 1 0-6.4 0c0 3.3 3.2 6.1 3.2 6.1Z"/><circle cx="17.8" cy="5" r="1"/><path d="M8.7 15.2c4.8-.1 3.9-6.3 7.1-6.5" strokeDasharray="1.3 2"/></>,
  layers: <><path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/></>,
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8z"/>,
  helicopter: transportGlyph('helicopter'),
  motorcycle: transportGlyph('motorcycle'),
  plus: <path d="M12 4v16M4 12h16"/>,
  minus: <path d="M4 12h16"/>,
  maximize: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>,
  minimize: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>,
  locate: <><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></>,
  'chevron-up': <path d="m5 15 7-7 7 7"/>,
  'chevron-left': <path d="m15 5-7 7 7 7"/>,
  'chevron-right': <path d="m9 5 7 7-7 7"/>,
  'arrow-left': <path d="M20 12H4M10 6l-6 6 6 6"/>,
  trash: <><path d="M4 7h16M9 3h6l1 4H8zM6 7l1 14h10l1-14M10 11v6M14 11v6"/></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
  refresh: <><path d="M20 8V3l-2 2a9 9 0 1 0 2.5 9"/><path d="M20 3h-5"/></>,
  undo: <><path d="m9 7-5 5 5 5"/><path d="M4 12h10a6 6 0 0 1 6 6v1"/></>,
  redo: <><path d="m15 7 5 5-5 5"/><path d="M20 12H10a6 6 0 0 0-6 6v1"/></>,
  save: <><path d="M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-7h8v7"/></>,
  eye: <><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.8"/></>,
  'eye-off': <><path d="m4 4 16 16M9.5 6.4A10 10 0 0 1 12 6c6 0 9.5 6 9.5 6a15 15 0 0 1-2.2 3M6.1 7.5A16 16 0 0 0 2.5 12s3.5 6 9.5 6c1 0 1.9-.2 2.7-.5"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.1"/></>,
  alert: <><path d="m12 3 10 18H2zM12 9v5M12 17.5h.1"/></>,
  upload: <><path d="M12 16V4M7 9l5-5 5 5M4 14v6h16v-6"/></>,
  file: <><path d="M5 3h9l5 5v13H5zM14 3v5h5M8 13h8M8 17h6"/></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></>,
  'edit-square': <><path d="M11.5 4.5H6.2a2.2 2.2 0 0 0-2.2 2.2v11.1a2.2 2.2 0 0 0 2.2 2.2h11.1a2.2 2.2 0 0 0 2.2-2.2v-5.3"/><path d="M17.9 3.4a2 2 0 0 1 2.8 2.8l-7.9 7.9-3.7.9.9-3.7z"/></>,
  'share-out': <><path d="M12 14.5V3.5M8 7.4l4-3.9 4 3.9"/><path d="M8.6 10.5H6.4a2 2 0 0 0-2 2v6.1a2 2 0 0 0 2 2h11.2a2 2 0 0 0 2-2v-6.1a2 2 0 0 0-2-2h-2.2"/></>,
  present: <><rect x="3" y="4" width="18" height="12.5" rx="2.2"/><path d="M10.4 7.9v4.7l4-2.35z"/><path d="M12 16.5v3.5M8.5 20.5h7"/></>,
  share: <><circle cx="18" cy="5" r="2.4"/><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="19" r="2.4"/><path d="m8.2 10.9 7.6-4.7M8.2 13.1l7.6 4.7"/></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></>,
  phone: <><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></>,
  external: <><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></>,
  link: <><path d="m9.5 14.5-1 1a4 4 0 1 1-5.7-5.7l3-3a4 4 0 0 1 5.7 0"/><path d="m14.5 9.5 1-1a4 4 0 1 1 5.7 5.7l-3 3a4 4 0 0 1-5.7 0M8.5 15.5l7-7"/></>,
  wifi: <><path d="M3 9c5-4 13-4 18 0M6.5 12.5c3-2.4 8-2.4 11 0M10 16c1.2-.9 2.8-.9 4 0"/><circle cx="12" cy="19" r=".8" fill="currentColor" stroke="none"/></>,
  stop: <><rect x="6" y="6" width="12" height="12" rx="2.2"/></>,
  record: <><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/></>,
  tree: <><path d="M12 3 7 10h3l-5 7h14l-5-7h3zM12 17v4"/></>,
  video: <><rect x="3" y="6" width="12" height="12" rx="2.2"/><path d="m15 10.2 5.2-3v9.6l-5.2-3Z"/></>,
  play: <><circle cx="12" cy="12" r="9"/><path d="M10 8.3v7.4l6.2-3.7z" fill="currentColor" stroke="none"/></>,
  menu: <path d="M4 6.5h16M4 12h10M4 17.5h16"/>,
  receipt: <><path d="M5.5 3h13v18l-2.2-1.4-2.1 1.4-2.2-1.4-2.2 1.4-2.1-1.4-2.2 1.4z"/><path d="M8.5 8h7M8.5 11.5h7M8.5 15h4"/></>,
  list: <path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.1M4 12h.1M4 17.5h.1"/>,
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></>,
  printer: <><path d="M7 8V3.5h10V8M7 17H4.5v-7A2 2 0 0 1 6.5 8h11a2 2 0 0 1 2 2v7H17"/><path d="M7 14h10v6.5H7z"/></>,
  sunrise: <><path d="M3 18h18M6.3 18a5.7 5.7 0 0 1 11.4 0M12 3.5v5M9.5 6 12 3.5 14.5 6M4.2 11.2l1.5 1M19.8 11.2l-1.5 1M3 21.5h18"/></>,
  'moon-stars': <><path d="M18.5 14.8A7.5 7.5 0 0 1 9.2 5.5a7.6 7.6 0 1 0 9.3 9.3Z"/><path d="m17 3 .6 1.4L19 5l-1.4.6L17 7l-.6-1.4L15 5l1.4-.6zM20.5 9l.4.9.9.4-.9.4-.4.9-.4-.9-.9-.4.9-.4z"/></>,
  thermometer: <><path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0Z"/><path d="M12 16.5V9"/></>,
  'arrow-up-right': <path d="M7 17 17 7M8.5 7H17v8.5"/>,
  key: <><circle cx="7.5" cy="15.5" r="4"/><path d="m10.5 12.5 9-9M16 7l3 3M14 9l2 2"/></>,
}

export interface AppIconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: AppIconName
  size?: number | string
  title?: string
}

const AppIcon = forwardRef<SVGSVGElement, AppIconProps>(function AppIcon({ name, size = 20, title, ...props }, ref) {
  return (
    <svg
      ref={ref}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      {...props}
    >
      {title && <title>{title}</title>}
      {glyphs[name]}
    </svg>
  )
})

export default AppIcon

// Sylwetka pojedynczego kontynentu wypełniająca kadr 64×64 — przy 40 px ikony
// wyróżnienie fragmentu miniaturowej mapy świata było nieczytelne (Europa i
// Ameryka Północna wyglądały identycznie). Kontury to uproszczone wieloboki
// wyliczone z punktów geograficznych; każdy rzutowany osobno (x = lon·cos(śr.
// szerokości), y = −lat), więc kontynent nie jest rozciągnięty jak w projekcji
// równoprostokątnej. Antarktyda w projekcji biegunowej — inaczej byłaby paskiem.
const CONTINENT_SHAPES = {
  northAmerica: 'M4.0 15.3 5.5 12.0 10.5 12.0 20.5 12.7 28.0 12.7 38.0 11.4 45.5 10.7 53.0 14.0 56.0 19.2 60.0 24.5 58.0 27.7 54.5 29.1 53.0 31.0 50.0 34.3 47.5 38.2 48.0 42.2 46.0 38.9 43.0 38.9 41.0 39.5 39.5 41.5 39.5 44.8 42.0 46.7 44.0 44.8 45.0 48.1 46.5 52.0 48.5 52.6 46.5 53.3 44.5 50.0 42.0 48.7 40.0 48.1 37.0 46.7 33.0 42.8 31.0 38.2 29.5 37.6 28.0 36.3 27.0 34.3 26.0 32.3 26.0 27.1 23.0 23.2 20.5 20.5 15.5 19.2 12.0 20.5 8.0 22.5 5.5 19.2Z',
  southAmerica: 'M13.4 12.6 18.2 4.0 30.4 4.0 38.5 8.3 43.3 14.3 50.6 16.9 47.4 26.4 40.1 34.2 36.1 41.9 28.8 47.1 26.3 54.0 23.9 60.0 18.2 55.7 19.8 47.1 21.5 38.5 22.3 28.1 18.2 24.7 13.4 17.8Z',
  europe: 'M4.8 44.3 4.8 50.5 7.2 52.9 10.4 51.7 12.0 49.3 14.4 45.6 16.0 44.3 17.6 43.1 19.2 43.1 20.0 45.6 21.6 46.8 24.8 50.5 25.6 48.0 26.4 48.0 24.0 45.6 22.4 41.9 24.8 44.3 27.2 45.6 28.8 50.5 31.2 48.0 32.8 48.0 35.2 46.8 40.8 46.8 44.8 44.3 48.0 43.1 50.4 40.6 53.6 39.4 58.4 33.2 60.0 25.8 60.0 16.0 52.0 13.5 45.6 16.0 38.4 13.5 34.4 11.1 28.0 12.3 23.2 14.7 20.0 19.7 16.0 24.6 18.4 25.8 18.4 30.8 15.2 32.0 13.6 34.5 10.4 38.2 8.8 38.2 11.2 40.6 10.4 44.3Z M8.0 35.7 12.8 34.5 12.0 30.8 10.4 28.3 9.6 25.8 8.0 27.1 9.6 30.8 8.0 33.2Z M4.0 33.2 7.2 33.2 7.2 29.5 4.8 29.5Z',
  africa: 'M5.5 21.4 6.2 16.6 9.4 11.1 14.0 4.8 21.1 4.0 26.5 4.0 34.3 7.9 40.6 8.7 43.7 8.7 46.1 13.5 49.2 21.4 52.3 24.5 58.5 23.7 53.9 29.2 50.7 34.8 50.0 41.1 46.1 49.0 44.5 53.7 39.8 60.0 32.8 60.0 28.1 47.4 25.8 34.0 25.8 30.0 21.1 28.5 12.5 30.0 8.6 26.1Z',
  asia: 'M15.1 19.5 19.4 16.4 27.9 14.3 36.5 14.3 45.0 15.9 53.6 16.4 60.0 18.5 57.9 21.6 55.7 23.7 50.6 25.8 49.3 27.8 47.2 30.4 45.0 33.0 43.8 35.6 41.6 37.7 38.6 41.9 36.5 42.9 36.1 47.1 34.8 49.2 33.9 49.7 32.2 49.2 31.4 47.1 30.5 45.0 29.6 42.9 27.9 42.4 26.7 42.9 25.4 44.0 24.1 46.0 22.8 49.7 21.1 47.1 20.2 43.4 18.5 41.4 16.8 40.8 15.5 40.8 13.8 40.8 14.3 41.9 11.7 45.5 8.7 47.1 7.8 45.0 6.1 42.9 4.4 39.3 4.0 37.7 4.9 35.1 7.0 32.5 8.7 32.0 10.0 30.4 11.7 29.4 13.4 26.8 15.1 22.6Z',
  oceania: 'M4.0 25.5 5.7 36.5 8.3 38.5 12.6 37.5 17.8 35.5 22.1 35.5 24.7 38.5 28.1 41.5 32.4 42.5 35.9 40.5 38.5 35.5 38.5 31.5 35.0 24.5 32.4 22.5 29.0 14.4 26.4 20.5 23.8 15.4 21.2 14.4 18.6 15.4 16.1 17.4 11.8 19.5 6.6 23.5Z M31.6 44.5 34.2 44.5 33.3 46.6 31.6 46.6Z M54.8 44.5 57.4 40.5 60.0 41.5 58.3 44.5Z M50.5 49.6 54.0 48.6 56.6 44.5 53.1 46.6Z',
  antarctica: 'M4.0 45.4 10.3 44.7 17.0 43.9 22.4 42.7 25.0 50.9 32.2 54.5 40.3 53.1 48.9 50.8 55.6 44.6 60.0 35.9 60.0 26.2 56.7 17.0 50.4 9.5 42.2 9.8 35.9 13.8 32.2 17.0 29.8 17.2 25.8 17.2 20.2 16.7 15.0 21.1 12.6 27.6 11.2 32.9 9.9 38.3Z',
} as const

const continentMeta: Record<string, { key: keyof typeof CONTINENT_SHAPES; color: string }> = {
  europa: { key: 'europe', color: '#2C64A8' }, europe: { key: 'europe', color: '#2C64A8' },
  'ameryka polnocna': { key: 'northAmerica', color: '#CF6A2E' }, 'north america': { key: 'northAmerica', color: '#CF6A2E' },
  'ameryka poludniowa': { key: 'southAmerica', color: '#3E8A46' }, 'south america': { key: 'southAmerica', color: '#3E8A46' },
  azja: { key: 'asia', color: '#8A4FB5' }, asia: { key: 'asia', color: '#8A4FB5' },
  afryka: { key: 'africa', color: '#B7791F' }, africa: { key: 'africa', color: '#B7791F' },
  'australia i oceania': { key: 'oceania', color: '#138A83' }, oceania: { key: 'oceania', color: '#138A83' },
  antarktyda: { key: 'antarctica', color: '#5B8DB8' }, antarctica: { key: 'antarctica', color: '#5B8DB8' },
}

export function ContinentIcon({ name, size = 44 }: { name: string; size?: number }) {
  // NFD rozk\u0142ada tylko znaki z diakrytykiem \u0142\u0105cz\u0105cym \u2014 "\u0142" jest osobnym znakiem
  // i bez tej podmiany "Ameryka P\u00f3\u0142nocna" nigdy nie trafia\u0142a w klucz mapy.
  const normalized = name
    .toLocaleLowerCase('pl-PL')
    .replace(/\u0142/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  const meta = continentMeta[normalized]
  // Kraje spoza mapy kontynent\u00f3w l\u0105duj\u0105 w koszyku "Inne" \u2014 dostaj\u0105 globus,
  // a nie sylwetk\u0119 losowego kontynentu.
  const color = meta?.color ?? '#64748B'
  return (
    <span className="continent-mark" style={{ '--continent-color': color } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 64 64" width={size * .84} height={size * .84} aria-hidden="true">
        {meta ? (
          <path
            d={CONTINENT_SHAPES[meta.key]}
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        ) : (
          <g fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
            <circle cx="32" cy="32" r="21" />
            <path d="M11 32h42" />
            <path d="M32 11c6 6 9.5 13 9.5 21S38 47 32 53c-6-6-9.5-13-9.5-21S26 17 32 11Z" />
          </g>
        )}
      </svg>
    </span>
  )
}
