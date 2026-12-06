export type AddressItem = {
  value: string
  label: string
  group: string
  hint?: string
  keywords?: readonly string[]
  action: () => void
}

export type AddressSource = () => readonly AddressItem[]
