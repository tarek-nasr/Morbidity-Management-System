import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/synapse-tokens.css'
import './index.css'
import App from './App.tsx'

// The Andalusia Pulse menu is rendered inside App as a drawer toggled from the header.
// Don't also wrap App in <PulseShell>: that adds a second, docked Pulse sidebar that is
// always visible on wide screens and sits underneath the M&M navigation.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
