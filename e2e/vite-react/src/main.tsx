import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import {createHashHistory} from '@tanstack/history'
import './index.css'
import App, {type HashRoutes} from './App.tsx'

const hashHistory = createHashHistory()
const seen = {routes: [hashHistory.location.href]}
hashHistory.subscribe(({location}) => {
  seen.routes = [...seen.routes, location.href]
})
const hashRoutes: HashRoutes = {subscribe: (listener) => hashHistory.subscribe(listener), seen: () => seen.routes}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App hashRoutes={hashRoutes} />
  </StrictMode>,
)
