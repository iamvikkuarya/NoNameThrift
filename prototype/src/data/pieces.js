// Every piece on the rail lives here. All details are fake and every piece
// reuses the same jacket photos until real stock is shot.
//   back: null  -> no "turn round" button on that piece
//   hero: true  -> hangs on the rail (aim for 5-10), in the order listed here
//   sold: true  -> hidden from the rail
//   side: null  -> no side photo; the piece hangs front-on at rest
//   closeup: null -> no fabric close-up on the piece page
//   about, fabric, fits, flaws: rows on the piece page; leave one null to hide it
const front = 'pieces/jacket-front.webp'
const back = 'pieces/jacket-back.webp'
const side = 'pieces/jacket-side.webp'
const closeup = 'pieces/jacket-closeup.webp'

const piece = (n, name, price, size, condition, extra = {}) => ({
  code: `NN-${String(n).padStart(3, '0')}`,
  name,
  price,
  size,
  condition,
  front,
  back,
  side,
  closeup,
  about: 'Boxy utility jacket with two big flap pockets and a soft lined collar.',
  fabric: 'Waxed cotton',
  fits: 'Chest 23 in · length 25 in',
  flaws: 'Light creasing and some wear on the cuffs. Nothing torn, all buttons there.',
  sold: false,
  hero: false,
  ...extra,
})

export const pieces = [
  piece(14, 'Night shift utility jacket', 1299, 'L', '9/10', { hero: true }),
  piece(15, 'Coal dust field jacket', 1150, 'M', '8/10'),
  piece(16, 'Last train bomber', 1450, 'XL', '9/10', { hero: true }),
  piece(17, 'Soot wax jacket', 999, 'M', '7/10', { hero: true, back: null }),
  piece(18, 'Back alley biker', 1699, 'L', '10/10', { hero: true }),
  piece(19, 'Ink pocket overshirt', 849, 'S', '8/10'),
  piece(20, 'Signal box work coat', 1550, 'XL', '8/10', { hero: true }),
  piece(21, 'Static crop jacket', 1099, 'S', '9/10'),
  piece(22, 'Basement gig jacket', 899, 'M', '7/10'),
  piece(23, 'Tarmac cargo jacket', 1250, 'L', '9/10', { back: null }),
  piece(24, 'Graphite shell', 799, 'M', '6/10', { sold: true }),
  piece(25, 'Dockyard jacket', 1350, 'XXL', '8/10', { hero: true }),
  piece(26, 'Low battery parka', 1599, 'L', '9/10', { hero: true }),
  piece(27, 'Second show jacket', 949, 'S', '8/10'),
  piece(28, 'Roadie flight jacket', 1399, 'M', '10/10', { hero: true }),
  piece(29, 'Late checkout jacket', 1049, 'L', '7/10', { back: null }),
  piece(30, 'Oil slick trucker', 1199, 'XL', '9/10'),
  piece(31, 'Cassette jacket', 879, 'M', '8/10'),
  piece(32, 'Power cut jacket', 1275, 'L', '9/10'),
]
