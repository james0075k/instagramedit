import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { Download, Monitor, Moon, Sun } from 'lucide-react'
import type { Ref } from 'react'
import { useTheme, type ThemeChoice } from '../theme/useTheme'
import { Button } from './Button'
import { useMotionExit, useMotionInitial } from './motionAvailability'
import styles from './TopBar.module.css'

export interface TopBarProps {
  onDownload(): void
  downloadDisabled: boolean
  downloadBusy?: boolean
  downloadLabel: string
  /** False on phones, where the dock carries the Download button. */
  showDownload?: boolean
  downloadRef?: Ref<HTMLButtonElement>
}

const NEXT_CHOICE: Record<ThemeChoice, ThemeChoice> = {
  light: 'dark',
  dark: 'system',
  system: 'light',
}

const THEME_ICON = { light: Sun, dark: Moon, system: Monitor } as const

export function TopBar({
  onDownload,
  downloadDisabled,
  downloadBusy,
  downloadLabel,
  showDownload = true,
  downloadRef,
}: TopBarProps) {
  const { choice, setChoice } = useTheme()
  const reduceMotion = useReducedMotion()
  const iconInitial = useMotionInitial(reduceMotion ? false : { opacity: 0, rotate: -45, scale: 0.7 })
  const iconExit = useMotionExit(reduceMotion ? undefined : { opacity: 0, rotate: 45, scale: 0.7 })
  const next = NEXT_CHOICE[choice]
  const Icon = THEME_ICON[choice]

  return (
    <header className={`${styles.bar} glass`}>
      <p className={styles.wordmark}>
        Photo <em>Pile</em> Up
      </p>
      <div className={styles.actions}>
        <Button
          variant="icon"
          aria-label={`Theme: ${choice}. Switch to ${next} theme`}
          title={`Theme: ${choice}`}
          onClick={() => setChoice(next)}
        >
          <AnimatePresence mode="wait" initial={false}>
            <m.span
              key={choice}
              className={styles.themeIcon}
              initial={iconInitial}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={iconExit}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              <Icon aria-hidden="true" />
            </m.span>
          </AnimatePresence>
        </Button>
        {showDownload && (
          <Button
            ref={downloadRef}
            variant="primary"
            onClick={onDownload}
            disabled={downloadDisabled}
            aria-busy={downloadBusy || undefined}
          >
            <Download aria-hidden="true" />
            {downloadLabel}
          </Button>
        )}
      </div>
    </header>
  )
}
