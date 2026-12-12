import {configure} from '@testing-library/dom'
import {inject} from 'vitest'

configure({asyncUtilTimeout: inject('concivPollTimeoutMs')})
