import { clsx } from 'clsx'

interface BadgeProps {
  children: React.ReactNode
  color?: string
  className?: string
  variant?: 'solid' | 'soft'
}

export default function Badge({ children, color, className, variant = 'soft' }: BadgeProps) {
  return (
    <span
      className={clsx('badge', className)}
      style={color ? {
        backgroundColor: variant === 'soft' ? `${color}20` : color,
        color: variant === 'soft' ? color : '#fff',
      } : undefined}
    >
      {children}
    </span>
  )
}
