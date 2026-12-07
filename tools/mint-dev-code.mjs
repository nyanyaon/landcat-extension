#!/usr/bin/env node
// Mint a DEVELOPMENT credit code for builds made with
//   EXTENSION_PUBLIC_ENTITLEMENT=dev-credits EXTENSION_PUBLIC_DEV_CREDIT_SECRET=<secret>
// Usage: pnpm mint-dev-code <amount> [secret]
// Not a billing tool: the secret ships in the extension bundle.
import {webcrypto as crypto} from 'node:crypto'

const amount = Math.max(1, Math.min(99999, Math.trunc(Number(process.argv[2] ?? 10))))
const secret = process.argv[3] ?? process.env.EXTENSION_PUBLIC_DEV_CREDIT_SECRET ?? 'landcat-dev-only'
const nonce = Math.floor(Math.random() * 100000)
const body = String(amount).padStart(5, '0') + String(nonce).padStart(5, '0')
const enc = new TextEncoder()
const key = await crypto.subtle.importKey('raw', enc.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign'])
const b = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)))
const n = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0
const code = (body + String(n % 1000000).padStart(6, '0')).replace(/(\d{4})(?=\d)/g, '$1-')
console.log(code)
