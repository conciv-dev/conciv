import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import './index.css'
import App from './App.tsx'

document.body.append(
  Object.assign(document.createElement('p'), {
    textContent: '__CONCIV_API_BASE__' in window ? 'conciv ran before this app' : 'this app ran before conciv',
  }),
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
