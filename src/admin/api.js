const KEY = 'nnt-admin-key'
export const getKey = () => localStorage.getItem(KEY)
export const setKey = (k) => (k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY))

async function request(path, opts = {}) {
  let res
  try {
    res = await fetch(`/api/admin/${path}`, { ...opts, redirect: 'manual', headers: { 'x-admin-key': getKey() ?? '', ...opts.headers } })
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.")
  }
  // the email-code session ran out: reloading lets Cloudflare ask for a new code
  if (res.type === 'opaqueredirect') {
    location.reload()
    return new Promise(() => {})
  }
  if (!res.ok) {
    const e = new Error((await res.json().catch(() => null))?.error || `Request failed (${res.status})`)
    e.status = res.status
    if (res.status === 401 && path !== 'pieces') dispatchEvent(new Event('nnt-unauthorised'))
    throw e
  }
  return res
}
const send = (path, method, data) =>
  request(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }).then((r) => r.json())

// fetch can't say how far an upload has got, so this one is by hand. It gives up if nothing
// moves for a minute rather than spinning for ever.
function sendVideo(link, file, onProgress) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest()
    let timer
    let sent = false
    const wait = (ms = 60000) => {
      clearTimeout(timer)
      timer = setTimeout(() => x.abort(), ms)
    }
    const stop = (error) => {
      clearTimeout(timer)
      no(new Error(error))
    }
    x.open('POST', `/api/admin/reels?link=${encodeURIComponent(link)}`)
    x.setRequestHeader('x-admin-key', getKey() ?? '')
    x.setRequestHeader('content-type', file.type || 'video/mp4')
    x.upload.onprogress = (e) => {
      if (!sent) wait()
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    // all sent: the server may still be saving it, so give the answer longer
    x.upload.onload = () => {
      sent = true
      wait(180000)
    }
    x.onload = () => {
      clearTimeout(timer)
      let body
      try {
        body = JSON.parse(x.responseText)
      } catch {
        // an error page rather than our answer
      }
      if (x.status === 200 && body?.id) ok(body)
      else no(new Error(body?.error || `Upload failed (${x.status})`))
    }
    x.onerror = () => stop('The upload was cut off. Check your connection and try again.')
    x.onabort = () => stop(sent ? 'No answer from the server. Check the list below before trying again.' : 'The upload stopped moving. Try again on a better connection.')
    wait()
    x.send(file)
  })
}

export const api = {
  reels: () => request('reels').then((r) => r.json()),
  addReel: sendVideo,
  orderReels: (ids) => send('reels/order', 'POST', { ids }),
  reelPoster: (id, blob) => request(`reels/${id}/poster`, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: blob }),
  removeReel: (id) => request(`reels/${id}`, { method: 'DELETE' }),
  orders: () => request('orders').then((r) => r.json()),
  shipped: (id) => request(`orders/${id}/shipped`, { method: 'POST' }),
  list: () => request('pieces').then((r) => r.json()),
  create: () => request('pieces', { method: 'POST' }).then((r) => r.json()),
  update: (code, fields) => send(`pieces/${code}`, 'PATCH', fields),
  remove: (code) => request(`pieces/${code}`, { method: 'DELETE' }),
  order: (section, codes) => send('order', 'POST', { section, codes }),
  status: (code, data) => send(`pieces/${code}/status`, 'POST', data),
  upload: (code, slot, blob) =>
    request(`pieces/${code}/photos/${slot}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob }).then((r) => r.json()),
  photo: (code, slot, kind) =>
    request(`pieces/${code}/photos/${slot}/${kind}`).then((r) => r.blob(), (e) => {
      if (e.status === 404) return null
      throw e
    }),
  discard: (code, slot) => request(`pieces/${code}/photos/${slot}/cut`, { method: 'DELETE' }),
  put: (code, slot, kind, blob) =>
    request(`pieces/${code}/photos/${slot}/${kind}`, { method: 'PUT', headers: { 'content-type': 'image/png' }, body: blob }).then((r) => r.json()),
}

// phone photos are huge; 1600px is plenty for a 900x1000 cutout. Also bakes in EXIF rotation.
async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    // some Safari versions refuse the option or the format here but can show it in an <img>
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return img
    } catch {
      throw new Error("That file couldn't be read as a photo. Try a JPG or PNG.")
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

export async function shrink(file, max = 1600) {
  const bmp = await decode(file)
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * s)
  c.height = Math.round(bmp.height * s)
  const g = c.getContext('2d')
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  return toBlob(c, 'image/jpeg', 0.88)
}

export const toBlob = (canvas, type = 'image/png', q) =>
  new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't export the photo."))), type, q))
