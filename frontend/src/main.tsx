import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import AuthCallback from './features/auth/AuthCallback'
import './index.css'
import { installDialogExit } from './lib/dialogExit'

installDialogExit()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* Google sign-in popup lands here; it never needs the full app. */}
    {window.location.pathname === '/auth/callback' ? <AuthCallback /> : <App />}
  </React.StrictMode>,
)
