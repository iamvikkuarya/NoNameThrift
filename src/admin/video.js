// What has to happen to a phone's video before it goes on the site. MP4 and MOV files are made of
// boxes (size, four-letter name, contents); the index of the video is the box called moov.
const text = new TextDecoder('latin1')

// a file we can't read through is one we can't clean
const unreadable = () => new Error("That video couldn't be read. Save it as an MP4 and try again.")

async function* boxes(file, from, to) {
  let at = from
  while (at + 8 <= to) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer())
    let size = head.getUint32(0)
    let header = 8
    if (size === 1) {
      size = Number(head.getBigUint64(8))
      header = 16
    } else if (size === 0) size = to - at
    if (size < header || at + size > to) throw unreadable()
    yield { type: text.decode(new Uint8Array(head.buffer, 4, 4)), at, size, header }
    at += size
  }
  // QuickTime may end a list with a few zeroes; anything else left over is something unread
  if (new Uint8Array(await file.slice(at, to).arrayBuffer()).some(Boolean)) throw unreadable()
}

async function child(file, box, type) {
  if (box) for await (const b of boxes(file, box.at + box.header, box.at + box.size)) if (b.type === type) return b
}
const bytesOf = async (file, box) => new DataView(await file.slice(box.at + box.header, box.at + box.size).arrayBuffer())

// Where a track's data lies in the file, as [start, length], worked out from its tables
async function samples(file, mdia) {
  const stbl = await child(file, await child(file, mdia, 'minf'), 'stbl')
  const [stsz, stsc, stco, co64] = await Promise.all(['stsz', 'stsc', 'stco', 'co64'].map((t) => child(file, stbl, t)))
  if (!stsz || !stsc || !(stco || co64)) throw unreadable()
  const sizes = await bytesOf(file, stsz)
  const runs = await bytesOf(file, stsc)
  const places = await bytesOf(file, stco || co64)
  const one = sizes.getUint32(4)
  const count = sizes.getUint32(8)
  const found = []
  let sample = 0
  let run = 0
  for (let chunk = 0; chunk < places.getUint32(4) && sample < count; chunk++) {
    while (run + 1 < runs.getUint32(4) && runs.getUint32(8 + (run + 1) * 12) <= chunk + 1) run++
    let length = 0
    for (let n = runs.getUint32(12 + run * 12); n > 0 && sample < count; n--, sample++) length += one || sizes.getUint32(12 + sample * 4)
    const start = stco ? places.getUint32(8 + chunk * 4) : Number(places.getBigUint64(8 + chunk * 8))
    if (start + length > file.size) throw unreadable()
    found.push([start, length])
  }
  return found
}

// iPhones record HEVC ("High Efficiency") by default, which many phones and computers can't play
export async function isHevc(file) {
  for await (const b of boxes(file, 0, file.size))
    if (b.type === 'moov') return /hvc1|hev1|dvh1|dvhe/.test(text.decode(await file.slice(b.at, b.at + b.size).arrayBuffer()))
  return false
}

// Where it was filmed and on which phone sit in these boxes. Each is blanked into an empty box of
// the same size, so nothing else in the file has to move.
const PRIVATE = ['udta', 'meta', 'uuid']
const HOLDS_BOXES = ['moov', 'trak', 'mdia']
// a phone also records tracks of readings alongside; only picture, sound and clock are kept
const KEPT_TRACKS = ['vide', 'soun', 'tmcd']

function emptyBox(b) {
  const blank = new Uint8Array(b.size)
  const view = new DataView(blank.buffer)
  if (b.header === 16) {
    view.setUint32(0, 1)
    view.setBigUint64(8, BigInt(b.size))
  } else view.setUint32(0, b.size)
  blank.set([102, 114, 101, 101], 4) // "free"
  return [b.at, blank]
}

export async function withoutDetails(file) {
  const edits = [] // [where, what goes there]
  let index = false
  const look = async (from, to) => {
    for await (const b of boxes(file, from, to)) {
      // video in fragments keeps its tables elsewhere, and phones don't record it
      if (b.type === 'moof') throw unreadable()
      if (b.type === 'moov') index = true
      if (b.type === 'trak') {
        const mdia = await child(file, b, 'mdia')
        const hdlr = await child(file, mdia, 'hdlr')
        if (!hdlr) throw unreadable()
        const kind = text.decode(await file.slice(hdlr.at + hdlr.header + 8, hdlr.at + hdlr.header + 12).arrayBuffer())
        if (!KEPT_TRACKS.includes(kind)) {
          // hiding the track isn't enough: what it recorded has to go too
          for (const [start, length] of await samples(file, mdia)) edits.push([start, new Uint8Array(length)])
          edits.push(emptyBox(b))
          continue
        }
      }
      if (PRIVATE.includes(b.type)) edits.push(emptyBox(b))
      else if (HOLDS_BOXES.includes(b.type)) await look(b.at + b.header, b.at + b.size)
    }
  }
  await look(0, file.size)
  if (!index) throw unreadable()
  const parts = []
  let done = 0
  for (const [at, bytes] of edits.sort((a, b) => a[0] - b[0])) {
    if (at < done) throw unreadable()
    parts.push(file.slice(done, at), bytes)
    done = at + bytes.length
  }
  parts.push(file.slice(done))
  return new Blob(parts, { type: file.type })
}
