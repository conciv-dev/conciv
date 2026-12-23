import {useState, useSyncExternalStore} from 'react'
import {readPhoneQuery, subscribeToPhoneQuery} from './viewport-probe'
import {readHookAtLoad} from './react-probe'

function Plant({name}: {name: string}) {
  return <h2>Featured plant: {name}</h2>
}

function App() {
  const [count, setCount] = useState(0)
  const phone = useSyncExternalStore(subscribeToPhoneQuery, readPhoneQuery)

  return (
    <section id="center">
      <h1>Get started</h1>
      <button type="button" onClick={() => setCount((count) => count + 1)}>
        Count is {count}
      </button>
      <output name="phone">Page media query: {phone}</output>
      <output name="react-hook">React devtools hook at load: {readHookAtLoad()}</output>
      <Plant name="Fern" />
    </section>
  )
}

export default App
