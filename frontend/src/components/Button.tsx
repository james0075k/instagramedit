import { motion, useReducedMotion } from 'motion/react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import styles from './Button.module.css'

type NativeButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  // Motion redefines these handlers with different signatures.
  'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart' | 'onAnimationEnd' | 'onAnimationIteration'
>

interface BaseProps extends NativeButtonProps {
  size?: 'sm' | 'md' | 'lg'
  children?: ReactNode
}

interface TextButtonProps extends BaseProps {
  variant: 'primary' | 'glass' | 'ghost'
}

interface IconButtonProps extends BaseProps {
  variant: 'icon'
  /** Icon-only buttons must carry an accessible name. */
  'aria-label': string
}

export type ButtonProps = TextButtonProps | IconButtonProps

export function Button({ variant, size = 'md', className, type = 'button', disabled, ...rest }: ButtonProps) {
  const reduceMotion = useReducedMotion()
  const classes = [styles.button, styles[variant], styles[size], className].filter(Boolean).join(' ')

  return (
    <motion.button
      {...rest}
      type={type}
      disabled={disabled}
      className={classes}
      whileTap={reduceMotion || disabled ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 600, damping: 32 }}
    />
  )
}
