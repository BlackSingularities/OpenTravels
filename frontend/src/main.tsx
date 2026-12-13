import './features/tour/boot'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles'
import App from './App.tsx'
import { installWheelToHorizontal } from './utils/wheelToHorizontal'

installWheelToHorizontal()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
