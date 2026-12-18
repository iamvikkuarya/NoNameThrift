// Whether the last thing the visitor did was on the keyboard. A focus ring is for them only.
let keyboard = false
addEventListener('keydown', () => (keyboard = true), true)
addEventListener('pointerdown', () => (keyboard = false), true)
export const byKeyboard = () => keyboard
