import { ShieldCheck } from 'lucide-react'
import { INSTAGRAM_URL } from '../config/site'
import { InstagramIcon } from './InstagramIcon'
import { StatsBadge } from './StatsBadge'
import styles from './Hero.module.css'

export interface HeroProps {
  className?: string
}

/** The page's only h1, the one-line pitch and the creator credit. */
export function Hero({ className }: HeroProps) {
  return (
    <div className={[styles.hero, className].filter(Boolean).join(' ')}>
      <h1 className={styles.title}>
        Instagram Photo <em>Pile Up</em> Trend
      </h1>
      <p className={styles.subtitle}>
        Each photo shrinks into the next until your whole story sits in one frame. Add your photos, pick where each one
        lands, then download a sharp MP4.
      </p>
      <div className={styles.credits}>
        <p className={styles.byline}>
          <a className={styles.credit} href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
            <InstagramIcon />
            Made by James
          </a>
          {/* The separator renders only together with the badge it separates. */}
          <StatsBadge before={<span className={styles.dot} aria-hidden="true" data-separator="" />} />
        </p>
        <p className={styles.privacy}>
          <ShieldCheck aria-hidden="true" />
          Your photos never leave your device.
        </p>
      </div>
    </div>
  )
}
