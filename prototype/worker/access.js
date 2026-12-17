// Cloudflare Access login (email code). Active when TEAM_DOMAIN and POLICY_AUD are set;
// Access signs a token for each logged-in admin and we check that signature here.
let keys = new Map()
let fetchedAt = 0

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const decode = (s) => JSON.parse(new TextDecoder().decode(bytes(s)))

async function keyFor(kid, team) {
  // refetch for an unknown kid (Access rotates keys), but not on every bogus token
  if (!keys.has(kid) && Date.now() - fetchedAt > 60e3) {
    const res = await fetch(`${team}/cdn-cgi/access/certs`)
    if (!res.ok) throw new Error(`Access certs: ${res.status}`)
    const next = new Map()
    for (const jwk of (await res.json()).keys) {
      next.set(jwk.kid, await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']))
    }
    keys = next
    fetchedAt = Date.now()
  }
  return keys.get(kid)
}

export async function accessAllows(request, env) {
  // the header is added on protected paths; the cookie covers ?preview= on the public API
  const token =
    request.headers.get('cf-access-jwt-assertion') ||
    request.headers.get('cookie')?.match(/(?:^|;\s*)CF_Authorization=([^;]+)/)?.[1]
  if (!token) return false
  try {
    const [head, body, sig] = token.split('.')
    const { alg, kid } = decode(head)
    if (alg !== 'RS256') return false
    const team = env.TEAM_DOMAIN.replace(/\/+$/, '')
    const key = await keyFor(kid, team)
    if (!key || !(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(sig), new TextEncoder().encode(`${head}.${body}`)))) return false
    const claims = decode(body)
    return claims.iss === team && [claims.aud].flat().includes(env.POLICY_AUD) && claims.exp > Date.now() / 1000
  } catch (e) {
    console.error(e)
    return false
  }
}
