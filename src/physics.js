// Every hanger is a damped pendulum, pivoting where its hook rests on the rod.
// Angles in degrees (CSS sense: positive = clockwise = hem to the left), time in seconds.
export const PHYS = {
  period: 1.0, // seconds per full swing (sets the stiffness)
  periodSpread: 0.16, // each hanger is up to +-8% off that, so they don't move in lockstep
  damping: 2.0, // decay rate, 1/s. Higher settles sooner
  maxAngle: 7, // soft limit, degrees
  // the jacket facing you calms down once it has faced you for a moment
  holdDelay: 0.18, // s before it starts
  holdRamp: 0.3, // s to reach the values below
  holdDamping: 6,
  holdMaxAngle: 2.2,
  // cursor brushing through the jackets
  brush: 22, // deg/s of kick per px/ms of cursor speed
  brushDeadZone: 0.12, // px/ms; slower than this does nothing
  brushMax: 65, // deg/s, cap for a single pass
  // jackets sliding aside for the one that turns, and sliding back
  push: 0.3, // deg/s of kick per px the hook is moved
  pushFalloff: 0.75, // extra loss per jacket further down the line
  ripple: 0.06, // s for the knock to travel one jacket along
  turn: 16, // deg/s as a jacket turns to face you
  land: 24, // deg/s as a jacket is hung back up from the detail view
  swiped: 70, // deg/s on arriving back by an iPhone swipe, where the sway is the only animation
  // the page being scrolled up or down
  scroll: 9, // deg/s of kick per px/ms of scroll speed
  scrollDeadZone: 0.15, // px/ms; slower than this does nothing
  scrollMax: 20, // deg/s, cap for a single kick
  scrollEvery: 450, // ms between kicks, so a long scroll doesn't wind them up
}

const STEP = 1 / 240
const MAX_DT = 1 / 30 // a stalled or hidden tab resumes where it left off instead of jumping

// One simulation and one rAF loop for the whole rail. It writes into motion values,
// so nothing re-renders, and it stops requesting frames once everything is at rest.
export function createSim() {
  const bodies = new Map() // index -> { mv, a, v, k, held, pinned }
  let queue = [] // kicks still travelling down the line: { i, v, wait }
  let raf = 0
  let last = null
  let facing = null
  let enabled = true

  const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

  function frame(now) {
    raf = 0
    let dt = last == null ? 1 / 60 : Math.min(MAX_DT, Math.max(0, (now - last) / 1000))
    last = now
    if (queue.length) {
      for (const q of queue) {
        q.wait -= dt
        const b = bodies.get(q.i)
        if (q.wait <= 0 && b && !b.pinned) b.v += q.v
      }
      queue = queue.filter((q) => q.wait > 0)
    }
    let busy = queue.length > 0
    const steps = Math.ceil(dt / STEP)
    const h = steps ? dt / steps : 0
    for (const [i, b] of bodies) {
      if (b.pinned) continue
      b.held = i === facing ? b.held + dt : Math.max(0, Math.min(b.held, PHYS.holdDelay + PHYS.holdRamp) - dt)
      if (b.a === 0 && b.v === 0) continue
      const calm = smooth((b.held - PHYS.holdDelay) / PHYS.holdRamp)
      const c = 2 * (PHYS.damping + (PHYS.holdDamping - PHYS.damping) * calm)
      for (let s = 0; s < steps; s++) {
        b.v += (-b.k * b.a - c * b.v) * h
        b.a += b.v * h
      }
      if (Math.abs(b.a) < 0.02 && Math.abs(b.v) < 0.25) b.a = b.v = 0
      else busy = true
      const max = PHYS.maxAngle + (PHYS.holdMaxAngle - PHYS.maxAngle) * calm
      b.mv.set(max * Math.tanh(b.a / max))
    }
    if (busy) raf = requestAnimationFrame(frame)
    else last = null
  }

  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame)
  }
  const still = (b) => {
    b.a = b.v = 0
    b.mv.set(0)
  }

  return {
    attach(i, mv) {
      const off = ((i * 0.618034) % 1) - 0.5
      const w = (2 * Math.PI) / (PHYS.period * (1 + PHYS.periodSpread * off))
      const b = { mv, a: 0, v: 0, k: w * w, held: 0, pinned: false }
      bodies.set(i, b)
      return () => {
        if (bodies.get(i) === b) bodies.delete(i)
      }
    },
    kick(i, v, wait = 0) {
      const b = bodies.get(i)
      if (!enabled || !b || b.pinned || !v) return
      if (wait > 0) queue.push({ i, v, wait })
      else b.v += v
      wake()
    },
    pin(i, on) {
      const b = bodies.get(i)
      if (!b) return
      b.pinned = on
      if (on) still(b)
    },
    face(i) {
      facing = i
    },
    // lets the jacket facing you swing freely for a moment before it is calmed again
    loosen(i) {
      const b = bodies.get(i)
      if (b) b.held = -1
    },
    enable(on) {
      enabled = on
      if (on) return
      queue = []
      bodies.forEach(still)
    },
    stop() {
      cancelAnimationFrame(raf)
      raf = 0
      last = null
      queue = []
    },
  }
}

// pieces closed by a swipe, for the rail to give a bigger sway as they hang back up
export const swipedHome = new Set()
