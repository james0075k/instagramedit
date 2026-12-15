import { createContext, useContext } from 'react'

/** False once the animation engine failed to load: every `m` element must then render in its final, visible state. */
export const MotionAvailableContext = createContext(true)

export const useMotionAvailable = (): boolean => useContext(MotionAvailableContext)

/** The one place `initial` goes through: returns false (render in the animate state) when motion is unavailable. */
export function useMotionInitial<T>(initial: T): T | false {
  return useMotionAvailable() ? initial : false
}

/** Exit animations never finish without the engine and would keep elements mounted, so they are dropped. */
export function useMotionExit<T>(exit: T): T | undefined {
  return useMotionAvailable() ? exit : undefined
}
