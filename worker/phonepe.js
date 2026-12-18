// PhonePe Standard Checkout (v2). Amounts are in paise.
const HOSTS = {
  production: { auth: 'https://api.phonepe.com/apis/identity-manager', pg: 'https://api.phonepe.com/apis/pg' },
  sandbox: { auth: 'https://api-preprod.phonepe.com/apis/pg-sandbox', pg: 'https://api-preprod.phonepe.com/apis/pg-sandbox' },
}
const hosts = (env) => (env.PHONEPE_ENV === 'production' ? HOSTS.production : HOSTS.sandbox)

export const configured = (env) => !!(env.PHONEPE_CLIENT_ID && env.PHONEPE_CLIENT_SECRET)

let cached // { key, value, until }

async function token(env) {
  const key = `${env.PHONEPE_ENV}:${env.PHONEPE_CLIENT_ID}`
  if (cached?.key === key && Date.now() < cached.until) return cached.value
  const res = await fetch(`${hosts(env).auth}/v1/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.PHONEPE_CLIENT_ID,
      client_secret: env.PHONEPE_CLIENT_SECRET,
      client_version: env.PHONEPE_CLIENT_VERSION || '1',
      grant_type: 'client_credentials',
    }),
    signal: AbortSignal.timeout(10000),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) throw Object.assign(new Error(`PhonePe token ${res.status}`), { status: res.status })
  // renew a few minutes early
  cached = { key, value: data.access_token, until: data.expires_at ? data.expires_at * 1000 - 180000 : Date.now() + 300000 }
  return cached.value
}

async function call(env, path, body) {
  const res = await fetch(`${hosts(env).pg}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', authorization: `O-Bearer ${await token(env)}` },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  })
  if (res.status === 401) cached = undefined
  if (!res.ok) throw Object.assign(new Error(`PhonePe ${path.split('/')[2]} ${res.status}`), { status: res.status })
  return res.json()
}

export async function createPayment(env, { id, amount, redirectUrl, seconds, message }) {
  const data = await call(env, '/checkout/v2/pay', {
    merchantOrderId: id,
    amount,
    expireAfter: seconds,
    paymentFlow: { type: 'PG_CHECKOUT', message, merchantUrls: { redirectUrl } },
  })
  if (!data.redirectUrl) throw new Error('PhonePe sent no payment page')
  return data.redirectUrl
}

export const paymentStatus = (env, id) => call(env, `/checkout/v2/order/${encodeURIComponent(id)}/status`)
