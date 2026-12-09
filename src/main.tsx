import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The one typeface, bundled with the site (no request to a font service): see D27.
import '@fontsource-variable/inter-tight'
import './index.css'
import { App } from './ui/App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
