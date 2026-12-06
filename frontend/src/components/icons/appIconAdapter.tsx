import { forwardRef } from 'react'
import AppIcon, { type AppIconName } from './AppIcon'

type IconProps = Omit<React.SVGProps<SVGSVGElement>, 'name'> & {
  size?: number | string
  strokeWidth?: number
  absoluteStrokeWidth?: boolean
}

export type LucideIcon = React.ForwardRefExoticComponent<IconProps & React.RefAttributes<SVGSVGElement>>

const make = (name: AppIconName): LucideIcon => forwardRef<SVGSVGElement, IconProps>(function ProductIcon(
  { size = 20, strokeWidth, absoluteStrokeWidth: _absolute, ...props }, ref,
) {
  return <AppIcon ref={ref} name={name} size={size} strokeWidth={strokeWidth ?? 1.8} {...props} />
})

export const X = make('close'); export const Check = make('check'); export const Plus = make('plus')
export const ChevronDown = make('chevron-down'); export const ChevronUp = make('chevron-up')
export const ChevronLeft = make('chevron-left'); export const ChevronRight = make('chevron-right')
export const ArrowLeft = make('arrow-left'); export const ArrowRight = make('arrow-right'); export const MoveRight = ArrowRight
export const Trash2 = make('trash'); export const Pencil = make('edit'); export const Copy = make('copy')
export const RefreshCw = make('refresh'); export const RotateCcw = make('undo'); export const CircleStop = make('stop'); export const Undo2 = make('undo'); export const Redo2 = make('redo'); export const Save = make('save')
export const Search = make('search'); export const Eye = make('eye'); export const EyeOff = make('eye-off')
export const Globe = make('countries'); export const Globe2 = Globe; export const Map = make('map')
export const Luggage = make('trips')
export const MapPin = make('pin'); export const Pin = make('pin'); export const Compass = make('compass'); export const Navigation = make('compass')
export const MapPinOff = make('pin')
export const Route = make('route'); export const Plane = make('plane'); export const Car = make('car')
export const PlaneTakeoff = Plane; export const PlaneLanding = Plane
export const Train = make('train'); export const TrainFront = Train; export const TrainFrontTunnel = make('metro')
export const Bus = make('bus'); export const BusFront = Bus
export const Ship = make('ferry'); export const ShipWheel = Ship
export const CableCar = make('cable-car'); export const TramFront = make('tram'); export const CarTaxiFront = make('taxi')
export const Bike = make('bicycle'); export const Scooter = make('scooter'); export const Footprints = make('walk')
export const Waypoints = make('mixed'); export const Shuffle = make('mixed'); export const Satellite = make('route')
export const Building = make('city'); export const Building2 = Building; export const Hotel = make('hotel')
export const Bed = make('bed'); export const BedDouble = Bed; export const Landmark = make('city'); export const Store = make('store')
export const Trees = make('tree'); export const AirVent = make('route'); export const WashingMachine = make('settings')
export const Mic = make('mic'); export const Smartphone = make('phone'); export const Radio = make('recorder'); export const MapPinned = make('pin')
export const ExternalLink = make('external')
export const Camera = make('camera'); export const Images = make('gallery'); export const Image = make('photo')
export const ImageOff = make('close'); export const ImagePlus = make('photo'); export const ZoomIn = make('search')
export const Aperture = make('camera'); export const Palette = make('gallery'); export const Crop = make('filter')
export const Calendar = make('calendar'); export const CalendarDays = Calendar; export const Clock = make('clock'); export const Clock3 = Clock
export const Timer = make('clock'); export const Gauge = make('statistics'); export const Ruler = make('distance')
export const Wallet = make('wallet'); export const CreditCard = make('expense'); export const Coins = make('wallet'); export const ReceiptText = make('receipt')
export const Gift = make('gift'); export const Ticket = make('ticket'); export const Bookmark = make('pin')
export const Briefcase = make('folder'); export const Package = make('gift'); export const ShoppingBag = make('store')
export const Star = make('attraction'); export const Trophy = make('crown'); export const Heart = make('attraction')
export const Diamond = make('attraction'); export const Magnet = make('route'); export const Stamp = make('ticket')
export const Shirt = make('gift'); export const Wine = make('food'); export const Tag = make('ticket')
export const Utensils = make('food'); export const UtensilsCrossed = Utensils; export const Music2 = make('attraction')
export const Dumbbell = make('attraction'); export const Backpack = make('folder'); export const CloudRain = make('countries')
export const Users = make('people'); export const UserPlus = make('user-plus'); export const UserCheck = make('people')
export const UserX = make('close'); export const LogIn = make('login'); export const LogOut = make('logout')
export const Shield = make('shield'); export const ShieldCheck = make('shield'); export const Unlock = make('lock')
export const KeyRound = make('lock'); export const UserCog = make('settings')
export const Ban = make('close'); export const CheckCircle = make('check'); export const CheckCircle2 = CheckCircle
export const XCircle = make('close'); export const AlertCircle = make('alert'); export const AlertTriangle = make('alert'); export const TriangleAlert = AlertTriangle
export const Info = make('info'); export const Activity = make('statistics'); export const TrendingUp = make('statistics')
export const BarChart3 = make('statistics'); export const Database = make('layers'); export const HardDrive = make('folder')
export const Folder = make('folder'); export const FolderOpen = Folder; export const FolderTree = Folder
export const Wifi = make('wifi'); export const Share2 = make('share'); export const Link2 = make('link'); export const Unlink = make('close')
export const Mail = make('mail'); export const Send = make('plane'); export const Paperclip = make('link')
export const FileText = make('file'); export const FileUp = make('upload'); export const Upload = make('upload')
export const Clipboard = make('ticket'); export const BookOpen = make('folder'); export const Printer = make('printer')
export const Bot = make('bot'); export const Sparkles = make('wand'); export const Wand2 = make('wand'); export const WandSparkles = Wand2
export const Loader = make('refresh'); export const Loader2 = Loader; export const Settings = make('settings')
export const Moon = make('moon'); export const Sun = make('sun'); export const Cookie = make('gift')
export const Cloud = make('countries'); export const CloudSun = make('sun'); export const CloudLightning = make('wand')
export const Snowflake = make('attraction'); export const Thermometer = make('thermometer'); export const Waves = make('route')
export const LockKeyhole = make('lock'); export const Crown = make('crown'); export const CircleDollarSign = make('wallet')
export const LayoutDashboard = make('dashboard'); export const LayoutGrid = make('grid'); export const Rows3 = make('grid')
export const List = make('list'); export const Table2 = make('list'); export const FolderEdit = make('folder')
export const PanelLeftOpen = make('menu'); export const PanelLeftClose = make('menu'); export const Menu = make('menu')
export const Maximize2 = make('more'); export const Minimize2 = make('more'); export const Square = make('more')
export const CheckSquare = make('check'); export const Calculator = make('statistics'); export const Hash = make('more')
export const Video = make('video'); export const VideoOff = make('close'); export const Play = make('play'); export const PlayCircle = Play; export const Film = Video
export const ClipboardPaste = make('upload'); export const Download = make('save'); export const ArrowLeftRight = make('mixed')
export const Merge = make('layers'); export const CopyPlus = make('copy'); export const Maximize = make('maximize'); export const Minimize = make('minimize')
export const CalendarPlus = make('calendar'); export const Columns3 = make('grid'); export const Replace = make('refresh'); export const WrapText = make('list')

