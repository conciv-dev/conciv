import {cn} from 'cn'
import type {ComponentProps} from 'react'
import {useNotebookLayout} from 'fumadocs-ui/layouts/notebook'
import {useSidebar} from '../../../docs-sidebar/base'

export function Header(props: ComponentProps<'header'>) {
  const {
    slots,
    props: {nav},
  } = useNotebookLayout()
  const {open} = useSidebar()

  return (
    <header
      id="nd-subnav"
      {...props}
      className={cn(
        'sticky top-(--fd-docs-row-1) z-10 flex flex-col bg-fd-background/80 backdrop-blur-sm transition-colors [grid-area:header] layout:[--fd-header-height:--spacing(14)]',
        open && 'max-md:z-50',
        props.className,
      )}
    >
      <div className="flex h-14 gap-2 border-b px-4 md:px-6">
        <div className="flex flex-1 items-center">
          {slots.navTitle && <slots.navTitle className="inline-flex items-center gap-2.5 font-semibold" />}
          {nav?.children}
        </div>
        {slots.searchTrigger && (
          <slots.searchTrigger.full
            hideIfDisabled
            className="my-auto w-full max-w-sm rounded-xl ps-2.5 max-md:hidden"
          />
        )}
        <div className="flex flex-1 items-center justify-end md:gap-2">
          <div className="flex items-center md:hidden">
            {slots.searchTrigger && <slots.searchTrigger.sm hideIfDisabled className="p-2" />}
          </div>
          <div className="flex items-center gap-2">{slots.themeSwitch && <slots.themeSwitch />}</div>
        </div>
      </div>
    </header>
  )
}
