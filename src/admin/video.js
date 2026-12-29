// What has to happen to a phone's video before it goes on the site. MP4 and MOV files are made of
// boxes (size, four-letter name, contents); the index of the video is the box called moov.
const text = new TextDecoder('latin1')

async function* boxes(file, from, to) {
  for (let at = from; at + 8 <= to; ) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer())
    let size = head.getUint32(0)
    let header = 8
    if (size === 1) {
      size = Number(head.getBigUint64(8))
      header = 16
    } else if (size === 0) size = to - at
    if (size < header || at + size > to) return
    yield { type: text.decode(new Uint8Array(head.buffer, 4, 4)), at, size, header }
    at += size
  }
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

export async function withoutDetails(file) {
  const found = []
  let index = false
  const look = async (from, to) => {
    for await (const b of boxes(file, from, to)) {
      if (b.type === 'moov') index = true
      if (PRIVATE.includes(b.type)) found.push(b)
      else if (HOLDS_BOXES.includes(b.type)) await look(b.at + b.header, b.at + b.size)
    }
  }
  await look(0, file.size)
  // a file we can't read is one we can't clean
  if (!index) throw new Error("That video couldn't be read. Save it as an MP4 and try again.")
  const parts = []
  let done = 0
  for (const b of found) {
    const blank = new Uint8Array(b.size)
    const view = new DataView(blank.buffer)
    if (b.header === 16) {
      view.setUint32(0, 1)
      view.setBigUint64(8, BigInt(b.size))
    } else view.setUint32(0, b.size)
    blank.set([102, 114, 101, 101], 4) // "free"
    parts.push(file.slice(done, b.at), blank)
    done = b.at + b.size
  }
  parts.push(file.slice(done))
  return new Blob(parts, { type: file.type })
}
