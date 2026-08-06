import { Cloud, CloudLightning, CloudRain, CloudSun, Snowflake, Sun, Thermometer, Waves } from 'lucide-react'

const icons = {
  sun: Sun,
  'cloud-sun': CloudSun,
  cloud: Cloud,
  smog: Waves,
  'cloud-rain': CloudRain,
  snowflake: Snowflake,
  'cloud-bolt': CloudLightning,
  temperature: Thermometer,
}

export default function WeatherIcon({ code, size = 16 }: { code?: string; size?: number }) {
  const Icon = icons[code as keyof typeof icons] ?? Thermometer
  return <Icon size={size} aria-hidden="true" />
}
