import {readMessage} from './messages.js'
import {syncRegistrations, writeVariants} from './registration.js'
import {readVariantList, VARIANTS_KEY} from './storage.js'
import type {ExtensionMessage, HealthRecord, Variant} from './types.js'

const HEALTH_PREFIX = 'health:'

async function readVariants(): Promise<Variant[]> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(VARIANTS_KEY)
  return readVariantList(stored[VARIANTS_KEY])
}

async function readHealth(): Promise<HealthRecord[]> {
  const stored: Record<string, HealthRecord> = await chrome.storage.session.get(null)
  return Object.entries(stored)
    .filter(([key]) => key.startsWith(HEALTH_PREFIX))
    .map(([, record]) => record)
}

function isFromExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && sender.origin === new URL(chrome.runtime.getURL('')).origin
}

function isFromContentScript(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && sender.tab !== undefined && !isFromExtensionPage(sender)
}

async function handlePrivileged(message: ExtensionMessage): Promise<unknown> {
  if (message.type === 'health.get') return {ok: true, health: await readHealth()}
  const variants = await readVariants()
  if (message.type === 'variant.put') {
    await writeVariants([...variants.filter((entry) => entry.variantId !== message.variant.variantId), message.variant])
    return {ok: true}
  }
  if (message.type === 'variant.remove') {
    await writeVariants(variants.filter((entry) => entry.variantId !== message.variantId))
    return {ok: true}
  }
  return {ok: false, error: 'not-privileged'}
}

async function handleReport(message: ExtensionMessage, sender: chrome.runtime.MessageSender): Promise<unknown> {
  if (message.type !== 'overlay.applied') return {ok: false, error: 'not-a-report'}
  const tabOrigin = sender.origin ?? ''
  const record: HealthRecord = {...message.report, tabOrigin}
  await chrome.storage.session.set({[`${HEALTH_PREFIX}${tabOrigin}:${message.report.variantId}`]: record})
  return {ok: true}
}

function refuse(error: string): Promise<unknown> {
  return Promise.resolve({ok: false, error})
}

function route(message: ExtensionMessage, sender: chrome.runtime.MessageSender): Promise<unknown> {
  if (message.type === 'overlay.applied') {
    return isFromContentScript(sender) ? handleReport(message, sender) : refuse('forbidden')
  }
  return isFromExtensionPage(sender) ? handlePrivileged(message) : refuse('forbidden')
}

function handleMessage(raw: unknown, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const message = readMessage(raw)
  return message === undefined ? refuse('invalid-message') : route(message, sender)
}

chrome.runtime.onMessage.addListener((raw: unknown, sender, sendResponse) => {
  void handleMessage(raw, sender).then(sendResponse)
  return true
})

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true})
  void readVariants().then(syncRegistrations)
})

chrome.runtime.onStartup.addListener(() => {
  void readVariants().then(syncRegistrations)
})
