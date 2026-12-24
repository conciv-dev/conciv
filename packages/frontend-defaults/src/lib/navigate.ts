import {useRouter, type AnyRouter, type NavigateOptions} from '@tanstack/solid-router'
import type {Log} from 'evlog'
import {useLog} from '@conciv/frontend-plugin-api/host'

export type Navigate = (options: NavigateOptions, plugin?: string) => Promise<boolean>

type Owner = {log: Log; action: string}

function report(owner: Owner): (error: unknown, plugin?: string) => void {
  return (error, plugin) =>
    owner.log.error({message: 'the widget could not reach its address', action: owner.action, plugin, error})
}

export function ownedInvalidate(invalidate: AnyRouter['invalidate'], owner: Owner): () => Promise<void> {
  const failed = report(owner)

  return () => invalidate().catch((error: unknown) => failed(error))
}

export function useWidgetAddress(action: string): {navigate: Navigate; invalidate: () => Promise<void>} {
  const router = useRouter()
  const owner = {log: useLog(), action}
  const failed = report(owner)

  return {
    navigate: (options, plugin) =>
      router.navigate(options).then(
        () => true,
        (error: unknown) => {
          failed(error, plugin)

          return false
        },
      ),
    invalidate: ownedInvalidate(router.invalidate, owner),
  }
}