/* Text-formatting glyphs (no product equivalent) — drawn inline in the same stroke style. */
const glyph = (d: string): LucideIcon => forwardRef<SVGSVGElement, IconProps>(function FormatIcon(
  { size = 20, strokeWidth, absoluteStrokeWidth: _absolute, ...props }, ref,
) {
  return <svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth ?? 2}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={d} /></svg>
})
export const Bold = glyph('M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z')
export const Italic = glyph('M10 5h8M6 19h8M14 5l-4 14')
export const Underline = glyph('M7 4v7a5 5 0 0 0 10 0V4M5 20h14')
export const Strikethrough = glyph('M16 6.5C15 5 13.6 4.5 12 4.5c-2.5 0-4 1.3-4 3 0 1.2.7 2.1 2 2.7M4 12h16M8.5 17c.9 1.6 2.3 2.5 4 2.5 2.5 0 4-1.4 4-3.2 0-.8-.3-1.6-1-2.3')
export const ListOrdered = glyph('M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 14.5c0-1 2.5-1 2.5.3 0 1.1-2.5 1.8-2.5 3.2H6')
export const ListChecks = glyph('M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17M11 6h10M11 12h10M11 18h10')
export const AlignLeft = glyph('M4 6h16M4 10h10M4 14h16M4 18h10')
export const AlignCenter = glyph('M4 6h16M7 10h10M4 14h16M7 18h10')
export const AlignRight = glyph('M4 6h16M10 10h10M4 14h16M10 18h10')
export const Heading3 = glyph('M4 5v14M12 5v14M4 12h8M16 7.5c.6-1 1.6-1.5 2.6-1.5 1.3 0 2.4.9 2.4 2.2 0 1.2-1 2-2.3 2 1.4 0 2.5.9 2.5 2.3S20 15 18.6 15c-1.1 0-2-.5-2.6-1.4')
export const Code = glyph('M9 7l-5 5 5 5M15 7l5 5-5 5')
export const RemoveFormatting = glyph('M4 7V5h12v2M10 5l-3 14M5 19h5M15 14l5 5M20 14l-5 5')
export const Baseline = glyph('M5 20h14M7.5 15L12 4l4.5 11M9.2 11h5.6')
export const PaintBucket = glyph('M11 3l8 8-7 7a2 2 0 0 1-2.8 0L4 12.8a2 2 0 0 1 0-2.8zM4.5 11.5h13M20 15s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z')
// Plan document (features/plan)
export const ArrowUp = make('chevron-up'); export const ArrowDown = make('chevron-down'); export const ArrowUpDown = make('clock')
export const CloudOff = make('alert'); export const Crosshair = make('locate'); export const Lightbulb = make('info')
export const ListTodo = make('list'); export const LoaderCircle = make('refresh'); export const Minus = make('minus'); export const Type = make('file')
