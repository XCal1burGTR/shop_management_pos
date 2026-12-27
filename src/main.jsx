import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { send } from './lib/ipc'

// Errors outside React (event handlers, timers, promises) go to the local problem log.
window.addEventListener('error', (e) => send('log:renderer-error', { message: e.message, stack: e.error?.stack }))
window.addEventListener('unhandledrejection', (e) => send('log:renderer-error', { message: String(e.reason?.message || e.reason), stack: e.reason?.stack }))

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
)
