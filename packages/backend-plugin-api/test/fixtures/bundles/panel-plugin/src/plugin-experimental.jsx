export default function Panel() {
  return <button onClick={() => void import('./lazy-panel.jsx')}>Open the panel</button>
}
