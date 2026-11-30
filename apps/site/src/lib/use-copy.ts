import {useMutation} from '@tanstack/react-query'
import {useRef} from 'react'

const SETTLED_FOR_MS = 1_600

async function writeClipboard(text: string | Promise<string>): Promise<void> {
  await navigator.clipboard.writeText(await text)
}

export function useCopy() {
  const settledTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const {mutate, reset, status} = useMutation({mutationFn: writeClipboard})
  const copy = (text: string | Promise<string>) => {
    clearTimeout(settledTimer.current)
    mutate(text, {onSettled: () => (settledTimer.current = setTimeout(reset, SETTLED_FOR_MS))})
  }
  return {copy, status}
}
