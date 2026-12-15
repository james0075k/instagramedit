import type { Variants } from 'motion/react'

const EASE = [0.22, 1, 0.36, 1] as const

/** Parent of the load-in reveal: children enter 60 ms apart. */
export const revealGroup: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
}

/** One revealed block. MotionConfig reducedMotion="user" drops the movement. */
export const revealItem: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
}
