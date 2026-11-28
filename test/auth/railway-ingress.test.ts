import assert from 'node:assert/strict'
import type { IncomingMessage } from 'node:http'
import { test } from 'node:test'
import { requireSecure } from '../../src/domain/installation.ts'
import { connOf } from '../../src/http/conn.ts'
import { railwayIngressHost } from '../../src/http/railway.ts'
import { cookie } from '../../src/http/routes/auth.ts'

const host = 'brain-production.up.railway.app'
const headers = {
  host,
  'x-forwarded-host': host,
  'x-forwarded-proto': 'https',
  'x-real-ip': '203.0.113.8',
  'x-forwarded-for': '198.51.100.5, 198.51.100.6',
}
const options = { trusted: [], localGateways: [], railwayPublicHost: host }
const req = (h: IncomingMessage['headers'], remoteAddress = '100.64.0.5') =>
  ({ socket: { remoteAddress }, headers: h }) as IncomingMessage
const runtime = {
  RSC_BRAIN_RAILWAY_INGRESS: '1',
  RAILWAY_PROJECT_ID: 'project',
  RAILWAY_ENVIRONMENT_ID: 'environment',
  RAILWAY_PUBLIC_DOMAIN: host,
}

test('Railway ingress is never enabled automatically and rejects ambiguous config', () => {
  assert.equal(railwayIngressHost({ ...runtime, RSC_BRAIN_RAILWAY_INGRESS: '' }), undefined)
  assert.equal(railwayIngressHost(runtime), host)
  for (const patch of [
    { RSC_BRAIN_RAILWAY_INGRESS: 'true' },
    { RAILWAY_PROJECT_ID: '' },
    { RAILWAY_ENVIRONMENT_ID: '' },
    { RAILWAY_PUBLIC_DOMAIN: 'attacker.example' },
    { RSC_BRAIN_LOCAL_ONLY: '1' },
    { RSC_BRAIN_TRUSTED_PROXIES: '100.64.0.1' },
    { RSC_BRAIN_COMPANION_TOKEN: 'companion' },
  ])
    assert.throws(() => railwayIngressHost({ ...runtime, ...patch }))
})

test('Railway ingress survives edge rotation, uses X-Real-IP and issues Secure cookies', () => {
  for (const peer of ['100.64.0.5', '100.64.8.42', '::ffff:100.64.0.8']) {
    const conn = connOf(req(headers, peer), options)
    assert.equal(conn.encrypted, true)
    assert.equal(conn.local, false)
    assert.equal(conn.ip, headers['x-real-ip'])
    assert.doesNotThrow(() => requireSecure(conn))
    assert.match(cookie('test-session', conn), /; Secure$/)
  }
})

test('missing, duplicated, malformed or wrong-host ingress headers fail closed', () => {
  for (const patch of [
    { host: 'other.up.railway.app' },
    { 'x-forwarded-host': undefined },
    { 'x-forwarded-host': 'other.up.railway.app' },
    { 'x-forwarded-host': `${host}, evil.example` },
    { 'x-forwarded-proto': 'http' },
    { 'x-forwarded-proto': 'https, http' },
    { 'x-forwarded-proto': ['https', 'https'] },
    { 'x-real-ip': undefined },
    { 'x-real-ip': '203.0.113.8, 198.51.100.1' },
    { 'x-real-ip': 'not-an-ip' },
  ]) {
    const conn = connOf(req({ ...headers, ...patch }, '127.0.0.1'), options)
    assert.equal(conn.encrypted, false)
    assert.equal(conn.local, false)
    assert.throws(() => requireSecure(conn))
  }
})

test('default deployments still ignore forwarding headers from untrusted peers', () => {
  const conn = connOf(req(headers), { trusted: [], localGateways: [] })
  assert.equal(conn.encrypted, false)
  assert.equal(conn.ip, '100.64.0.5')
})

test('environment-local callers can forge the envelope: isolation is the trust boundary', () => {
  // This deliberately documents the deployment assumption, not edge identity.
  // Do not enable this mode in an environment shared with untrusted services.
  assert.equal(connOf(req(headers, '10.0.0.2'), options).encrypted, true)
})
