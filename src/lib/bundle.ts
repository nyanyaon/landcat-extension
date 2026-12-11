// JSON export of the script library, for the user's own records.
//
// Format (schemaVersion 2):
//   {format: 'landcat.scripts', schemaVersion: 2, exportedAt: ISO, scripts: Script[]}
//
// Export only. Importing a file was removed in 3.5.0: scripts enter the
// extension only from the paired LandCat account (ADR-0012).

import {CURRENT_SCHEMA} from './storage'
import type {Script} from './types'

export const BUNDLE_FORMAT = 'landcat.scripts'

export type Bundle = {format: typeof BUNDLE_FORMAT; schemaVersion: number; exportedAt: string; scripts: Script[]}

export function createBundle(scripts: Script[]): Bundle {
  return {format: BUNDLE_FORMAT, schemaVersion: CURRENT_SCHEMA, exportedAt: new Date().toISOString(), scripts}
}
