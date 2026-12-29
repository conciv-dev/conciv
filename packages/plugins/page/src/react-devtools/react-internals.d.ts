declare module 'react' {
  // oxlint-disable-next-line no-underscore-dangle -- react's own export name, which @types/react does not declare
  export const __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: {
    readonly A: {getCacheForType<T>(resourceType: () => T): T} | null
  }
}

export {}
