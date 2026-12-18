// What an admin typed in the price box: a whole number, null when empty, undefined when it
// isn't a price. "1,699", "1 699", "Rs. 1699" and "₹1699/-" are all 1699.
export function readPrice(value) {
  const s = String(value ?? '').replace(/rs\.?|inr|₹|\/-|[\s,]/gi, '')
  if (!s) return null
  return /^\d{1,7}$/.test(s) && Number(s) > 0 ? Number(s) : undefined
}
export const BAD_PRICE = 'Price must be a number like 1699.'
