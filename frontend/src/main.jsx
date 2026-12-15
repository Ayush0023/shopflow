import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import App from './App.jsx'
import { DEMO } from './lib/api.js'
import { StoreProvider } from './lib/store.jsx'
import './styles.css'

// The click-through preview is a single static file, so it uses #/ links.
const Router = DEMO ? HashRouter : BrowserRouter

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Router>
      <StoreProvider>
        <App />
      </StoreProvider>
    </Router>
  </StrictMode>,
)
