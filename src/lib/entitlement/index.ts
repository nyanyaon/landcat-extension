import {readBuildConfig, type BuildConfig} from '../config'
import {createDevCreditsProvider} from './dev-credits'
import {createFreeProvider} from './free'
import {createRemoteProvider} from './remote'
import type {EntitlementProvider} from './types'

export * from './types'

export function createEntitlementProvider(cfg: BuildConfig = readBuildConfig()): EntitlementProvider {
  switch (cfg.entitlementMode) {
    case 'dev-credits':
      return createDevCreditsProvider(cfg.devCreditSecret)
    case 'remote':
      return createRemoteProvider(cfg.entitlementUrl)
    default:
      return createFreeProvider()
  }
}
