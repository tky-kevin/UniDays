import type { Transition, Variants } from "framer-motion"

/* ------------------------------------------------------------------
   Shared easing curves & durations — mirror tokens.css
   ------------------------------------------------------------------ */
export const easeOut = [0.22, 1, 0.36, 1] as const
export const easeInOut = [0.65, 0, 0.35, 1] as const
export const easeSpring = [0.34, 1.56, 0.64, 1] as const

export const transitions = {
  fast: { duration: 0.16, ease: easeOut },
  base: { duration: 0.28, ease: easeOut },
  slow: { duration: 0.5, ease: easeOut },
  draw: { duration: 0.9, ease: easeInOut },
  spring: { type: "spring", stiffness: 380, damping: 28 },
  springSoft: { type: "spring", stiffness: 220, damping: 26 },
  springBouncy: { type: "spring", stiffness: 320, damping: 26 },
} satisfies Record<string, Transition>

/* ------------------------------------------------------------------
   Entrance / exit variants
   ------------------------------------------------------------------ */
export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: transitions.base },
  exit: { opacity: 0, transition: transitions.fast },
}

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: transitions.base },
  exit: { opacity: 0, y: -10, transition: transitions.fast },
}

export const fadeDown: Variants = {
  hidden: { opacity: 0, y: -14 },
  show: { opacity: 1, y: 0, transition: transitions.base },
  exit: { opacity: 0, y: -10, transition: transitions.fast },
}

export const slideInRight: Variants = {
  hidden: { opacity: 0, x: 28 },
  show: { opacity: 1, x: 0, transition: transitions.base },
  exit: { opacity: 0, x: 20, transition: transitions.fast },
}

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.94 },
  show: { opacity: 1, scale: 1, transition: transitions.springSoft },
  exit: { opacity: 0, scale: 0.96, transition: transitions.fast },
}

export const popIn: Variants = {
  hidden: { opacity: 0, scale: 0.8, y: 8 },
  show: { opacity: 1, scale: 1, y: 0, transition: transitions.springBouncy },
  exit: { opacity: 0, scale: 0.9, transition: transitions.fast },
}

// 與 Demo 相同的柔和進場：淡入＋輕微上移＋模糊消退。
// 固定 nav 已移到殼層、不在這個容器內，所以 filter 不會影響它的定位。
export const tabPanel: Variants = {
  hidden: { opacity: 0, y: 12, filter: "blur(4px)" },
  show: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.34, ease: easeOut },
  },
  exit: { opacity: 0, y: -8, filter: "blur(4px)", transition: { duration: 0.16 } },
}

/* ------------------------------------------------------------------
   Stagger helpers — list entrances & filter changes
   ------------------------------------------------------------------ */
export const staggerContainer = (
  stagger = 0.06,
  delay = 0
): Variants => ({
  hidden: {},
  show: {
    transition: { staggerChildren: stagger, delayChildren: delay },
  },
  exit: {
    transition: { staggerChildren: 0.03, staggerDirection: -1 },
  },
})

export const staggerItem: Variants = {
  hidden: { opacity: 0, y: 10, scale: 0.99 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: transitions.base,
  },
  exit: { opacity: 0, y: -8, scale: 0.98, transition: transitions.fast },
}

export const staggerRow: Variants = {
  hidden: { opacity: 0, x: -12 },
  show: { opacity: 1, x: 0, transition: transitions.base },
  exit: { opacity: 0, x: 12, transition: transitions.fast },
}

/* ------------------------------------------------------------------
   Data visualization helpers
   ------------------------------------------------------------------ */
export const chartReveal: Variants = {
  hidden: { opacity: 0, y: 20, scale: 0.985 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.55, ease: easeOut },
  },
}

export const ringReveal = (delay = 0): Variants => ({
  hidden: { opacity: 0, scale: 0.9 },
  show: {
    opacity: 1,
    scale: 1,
    transition: { ...transitions.springSoft, delay },
  },
})

/* ------------------------------------------------------------------
   Interaction presets — hover / tap feedback
   ------------------------------------------------------------------ */
export const pressable = {
  whileHover: { y: -1 },
  whileTap: { y: 0 },
  transition: transitions.base,
} as const

export const cardHover = {
  whileHover: { y: -2 },
  whileTap: { y: 0 },
  transition: transitions.base,
} as const

export const iconHover = {
  whileHover: { scale: 1.06, rotate: -2 },
  whileTap: { scale: 0.96 },
  transition: transitions.springSoft,
} as const
