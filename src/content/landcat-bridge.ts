// Content script — declared only for the LandCat web origin(s) (see
// manifest.json and `landcatOrigins` in src/lib/config.ts).
//
// Relays the LandCat page's bridge messages to the background and posts the
// reply back (ADR-0012; Firefox has no `externally_connectable` for pages).
// It handles only messages the page posted to itself, from the top frame, on
// a configured origin; the background re-checks the origin and the request.
// It reads nothing from the page and injects nothing into it.

import {readBuildConfig} from '../lib/config'
import {isAllowedBridgeOrigin} from '../lib/landcat/bridge'

export default function initial() {
  if (window.top !== window) return
  const origin = location.origin
  if (!isAllowedBridgeOrigin(origin, readBuildConfig().landcatOrigins)) return

  const onMessage = (event: MessageEvent) => {
    if (event.source !== window || event.origin !== origin) return
    const data = event.data as {source?: unknown; nonce?: unknown} | null
    if (!data || typeof data !== 'object' || data.source !== 'landcat-web' || typeof data.nonce !== 'string') return
    chrome.runtime
      .sendMessage({type: 'landcat:bridge', data})
      .then((reply: unknown) => {
        if (reply && typeof reply === 'object' && (reply as {source?: unknown}).source === 'landcat-extension') window.postMessage(reply, origin)
      })
      .catch(() => {
        /* background unavailable: the page times out and shows "not installed" */
      })
  }
  window.addEventListener('message', onMessage)
  return () => window.removeEventListener('message', onMessage)
}
