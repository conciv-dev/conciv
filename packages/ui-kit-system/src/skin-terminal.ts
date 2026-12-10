import type {Skin} from './skin-contract.js'

const MONO = "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace"

export const terminalSkin: Skin = {
  name: 'terminal',
  label: 'Terminal',
  description:
    'A monospace-forward look: warm paper on light, near-black on dark, phosphor-green accent, squared corners and flat elevation.',
  pairs: {
    'chat-canvas': {light: '#fbfaf6', dark: '#070908'},
    'chat-surface': {light: '#f4f2ec', dark: '#0e1110'},
    'chat-raised': {light: 'rgba(244, 242, 236, 0.97)', dark: 'rgba(14, 17, 16, 0.97)'},
    'chat-sunken': {light: 'rgba(20, 24, 22, 0.06)', dark: 'rgba(0, 0, 0, 0.45)'},
    'chat-backdrop': {light: 'oklch(0 0 0 / 0.66)', dark: 'oklch(0 0 0 / 0.66)'},
    'chat-text': {light: '#1b201d', dark: '#cfd6d0'},
    'chat-text-secondary': {light: '#4c554f', dark: '#98a39b'},
    'chat-text-muted': {light: '#59635c', dark: '#86918a'},
    'chat-accent': {light: '#0f7a4a', dark: '#5fd39a'},
    'chat-danger': {light: '#b02a1f', dark: '#e0796a'},
    'chat-success': {light: '#0f7a4a', dark: '#5fd39a'},
    'chat-warn': {light: '#8a6300', dark: '#d4ac52'},
    'chat-on-color': {light: '#ffffff', dark: '#04120b'},
    'chat-syntax-function': {light: '#725300', dark: '#d4c27a'},
    'chat-syntax-constant': {light: '#1f5f6b', dark: '#8fc6c0'},
  },
  shadows: {
    'chat-shadow-sm': {geometry: '0 1px 2px', light: 'rgba(20, 24, 22, 0.28)', dark: 'rgba(0, 0, 0, 0.7)'},
    'chat-shadow-lg': {geometry: '0 10px 30px', light: 'rgba(20, 24, 22, 0.24)', dark: 'rgba(0, 0, 0, 0.72)'},
  },
  scalars: {
    'chat-font': MONO,
    'chat-font-display': MONO,
    'chat-mono': MONO,
    'chat-radius-sm': '2px',
    'chat-radius-md': '2px',
    'chat-radius-lg': '3px',
    'chat-radius-chip': '0px',
    'chat-radius-pill': '2px',
    'chat-radius-surface-sm': '0px',
    'chat-radius-surface-md': '2px',
    'chat-radius-surface-lg': '3px',
    'chat-ease': 'cubic-bezier(0.2, 0, 0, 1)',
    'chat-ease-expo': 'cubic-bezier(0.12, 0.9, 0.1, 1)',
    'chat-ease-in-out': 'cubic-bezier(0.4, 0, 0.2, 1)',
    'chat-duration-normal': '200ms',
    'chat-duration-slow': '300ms',
    'chat-space': '0.235rem',
  },
}
