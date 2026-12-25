import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import './index.css'
import App from './App.tsx'

declare global {
  interface Window {
    __REACT_DEVTOOLS_GLOBAL_HOOK__?: {_instrumentationSource?: string}
  }
}

const reactBridge = window.__REACT_DEVTOOLS_GLOBAL_HOOK__?._instrumentationSource ?? ''

document.body.append(
  Object.assign(document.createElement('p'), {
    textContent: '__CONCIV_API_BASE__' in window ? 'conciv ran before this app' : 'this app ran before conciv',
  }),
  Object.assign(document.createElement('p'), {
    textContent: reactBridge.startsWith('bippy')
      ? 'the react bridge was installed by bippy'
      : 'the react bridge was not installed before this app',
  }),
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
