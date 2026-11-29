import * as Base from '../../../docs-sidebar/base'
import {cn} from 'cn'
import type {ComponentProps} from 'react'
import {cva} from 'class-variance-authority'
import {createPageTreeRenderer, type SidebarPageTreeComponents} from '../../../docs-sidebar/page-tree'
import {createLinkItemRenderer} from '../../../docs-sidebar/link-item'
import {useNotebookLayout} from 'fumadocs-ui/layouts/notebook'

const itemVariants = cva(
  'relative flex flex-row items-center gap-2 rounded-lg p-2 text-start text-fd-muted-foreground wrap-anywhere [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        link: 'py-1.5 transition-colors hover:transition-none data-[active=false]:hover:text-fd-foreground data-[active=true]:font-medium data-[active=true]:text-fd-primary data-[active=true]:hover:transition-colors max-md:py-0.75',
        button: 'py-1.5 transition-colors hover:text-fd-foreground hover:transition-none max-md:py-0.75',
      },
      icon: {
        true: 'gap-2.5 py-1 max-md:py-0.75',
      },
      highlight: {
        true: "data-[active=true]:before:content-[''] data-[active=true]:before:bg-fd-primary data-[active=true]:before:absolute data-[active=true]:before:w-px data-[active=true]:before:inset-y-2.5 data-[active=true]:before:inset-s-2.5",
      },
    },
  },
)

function getItemOffset(depth: number) {
  return `calc(${2 + 3 * depth} * var(--spacing))`
}

export type SidebarProps = {
  components?: Partial<SidebarPageTreeComponents>
}

function SidebarContent({children}: ComponentProps<'aside'>) {
  return (
    <Base.SidebarContent>
      <div
        data-sidebar-placeholder=""
        className="sticky top-(--fd-docs-row-2) z-20 h-[calc(var(--fd-docs-height)-var(--fd-docs-row-2))] [grid-area:sidebar] pointer-events-none *:pointer-events-auto md:layout:[--fd-sidebar-width:268px] max-md:hidden"
      >
        <aside
          id="nd-sidebar"
          className="absolute inset-s-0 inset-y-0 flex w-full flex-col items-end border-e text-sm duration-250 *:w-(--fd-sidebar-width)"
        >
          {children}
        </aside>
      </div>
    </Base.SidebarContent>
  )
}

function SidebarDrawer({children, className, ...props}: ComponentProps<typeof Base.SidebarDrawerContent>) {
  return (
    <>
      <Base.SidebarDrawerOverlay className="fixed z-40 inset-0 bg-fd-background/60 data-[state=open]:animate-fd-fade-in data-[state=closed]:animate-fd-fade-out" />
      <Base.SidebarDrawerContent
        className={cn(
          'fixed text-[0.9375rem] flex flex-col border-e inset-s-0 top-(--fd-docs-row-2) bottom-0 w-3/5 min-w-64 max-w-80 pb-[max(--spacing(4),env(safe-area-inset-bottom))] z-40 bg-fd-background [--fd-sidebar-drawer-offset:-100%] data-[state=open]:animate-fd-sidebar-in data-[state=closed]:animate-fd-sidebar-out',
          className,
        )}
        {...props}
      >
        {children}
      </Base.SidebarDrawerContent>
    </>
  )
}

function SidebarFolder(props: ComponentProps<typeof Base.SidebarFolder>) {
  return <Base.SidebarFolder {...props} />
}

function SidebarSeparator({className, style, children, ...props}: ComponentProps<'p'>) {
  const depth = Base.useFolderDepth()

  return (
    <Base.SidebarSeparator
      className={cn(
        'inline-flex items-center gap-2 mb-1.5 px-2 mt-6 empty:mb-0 [&_svg]:size-4 [&_svg]:shrink-0',
        depth === 0 && 'first:mt-0',
        className,
      )}
      style={{
        paddingInlineStart: getItemOffset(depth),
        ...style,
      }}
      {...props}
    >
      {children}
    </Base.SidebarSeparator>
  )
}

function SidebarItem({className, style, children, ...props}: ComponentProps<typeof Base.SidebarItem>) {
  const depth = Base.useFolderDepth()

  return (
    <Base.SidebarItem
      className={cn(itemVariants({variant: 'link', icon: Boolean(props.icon), highlight: depth >= 1}), className)}
      style={{
        paddingInlineStart: getItemOffset(depth),
        ...style,
      }}
      {...props}
    >
      {children}
    </Base.SidebarItem>
  )
}

function SidebarFolderTrigger({className, style, ...props}: ComponentProps<typeof Base.SidebarFolderTrigger>) {
  const {depth, collapsible} = Base.useFolder()

  return (
    <Base.SidebarFolderTrigger
      className={cn(itemVariants({variant: collapsible ? 'button' : null}), 'w-full', className)}
      style={{
        paddingInlineStart: getItemOffset(depth - 1),
        ...style,
      }}
      {...props}
    >
      {props.children}
    </Base.SidebarFolderTrigger>
  )
}

function SidebarFolderLink({className, style, ...props}: ComponentProps<typeof Base.SidebarFolderLink>) {
  const depth = Base.useFolderDepth()

  return (
    <Base.SidebarFolderLink
      className={cn(itemVariants({variant: 'link', highlight: depth > 1}), 'w-full', className)}
      style={{
        paddingInlineStart: getItemOffset(depth - 1),
        ...style,
      }}
      {...props}
    >
      {props.children}
    </Base.SidebarFolderLink>
  )
}

function SidebarFolderContent({className, children, ...props}: ComponentProps<typeof Base.SidebarFolderContent>) {
  const depth = Base.useFolderDepth()

  return (
    <Base.SidebarFolderContent
      className={cn(
        'relative',
        depth === 1 &&
          "before:content-[''] before:absolute before:w-px before:inset-y-1 before:bg-fd-border before:inset-s-2.5",
        className,
      )}
      {...props}
    >
      <div className="flex flex-col gap-0.5 pt-0.5">{children}</div>
    </Base.SidebarFolderContent>
  )
}

const SidebarPageTree = createPageTreeRenderer({
  SidebarFolder,
  SidebarFolderContent,
  SidebarFolderLink,
  SidebarFolderTrigger,
  SidebarItem,
  SidebarSeparator,
})

const SidebarLinkItem = createLinkItemRenderer({
  SidebarFolder,
  SidebarFolderContent,
  SidebarFolderLink,
  SidebarFolderTrigger,
  SidebarItem,
})

export function Sidebar({components}: SidebarProps) {
  const {menuItems} = useNotebookLayout()

  const viewport = (
    <Base.SidebarViewport>
      {menuItems
        .filter((item) => item.type !== 'icon')
        .map((item, index, all) => (
          <SidebarLinkItem key={index} item={item} className={cn('lg:hidden', index === all.length - 1 && 'mb-3')} />
        ))}
      <SidebarPageTree {...components} />
    </Base.SidebarViewport>
  )

  return (
    <>
      <SidebarContent>{viewport}</SidebarContent>
      <SidebarDrawer>{viewport}</SidebarDrawer>
    </>
  )
}
