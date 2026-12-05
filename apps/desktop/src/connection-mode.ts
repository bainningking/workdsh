import { createHash } from 'node:crypto'

export type DesktopConnection =
  | { mode: 'personal' }
  | { mode: 'enterprise', portalOrigin: string, organizationId?: string, principalId?: string }

/** Private IPv4 ranges an on-premises deployment may use without TLS. */
function isPrivateIPv4(hostname: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname)
  if (!match) return false
  const octets = match.slice(1).map(Number)
  if (octets.some(octet => octet > 255)) return false
  const [a, b] = octets as [number, number, number, number]
  return a === 10 || a === 127
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
}

/** Backend configuration is independent of the local official Host address. */
export function enterpriseConnection(value: string): DesktopConnection & { mode: 'enterprise' } {
  const url = new URL(value)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (loopback || isPrivateIPv4(url.hostname)))) {
    throw new Error('企业地址必须使用 HTTPS；仅本机测试允许 HTTP')
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('请输入企业后台地址，不包含账号、令牌或页面路径')
  }
  return { mode: 'enterprise', portalOrigin: url.origin }
}

/** Ephemeral enterprise browser state is separate from the existing personal session. */
export function connectionPartition(connection: DesktopConnection): string | undefined {
  if (connection.mode === 'personal') return undefined
  const origin = enterpriseConnection(connection.portalOrigin).portalOrigin
  return `sfwork-enterprise-${enterpriseNamespace(origin, connection.organizationId ?? '', connection.principalId ?? '')}`
}

export function enterpriseNamespace(origin: string, organizationId: string, principalId: string): string {
  return createHash('sha256').update(JSON.stringify([enterpriseConnection(origin).portalOrigin, organizationId, principalId])).digest('hex')
}
