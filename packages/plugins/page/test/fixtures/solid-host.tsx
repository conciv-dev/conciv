import {createStore} from 'solid-js/store'
import {render} from '@solidjs/testing-library'
import {createSignal, For, Show} from 'solid-js'

function Row(props: {label: string}) {
  return <li>{props.label}</li>
}

function RowList(props: {labels: readonly string[]}) {
  return (
    <ul>
      <For each={props.labels}>{(label) => <Row label={label} />}</For>
    </ul>
  )
}

function Panel(props: {labels: readonly string[]}) {
  const [count, setCount] = createSignal(0)
  const [heading] = createStore({text: 'Panel'})
  return (
    <section>
      <h1>{heading.text}</h1>
      <button type="button" onClick={() => setCount(count() + 1)}>
        Count is {count()}
      </button>
      <RowList labels={props.labels} />
    </section>
  )
}

function Note(props: {text: string}) {
  return (
    <Show when={props.text !== ''}>
      <p>{props.text}</p>
    </Show>
  )
}

function Pair() {
  return (
    <>
      <p>first of the pair</p>
      <p>second of the pair</p>
    </>
  )
}

function App(props: {labels: readonly string[]}) {
  return (
    <section>
      <Panel labels={props.labels} />
      <Note text="a note beside the panel" />
      <footer>rendered by App itself</footer>
      <Pair />
    </section>
  )
}

export function mountSolidHost(el: HTMLElement, labels: readonly string[] = ['alpha', 'beta']): () => void {
  return render(() => <App labels={labels} />, {container: el}).unmount
}
