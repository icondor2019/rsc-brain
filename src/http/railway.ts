// Explicit opt-in for Railway's environment trust boundary. Forwarding headers
// are NOT signed: every service in that environment must be trusted and no TCP
// proxy may expose this HTTP listener. Host/header checks are validation, not
// authentication of the edge. See deploy/RAILWAY.md before enabling this mode.
import type { IncomingMessage } from 'node:http'
import { isIP } from 'node:net'
import type { Conn } from './router.ts'

export function railwayIngressHost(env: NodeJS.ProcessEnv): string | undefined {
  const flag = env.RSC_BRAIN_RAILWAY_INGRESS ?? ''
  if (flag === '' || flag === '0') return undefined
  if (flag !== '1') throw new Error('RSC_BRAIN_RAILWAY_INGRESS must be 1 or 0.')
  const host = env.RAILWAY_PUBLIC_DOMAIN ?? ''
  if (
    !env.RAILWAY_PROJECT_ID ||
    !env.RAILWAY_ENVIRONMENT_ID ||
    !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.up\.railway\.app$/.test(host)
  ) {
    throw new Error('Railway ingress needs Railway runtime metadata and a Railway public domain.')
  }
  if (env.RSC_BRAIN_LOCAL_ONLY === '1' || env.RSC_BRAIN_TRUSTED_PROXIES?.trim()) {
    throw new Error('Railway ingress cannot be combined with local-only mode or a proxy IP allowlist.')
  }
  if (env.RSC_BRAIN_COMPANION_TOKEN) {
    throw new Error('Railway ingress does not support companion mode.')
  }
  return host
}

export function railwayConnection(req: IncomingMessage, publicHost: string): Conn | null {
  const h = req.headers
  const host = h.host?.toLowerCase()
  const forwardedHost = h['x-forwarded-host']
  const ip = h['x-real-ip']
  if (
    (host !== publicHost && host !== `${publicHost}:443`) ||
    typeof forwardedHost !== 'string' ||
    (forwardedHost.toLowerCase() !== publicHost && forwardedHost.toLowerCase() !== `${publicHost}:443`) ||
    h['x-forwarded-proto'] !== 'https' ||
    typeof ip !== 'string' ||
    !isIP(ip)
  ) {
    return null
  }
  return {
    encrypted: true,
    local: false,
    ip,
    userAgent: String(h['user-agent'] ?? '').slice(0, 200),
  }
}
