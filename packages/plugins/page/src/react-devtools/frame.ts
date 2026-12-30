import {createRoot} from 'react-dom/client'
import {createElement, type ReactNode} from 'react'
import {initialize} from 'react-devtools-inline/frontend'
import {FRAME_FAILED, FRAME_READY} from './panel-machine.js'
import {ErrorBoundary, type FallbackProps} from 'react-error-boundary'

const FAILURE = {
  font: '12px/1.5 ui-monospace, monospace',
  padding: '10px',
  borderBottom: '1px solid currentColor',
}

const RETRY = {marginTop: '8px'}

function reason(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

function pageOrigin(pageWindow: Window): string {
  return pageWindow.location.origin
}

function tellPage(failure: string): void {
  const pageWindow = window.parent
  pageWindow.postMessage({event: FRAME_FAILED, payload: failure}, pageOrigin(pageWindow))
}

function Failed({error, resetErrorBoundary}: FallbackProps): ReactNode {
  const failure = reason(error)
  tellPage(failure)
  return createElement(
    'div',
    {style: FAILURE},
    createElement('div', null, 'React DevTools failed while reading this component.'),
    createElement('div', null, failure),
    createElement('button', {type: 'button', style: RETRY, onClick: () => resetErrorBoundary()}, 'Show the tree again'),
  )
}

function start(pageWindow: Window): void {
  document.documentElement.style.height = '100%'
  document.body.style.margin = '0'
  document.body.style.height = '100%'
  const mountPoint = document.createElement('div')
  mountPoint.style.height = '100%'
  document.body.append(mountPoint)
  window.addEventListener('error', (event) => tellPage(reason(event.error ?? event.message)))
  window.addEventListener('unhandledrejection', (event) => tellPage(reason(event.reason)))
  const Devtools = initialize(pageWindow)
  createRoot(mountPoint).render(createElement(ErrorBoundary, {FallbackComponent: Failed}, createElement(Devtools)))
  pageWindow.postMessage({event: FRAME_READY}, pageOrigin(pageWindow))
}

if (window.parent !== window) start(window.parent)
