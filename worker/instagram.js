// The piece's Instagram post. Used by the admin form and the server.

export const BAD_POST = 'Paste the link of an Instagram post, like https://www.instagram.com/p/AbC123/'

// The link in one plain form, '' for none, undefined for anything that isn't a post.
export function readPost(text) {
  const s = String(text ?? '').trim()
  if (!s) return ''
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/(?:(?!share\/)[\w.]+\/)?(p|reel|tv)\/([\w-]+)\/?(?:[?#].*)?$/i)
  return m ? `https://www.instagram.com/${m[1].toLowerCase()}/${m[2]}/` : undefined
}
