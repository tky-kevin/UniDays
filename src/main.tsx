import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { Toaster } from './components/ui/sonner'
import { initTheme } from './design-system/theme'
import './index.css'

initTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Toaster
      position="top-right"
      richColors
      closeButton
      offset={{
        top: 'calc(var(--app-header-height) + var(--app-main-padding-top))',
        right: 'calc(max(0px, (100vw - var(--app-main-max-width)) / 2) + var(--app-main-padding-x))',
      }}
      mobileOffset={{
        top: 'calc(var(--app-header-height) + var(--app-main-padding-top))',
        right: 'var(--app-main-padding-x)',
        left: 'var(--app-main-padding-x)',
      }}
    />
  </StrictMode>,
)
