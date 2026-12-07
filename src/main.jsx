import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// ── PWA install support ──────────────────────────────────────────────────
// Chrome fires this only when the app is installable; keep it so the
// Settings page can show a proper "Install App" button.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  window.__ppInstallPrompt = event
  window.dispatchEvent(new Event('pp-install-available'))
})

window.addEventListener('appinstalled', () => {
  window.__ppInstallPrompt = null
  window.dispatchEvent(new Event('pp-install-done'))
})

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL || '/'
    navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .catch(() => {
        // Installability is optional — the app still works without the worker.
      })
  })
}

