# No Name Thrift: website design (v1)

Status: draft for owner approval. 16 Dec 2026.

## Why

No Name Thrift is an early-stage online thrift store in India, run from Instagram
([@noname.thrift04](https://www.instagram.com/noname.thrift04/)). Bio: "Vintage • Streetwear •
Everyday fits. Limited pieces. No repeats." Free pan-India shipping. Logo: a white hanger and
"NO NAME THRIFT" on a red circle.

The site gives the brand a storefront that feels special to browse: a clothes rail you go
through by hand. Orders stay exactly where they are today, in Instagram DMs, handled manually.
It is still an idea being tried out, so v1 should be small.

## Scope

**In v1**
- One page: the rail, plus a detail view for the selected piece.
- Front photo per piece.
- "DM to order" and "Copy code" on each piece.
- Desktop and phone.

**Not in v1**
- Checkout or payments, carts, accounts.
- Inventory management or an admin page (explicitly deferred by the owner).
- Back photos (coming later; the data is ready for them, see below).

**Anti-goals: it has failed if**
- it stutters on a mid-range Android phone, however good it looks on a laptop;
- someone likes a piece and can't work out how to buy it;
- it looks like a copy of the references. Take the interaction idea only. No Nike marks, no
  copy or assets from the reels (one of them is a paid Shopify section).

## References

- https://www.instagram.com/reel/DgKUavVu6YJ/
- https://www.instagram.com/reel/Dewa29xts5Q/

Both show the same thing: a white, airy page with a horizontal rail across it and many garments
hanging close together. Pointing at a garment turns it round to face you. Clicking it brings it
up large on the left, with name, price, sizes and a dark pill-shaped button on the right.

## Approaches

1. **Front photo, hung at a steep angle, turns to face you. Chosen.** One photo per piece, which
   the owner already takes. A bit less dramatic than the reels.
2. **Side photo on the rail + front photo on hover.** Closest to the reels, but needs a sleeve-on
   photo of every piece. The owner shoots front and back, not side. Not chosen.
3. **Real 3D models.** Unrealistic for one-off thrift pieces and heavy on phones. Rejected.

The owner chose front photos only for now, with back photos added later.

## How it works

```
  NO NAME THRIFT                                    Instagram

                  Limited pieces. No repeats.

  ══╤════╤════╤════╤═════════╤════╤════╤════╤════╤══
    ╱    ╱    ╱    ╱    ┌────┴────┐   ╱    ╱    ╱
   ╱    ╱    ╱    ╱     │  faces  │  ╱    ╱    ╱
  ╱    ╱    ╱    ╱      │   you   │ ╱    ╱    ╱
                        └─────────┘
```

**The rail.** Front photos hang from the rail at a steep angle, overlapping.
- Desktop: hovering a piece swings it round to face you. The rail scrolls sideways when there
  are more pieces than fit.
- Phone: swipe the rail; the piece in the middle faces you.
- Click or tap opens the piece.

**Detail view.**

```
  ┌──────────────────┐   Faded denim jacket    NN-014
  │                  │   ₹899
  │    the piece,    │   Size L · Condition 9/10
  │    full size     │
  │                  │   [ DM to order ]   [ Copy code ]
  └──────────────────┘   Free pan-India shipping
```

- The piece travels from its place on the rail into the large view, and back on close.
- **DM to order** opens `https://ig.me/m/noname.thrift04` in a new tab. Must be tested on phone
  and desktop.
- Instagram links can't pre-fill a message, which is why **Copy code** exists: the buyer pastes
  the code so the owner knows which piece they mean.

**Motion feel.** Springs, not linear easing. A piece swings slightly past centre and settles,
like a real hanger. Neighbours sway a little as you swipe past. Visitors with "reduce motion"
turned on get simple fades.

## Look

Following the references: white or near-white, lots of space, the clothes provide the colour.
Brand red from the logo as the single accent. Dark pill buttons. All copy is original.

## Products

All pieces live in one data file in the project. Per piece:

| Field | Example | Notes |
|---|---|---|
| code | `NN-014` | unique |
| name | Faded denim jacket | |
| price | 899 | INR, shown as ₹899 |
| size | L | free text |
| condition | 9/10 | |
| front | photo path | required |
| back | photo path or empty | later: when filled, a flip button appears on that piece and it turns round to show the back. The flip itself is not built in v1 |
| sold | false | `true` hides the piece from the rail |

## Photos and logo

- No photos or logo file have been provided yet. v1 is built with placeholder garments and
  placeholder details, clearly fake, and a text wordmark for the logo until the file arrives.
- When real photos arrive, the builder removes the backgrounds and compresses them (WebP, about
  150 KB each). Output goes in a separate folder; the owner's originals are never modified.
- **Main risk:** photos taken on a bed, floor or busy background may not cut out cleanly. Test on
  the first 8-10 real photos. If the cutouts look bad, the fallback is to hang each photo
  uncropped as a card from the same rail; the interaction doesn't change.

## How it gets made

- React + Vite + Tailwind + Motion (formerly Framer Motion). Lenis only if the page grows long
  enough to need smooth scrolling. Agreed with the owner.
- Static site, no backend. Hosted free on Cloudflare Pages (Vercel's free plan doesn't allow
  commercial sites); custom domain can come later.
- v1 finishes as a preview for the owner. It doesn't go public or into the Instagram bio until
  real pieces and photos are in, so nobody DMs about clothes that don't exist.
- Until inventory management is built, new pieces and sold pieces are updated by asking Claude
  to edit the data file.
- Sonnet 5.5 writes the code. Opus 5.5 reviews and optimises it.

## Calls made while writing this (owner can change any)

- One page only. No About, reviews or sold wall in v1.
- Sold pieces are hidden.
- Code format `NN-014`, condition as a score out of 10.
- Cloudflare Pages for hosting.
- Private preview first, public once real photos are in.
- Stock updates go through Claude for now.

## Left to the builder

Component structure, exact angles, spacing and spring values, typeface, placeholder art, image
tooling, and how the rail behaves with very few pieces.
