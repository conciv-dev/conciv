import type {Skin} from './skin-contract.js'

const SANS =
  "'Source Sans 3', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
const DISPLAY = "'Archivo', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
const MONO = "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace"

export const concivSkin: Skin = {
  name: 'conciv',
  label: 'Conciv',
  description: 'The default look: warm panels tinted toward the brand crimson, with a crimson accent.',
  pairs: {
    'chat-canvas': {light: '#fffdfd', dark: '#1c1515'},
    'chat-surface': {light: '#fcf6f6', dark: '#1c1515'},
    'chat-raised': {light: 'oklch(0.978 0.006 21.1 / 0.97)', dark: 'oklch(0.205 0.012 21.1 / 0.97)'},
    'chat-sunken': {light: 'oklch(0.25 0.03 21.1 / 0.05)', dark: 'oklch(0 0 0 / 0.35)'},
    'chat-backdrop': {light: 'oklch(0 0 0 / 0.55)', dark: 'oklch(0 0 0 / 0.55)'},
    'chat-text': {light: '#2f1c1b', dark: '#e9dede'},
    'chat-text-secondary': {light: '#624847', dark: '#beacab'},
    'chat-text-muted': {light: '#745d5c', dark: '#a49493'},
    'chat-accent': {light: '#cc1534', dark: '#f66c6f'},
    'chat-danger': {light: '#bd3600', dark: '#f38042'},
    'chat-success': {light: '#077a37', dark: '#6fbf8b'},
    'chat-warn': {light: '#875e00', dark: '#e4b750'},
    'chat-on-color': {light: '#ffffff', dark: '#1c1515'},
    'chat-syntax-function': {light: '#7a4a1f', dark: '#d8b48a'},
    'chat-syntax-constant': {light: '#1f5a85', dark: '#9fb8d0'},
  },
  shadows: {
    'chat-shadow-sm': {geometry: '0 2px 10px', light: 'rgba(15, 18, 24, 0.14)', dark: 'rgba(0, 0, 0, 0.5)'},
    'chat-shadow-lg': {geometry: '0 16px 44px', light: 'rgba(15, 18, 24, 0.18)', dark: 'rgba(0, 0, 0, 0.6)'},
  },
  scalars: {
    'chat-font': SANS,
    'chat-font-display': DISPLAY,
    'chat-mono': MONO,
    'chat-radius-sm': '4px',
    'chat-radius-md': '4px',
    'chat-radius-lg': '11px',
    'chat-radius-chip': '3px',
    'chat-radius-pill': '999px',
    'chat-radius-surface-sm': '4px',
    'chat-radius-surface-md': '8px',
    'chat-radius-surface-lg': '12px',
    'chat-ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
    'chat-ease-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
    'chat-ease-in-out': 'cubic-bezier(0.4, 0, 0.2, 1)',
    'chat-duration-normal': '200ms',
    'chat-duration-slow': '300ms',
    'chat-space': '0.25rem',
  },
}
