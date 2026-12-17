import { AlignCenter, MoveHorizontal, MoveVertical, Upload } from 'lucide-react'
import { useEffect, useId, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  FONT_FILE_ACCEPT,
  addFontFile,
  allFonts,
  fontById,
  subscribeFonts,
  type CaptionFont,
  type CaptionFontGroup,
} from '../render/captionFont'
import { DEFAULT_TEXT_POS, type CaptionKey } from '../render/renderer'
import type { Landing, Settings } from '../types'
import { Button } from './Button'
import styles from './TextInputs.module.css'

type TextSettings = Pick<Settings, 'textLeft' | 'textRight' | 'fontId' | 'textScale' | 'textLeftPos' | 'textRightPos'>

export interface TextInputsProps {
  settings: TextSettings
  disabled: boolean
  onChange(patch: Partial<TextSettings>): void
  /** Status messages, for example when an uploaded font cannot be read. */
  onMessage?(text: string): void
  /** Which line the position sliders move; follows the text last dragged on the preview. */
  line: CaptionKey
  onLine(line: CaptionKey): void
}

const MAX = 40
const GROUPS: CaptionFontGroup[] = ['Your fonts', 'Serif', 'Sans', 'Display', 'Handwriting', 'Monospace', 'System']
const LINES = [
  { key: 'left', label: 'Text 1', text: 'textLeft', pos: 'textLeftPos', placeholder: '2026' },
  { key: 'right', label: 'Text 2', text: 'textRight', pos: 'textRightPos', placeholder: 'Recap' },
] as const

function Slider(props: {
  id: string
  label: string
  icon?: ReactNode
  value: number
  min: number
  max: number
  display: string
  valueText: string
  onChange(v: number): void
}) {
  const fill = ((props.value - props.min) / (props.max - props.min)) * 100
  return (
    <div className={styles.slider}>
      <div className={styles.row}>
        <label htmlFor={props.id} className={styles.sliderLabel}>
          {props.icon}
          {props.label}
        </label>
        <span className={styles.value} aria-hidden="true">
          {props.display}
        </span>
      </div>
      <input
        id={props.id}
        type="range"
        min={props.min}
        max={props.max}
        step={1}
        value={props.value}
        aria-valuetext={props.valueText}
        style={{ '--fill': `${fill}%` } as CSSProperties}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </div>
  )
}

/** Caption text, font, size and position. Text can also be dragged on the preview. */
export function TextInputs({ settings, disabled, onChange, onMessage, line, onLine: setLine }: TextInputsProps) {
  const id = useId()
  const fileRef = useRef<HTMLInputElement>(null)
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  useEffect(() => subscribeFonts(refresh), [])
  const [uploading, setUploading] = useState(false)

  const fonts = allFonts()
  const current = fontById(settings.fontId)
  const active = LINES.find((l) => l.key === line) ?? LINES[0]
  const pos: Landing = settings[active.pos] ?? DEFAULT_TEXT_POS[active.key]
  const hasText = !!(settings.textLeft || settings.textRight)

  async function upload(file: File) {
    setUploading(true)
    try {
      const font: CaptionFont = await addFontFile(file)
      onChange({ fontId: font.id })
      onMessage?.(`Font ${font.label} added.`)
    } catch (err) {
      onMessage?.(err instanceof Error && err.message ? err.message : 'That font file could not be read.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <fieldset className={styles.panel} disabled={disabled}>
      <legend className="visually-hidden">Text on the video</legend>
      <div className={styles.inputs}>
        {LINES.map((l) => (
          <div key={l.key} className={styles.field}>
            <label htmlFor={`${id}-${l.key}`} className={styles.label}>
              {l.label} (optional)
            </label>
            <input
              id={`${id}-${l.key}`}
              className={styles.input}
              style={{ fontFamily: current.family, fontWeight: current.weight }}
              type="text"
              maxLength={MAX}
              value={settings[l.text]}
              autoComplete="off"
              placeholder={l.placeholder}
              onFocus={() => setLine(l.key)}
              onChange={(e) => onChange({ [l.text]: e.target.value })}
            />
          </div>
        ))}
      </div>

      <div className={styles.fontRow}>
        <div className={styles.field}>
          <label htmlFor={`${id}-font`} className={styles.label}>
            Font
          </label>
          <select
            id={`${id}-font`}
            className={styles.select}
            value={current.id}
            onChange={(e) => onChange({ fontId: e.target.value })}
          >
            {GROUPS.map((g) => {
              const list = fonts.filter((f) => f.group === g)
              if (list.length === 0) return null
              return (
                <optgroup key={g} label={g}>
                  {list.map((f) => (
                    <option key={f.id} value={f.id} style={{ fontFamily: f.family, fontWeight: f.weight }}>
                      {f.label}
                    </option>
                  ))}
                </optgroup>
              )
            })}
          </select>
        </div>
        <Button variant="glass" size="sm" className={styles.upload} disabled={disabled || uploading} onClick={() => fileRef.current?.click()}>
          <Upload aria-hidden="true" />
          {uploading ? 'Adding...' : 'Upload font'}
        </Button>
        <input
          ref={fileRef}
          data-testid="font-input"
          className="visually-hidden"
          type="file"
          accept={FONT_FILE_ACCEPT}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void upload(file)
          }}
        />
      </div>

      <Slider
        id={`${id}-size`}
        label="Text size"
        value={Math.round(settings.textScale * 100)}
        min={50}
        max={200}
        display={`${Math.round(settings.textScale * 100)}%`}
        valueText={`${Math.round(settings.textScale * 100)}% of the default size`}
        onChange={(v) => onChange({ textScale: v / 100 })}
      />

      <div className={styles.position} role="group" aria-labelledby={`${id}-pos`}>
        <div className={styles.row}>
          <span id={`${id}-pos`} className={styles.label}>
            Text position
          </span>
          <div className={styles.lines}>
            {LINES.map((l) => (
              <button
                key={l.key}
                type="button"
                className={`${styles.lineButton} ${line === l.key ? styles.lineActive : ''}`}
                aria-pressed={line === l.key}
                onClick={() => setLine(l.key)}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <Slider
          id={`${id}-x`}
          label="Horizontal"
          icon={<MoveHorizontal aria-hidden="true" />}
          value={Math.round(pos.x)}
          min={0}
          max={100}
          display={`${Math.round(pos.x)}%`}
          valueText={`${active.label}, ${Math.round(pos.x)}% from the left`}
          onChange={(x) => onChange({ [active.pos]: { ...pos, x } })}
        />
        <Slider
          id={`${id}-y`}
          label="Vertical"
          icon={<MoveVertical aria-hidden="true" />}
          value={Math.round(pos.y)}
          min={0}
          max={100}
          display={`${Math.round(pos.y)}%`}
          valueText={`${active.label}, ${Math.round(pos.y)}% from the top`}
          onChange={(y) => onChange({ [active.pos]: { ...pos, y } })}
        />
        <div className={styles.row}>
          <p className={styles.note}>{hasText ? 'Or drag the text on the preview.' : 'Type some text to place it.'}</p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onChange({ textLeftPos: { ...DEFAULT_TEXT_POS.left }, textRightPos: { ...DEFAULT_TEXT_POS.right } })}
          >
            <AlignCenter aria-hidden="true" />
            Centre
          </Button>
        </div>
      </div>
    </fieldset>
  )
}
