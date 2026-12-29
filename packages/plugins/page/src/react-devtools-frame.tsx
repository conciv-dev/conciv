import {createElement, type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {ErrorBoundary, type FallbackProps} from 'react-error-boundary'
import {initialize} from 'react-devtools-inline/frontend'

const FAILED = 'conciv-devtools-frame-failed'

const BOX = {
  font: '12px/1.5 ui-monospace, monospace',
  padding: '10px',
  color: 'var(--color-error-text)',
  background: 'var(--color-error-background)',
  borderBottom: '1px solid var(--color-error-border)',
}

function reason(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

function tellParent(failure: string): void {
  window.parent.postMessage({event: FAILED, payload: failure}, '*')
}

function Failed({error, resetErrorBoundary}: FallbackProps): ReactNode {
  const failure = reason(error)
  tellParent(failure)
  return createElement(
    'div',
    {style: BOX},
    createElement('div', null, 'React DevTools failed while reading this component.'),
    createElement('div', null, failure),
    createElement(
      'button',
      {type: 'button', onClick: () => resetErrorBoundary(), style: {marginTop: '8px'}},
      'Show the tree again',
    ),
  )
}

const parent = window.parent

if (parent !== window) {
  document.body.style.margin = '0'
  document.body.style.height = '100%'
  document.documentElement.style.height = '100%'
  const mountPoint = document.createElement('div')
  mountPoint.style.height = '100%'
  document.body.append(mountPoint)
  window.addEventListener('error', (event) => tellParent(reason(event.error ?? event.message)))
  window.addEventListener('unhandledrejection', (event) => tellParent(reason(event.reason)))
  const Devtools = initialize(parent)
  createRoot(mountPoint).render(createElement(ErrorBoundary, {FallbackComponent: Failed}, createElement(Devtools)))
  parent.postMessage({event: 'conciv-devtools-frame-ready', payload: null}, '*')
}
