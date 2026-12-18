import type {Ref} from './ref.js'

export type Tree<N> = {readonly root: N; readonly byKey: Readonly<Record<string, N>>}

export type Hashed = {readonly hash: string}

declare const fingerprint: unique symbol

export type Fingerprint = string & {readonly [fingerprint]: true}

export type Deadline = {readonly ms: number}

export type Answer<A> = {readonly value: A; readonly complete: boolean; readonly pending: readonly Ref[]}
