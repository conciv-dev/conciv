import type {Capture} from './schema.js'

export type SensitiveReason = NonNullable<Capture['sensitive']>[number]['reason']

const OPAQUE_INPUT_TYPES = ['checkbox', 'radio', 'submit', 'button', 'reset', 'image', 'file', 'range', 'color']
const CARD_NAME = /card|cc-?num|cvv|cvc|ccv/i
const OTP_NAME = /otp|2fa|totp|one.?time|verification.?code|security.?code/i
const AMOUNT_NAME = /^(?:amount|total|price|subtotal|grand.?total)$/i
const PAYMENT_FRAME =
  /stripe|paypal|braintree|adyen|checkout\.com|squareup|authorize\.net|klarna|recurly|paddle|payment/i

function hasValue(element: Element): element is Element & {value: string} {
  return 'value' in element && typeof element.value === 'string'
}

function isSelectedOption(option: Element): boolean {
  return 'selected' in option && option.selected === true
}

export function isElement(node: Node): node is Element {
  return node.nodeType === 1
}

export function inputType(element: Element): string {
  return (element.getAttribute('type') ?? 'text').toLowerCase()
}

export function isHiddenInput(element: Element): boolean {
  return element.localName === 'input' && inputType(element) === 'hidden'
}

export function isEditableHost(element: Element): boolean {
  const attribute = element.getAttribute('contenteditable')
  return attribute !== null && attribute.toLowerCase() !== 'false'
}

export function isFieldElement(element: Element): boolean {
  return ['input', 'textarea', 'select'].includes(element.localName) || isEditableHost(element)
}

function nonBlank(values: string[]): string[] {
  return values.filter((value) => value.trim() !== '')
}

function readInputValues(element: Element): string[] {
  if (OPAQUE_INPUT_TYPES.includes(inputType(element))) return []
  const live = hasValue(element) ? element.value : ''
  return nonBlank([live !== '' ? live : (element.getAttribute('value') ?? '')])
}

function readSelectValues(element: Element): string[] {
  return nonBlank(
    Array.from(element.querySelectorAll('option'))
      .filter(isSelectedOption)
      .flatMap((option) => (hasValue(option) ? [option.value] : [])),
  )
}

const FIELD_READERS: Record<string, (element: Element) => string[]> = {
  input: readInputValues,
  select: readSelectValues,
  textarea: (element) => nonBlank([hasValue(element) ? element.value : (element.textContent ?? '')]),
}

export function readFieldValues(element: Element): string[] {
  const reader = FIELD_READERS[element.localName]
  if (reader !== undefined) return reader(element)
  return isEditableHost(element) ? nonBlank([element.textContent ?? '']) : []
}

function fieldHint(element: Element): string {
  return [element.getAttribute('name'), element.id, element.getAttribute('aria-label')].join(' ')
}

function frameReasons(element: Element): SensitiveReason[] {
  if (element.localName !== 'iframe') return []
  const hint = [element.getAttribute('src'), element.getAttribute('name'), element.getAttribute('title')].join(' ')
  return PAYMENT_FRAME.test(hint) ? ['payment-frame'] : []
}

function alertReasons(element: Element): SensitiveReason[] {
  const role = element.getAttribute('role')
  const alerting = role === 'alert' || role === 'alertdialog' || element.getAttribute('aria-live') === 'assertive'
  return alerting ? ['alert'] : []
}

function fieldReasons(element: Element): SensitiveReason[] {
  if (!['input', 'select', 'textarea'].includes(element.localName)) return []
  const autocomplete = (element.getAttribute('autocomplete') ?? '').toLowerCase()
  const hint = fieldHint(element)
  const checks: [boolean, SensitiveReason][] = [
    [element.localName === 'input' && inputType(element) === 'password', 'password'],
    [autocomplete.startsWith('cc-') || CARD_NAME.test(hint), 'cc'],
    [autocomplete === 'one-time-code' || OTP_NAME.test(hint), 'otp'],
    [autocomplete === 'transaction-amount' || AMOUNT_NAME.test(element.getAttribute('name') ?? ''), 'amount'],
  ]
  return checks.flatMap(([matched, reason]) => (matched ? [reason] : []))
}

export function sensitiveReasons(element: Element): SensitiveReason[] {
  return [...alertReasons(element), ...frameReasons(element), ...fieldReasons(element)]
}
