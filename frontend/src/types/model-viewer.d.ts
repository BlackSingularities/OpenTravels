import type { CSSProperties } from 'react'

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': {
        src?: string
        alt?: string
        'auto-rotate'?: '' | boolean
        'auto-rotate-delay'?: string
        'rotation-per-second'?: string
        'camera-controls'?: '' | boolean
        'min-camera-orbit'?: string
        'max-camera-orbit'?: string
        'disable-zoom'?: '' | boolean
        'interaction-prompt'?: string
        poster?: string
        loading?: string
        reveal?: string
        style?: CSSProperties
        class?: string
        children?: never
      }
    }
  }
}
