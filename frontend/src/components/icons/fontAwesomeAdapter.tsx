import { forwardRef } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import * as solid from '@fortawesome/free-solid-svg-icons'

type IconProps = React.SVGProps<SVGSVGElement> & {
  size?: number | string
  strokeWidth?: number
  absoluteStrokeWidth?: boolean
}
export type LucideIcon = React.ForwardRefExoticComponent<IconProps & React.RefAttributes<SVGSVGElement>>

const make = (...names: string[]): LucideIcon => forwardRef<SVGSVGElement, IconProps>(function AppFontAwesomeIcon(
  { size, strokeWidth: _strokeWidth, absoluteStrokeWidth: _absolute, ...props }, ref,
) {
  const icon = names.map(name => (solid as any)[name]).find(Boolean) || solid.faCircle
  const px = typeof size === 'number' ? `${size}px` : size
  return <FontAwesomeIcon ref={ref as any} icon={icon} {...props as any} style={{ width: px, height: px, ...props.style }} />
})

export const X = make('faXmark'); export const Check = make('faCheck'); export const Plus = make('faPlus')
export const ChevronDown = make('faChevronDown'); export const ChevronUp = make('faChevronUp')
export const ChevronLeft = make('faChevronLeft'); export const ChevronRight = make('faChevronRight')
export const ArrowLeft = make('faArrowLeft'); export const ArrowRight = make('faArrowRight'); export const MoveRight = ArrowRight
export const Trash2 = make('faTrash'); export const Pencil = make('faPen'); export const Copy = make('faCopy')
export const RefreshCw = make('faRotate'); export const Undo2 = make('faRotateLeft'); export const Save = make('faFloppyDisk')
export const Redo2 = make('faRotateRight')
export const Search = make('faMagnifyingGlass'); export const Eye = make('faEye'); export const EyeOff = make('faEyeSlash')
export const Globe = make('faGlobe'); export const Globe2 = Globe; export const Map = make('faMap')
export const MapPin = make('faLocationDot'); export const Pin = make('faThumbtack'); export const Compass = make('faCompass'); export const Navigation = make('faLocationArrow')
export const Route = make('faRoute'); export const Plane = make('faPlane'); export const Car = make('faCar')
export const Train = make('faTrain'); export const Bus = make('faBus'); export const Ship = make('faShip')
export const Bike = make('faBicycle'); export const Footprints = make('faPersonWalking'); export const Satellite = make('faSatellite')
export const Building = make('faBuilding'); export const Building2 = Building; export const Hotel = make('faHotel')
export const Bed = make('faBed'); export const BedDouble = Bed; export const Landmark = make('faLandmark'); export const Store = make('faStore')
export const Trees = make('faTree'); export const AirVent = make('faWind'); export const WashingMachine = make('faSoap')
export const Camera = make('faCamera'); export const Images = make('faImages'); export const Image = make('faImage')
export const ImageOff = make('faImage'); export const ImagePlus = make('faImage'); export const ZoomIn = make('faMagnifyingGlassPlus')
export const Aperture = make('faCameraRetro'); export const Palette = make('faPalette'); export const Crop = make('faCropSimple')
export const Calendar = make('faCalendar'); export const CalendarDays = make('faCalendarDays'); export const Clock = make('faClock'); export const Clock3 = Clock
export const Timer = make('faStopwatch'); export const Gauge = make('faGaugeHigh'); export const Ruler = make('faRuler')
export const Wallet = make('faWallet'); export const CreditCard = make('faCreditCard'); export const Coins = make('faCoins'); export const ReceiptText = make('faReceipt')
export const Gift = make('faGift'); export const Ticket = make('faTicket'); export const Bookmark = make('faBookmark')
export const Briefcase = make('faBriefcase'); export const Package = make('faBox'); export const ShoppingBag = make('faBagShopping')
export const Star = make('faStar'); export const Trophy = make('faTrophy'); export const Heart = make('faHeart')
export const Diamond = make('faGem'); export const Magnet = make('faMagnet'); export const Stamp = make('faStamp')
export const Shirt = make('faShirt'); export const Wine = make('faWineGlass'); export const Tag = make('faTag')
export const Utensils = make('faUtensils'); export const UtensilsCrossed = Utensils; export const Music2 = make('faMusic')
export const Dumbbell = make('faDumbbell'); export const Backpack = make('faSuitcase'); export const CloudRain = make('faCloudRain')
export const Users = make('faUsers'); export const UserPlus = make('faUserPlus'); export const UserCheck = make('faUserCheck')
export const UserX = make('faUserXmark'); export const LogIn = make('faRightToBracket'); export const LogOut = make('faRightFromBracket')
export const Shield = make('faShieldHalved'); export const ShieldCheck = make('faShield'); export const Unlock = make('faLockOpen')
export const Ban = make('faBan'); export const CheckCircle = make('faCircleCheck'); export const CheckCircle2 = CheckCircle
export const XCircle = make('faCircleXmark'); export const AlertCircle = make('faCircleExclamation'); export const AlertTriangle = make('faTriangleExclamation')
export const TriangleAlert = AlertTriangle
export const Info = make('faCircleInfo'); export const Activity = make('faWaveSquare'); export const TrendingUp = make('faArrowTrendUp')
export const BarChart3 = make('faChartColumn'); export const Database = make('faDatabase'); export const HardDrive = make('faHardDrive')
export const Wifi = make('faWifi'); export const Share2 = make('faShareNodes'); export const Link2 = make('faLink'); export const Unlink = make('faLinkSlash')
export const Mail = make('faEnvelope'); export const Send = make('faPaperPlane'); export const Paperclip = make('faPaperclip')
export const FileText = make('faFileLines'); export const FileUp = make('faFileArrowUp'); export const Upload = make('faUpload')
export const Clipboard = make('faClipboard'); export const BookOpen = make('faBookOpen'); export const Printer = make('faPrint')
export const Bot = make('faRobot'); export const Sparkles = make('faWandMagicSparkles'); export const Wand2 = make('faWandMagicSparkles'); export const WandSparkles = Wand2
export const Loader = make('faSpinner'); export const Loader2 = Loader; export const Settings = make('faGear')
export const Moon = make('faMoon'); export const Sun = make('faSun'); export const Cookie = make('faCookieBite')
export const Cloud = make('faCloud'); export const CloudSun = make('faCloudSun'); export const CloudLightning = make('faCloudBolt')
export const Snowflake = make('faSnowflake'); export const Thermometer = make('faTemperatureHalf'); export const Waves = make('faSmog')
export const LockKeyhole = make('faLock'); export const Crown = make('faCrown'); export const CircleDollarSign = make('faCircleDollarToSlot')
export const LayoutDashboard = make('faTableColumns'); export const LayoutGrid = make('faTableCellsLarge'); export const Rows3 = make('faBars')
export const List = make('faList'); export const Table2 = make('faTable'); export const FolderEdit = make('faFolderOpen')
export const PanelLeftOpen = make('faBars'); export const PanelLeftClose = make('faBars')
export const Maximize2 = make('faExpand'); export const Minimize2 = make('faCompress'); export const Square = make('faSquare')
export const CheckSquare = make('faSquareCheck'); export const Calculator = make('faCalculator'); export const Hash = make('faHashtag')
