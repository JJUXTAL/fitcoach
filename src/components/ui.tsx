import { useEffect, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes } from 'react'
import { X, ChevronLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Page({ title, back, action, children }: { title: string; back?: boolean; action?: ReactNode; children: ReactNode }) {
  const nav = useNavigate()
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-safe">
      <header className="flex items-end justify-between gap-3 pb-4 pt-2">
        <div className="flex min-w-0 items-center gap-1">
          {back && (
            <button onClick={() => nav(-1)} className="-ml-2 rounded-full p-1 text-accent" aria-label="Zurück">
              <ChevronLeft size={28} />
            </button>
          )}
          <h1 className="truncate text-[28px] font-bold tracking-tight">{title}</h1>
        </div>
        {action}
      </header>
      <div className="space-y-4">{children}</div>
    </div>
  )
}

export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div
      onClick={onClick}
      className={cx('rounded-2xl bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]', onClick && 'cursor-pointer active:opacity-80', className)}
    >
      {children}
    </div>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1 pt-2">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink3">{children}</h2>
      {action}
    </div>
  )
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg' }
export function Button({ variant = 'primary', size = 'md', className, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.98] disabled:opacity-40',
        size === 'sm' && 'px-3 py-1.5 text-sm',
        size === 'md' && 'px-4 py-2.5 text-[15px]',
        size === 'lg' && 'w-full px-5 py-3.5 text-[17px]',
        variant === 'primary' && 'bg-accent text-white',
        variant === 'secondary' && 'bg-card2 text-ink',
        variant === 'ghost' && 'text-accent',
        variant === 'danger' && 'bg-red-500/10 text-red-500',
        className,
      )}
    />
  )
}

export function IconButton({ className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={cx('inline-flex h-9 w-9 items-center justify-center rounded-full bg-card2 text-accent active:opacity-70', className)}
    />
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block px-1 text-[13px] font-medium text-ink2">{label}</span>
      {children}
      {hint && <span className="mt-1 block px-1 text-xs text-ink3">{hint}</span>}
    </label>
  )
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cx(
        'w-full rounded-xl border border-line bg-card2 px-3 py-2.5 text-ink outline-none placeholder:text-ink3 focus:border-accent',
        props.className,
      )}
    />
  )
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cx(
        'w-full rounded-xl border border-line bg-card2 px-3 py-2.5 text-ink outline-none placeholder:text-ink3 focus:border-accent',
        props.className,
      )}
    />
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-[31px] w-[51px] shrink-0 cursor-pointer appearance-none items-center rounded-full border-0 p-[2px] transition-colors duration-200 ease-out',
        checked ? 'bg-[#34c759]' : 'bg-[#e3e3e8] dark:bg-[#39393d]',
      )}
    >
      <span
        aria-hidden
        className={cx(
          'block h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.16)] transition-transform duration-200 ease-out',
          checked ? 'translate-x-[20px]' : 'translate-x-0',
        )}
      />
    </button>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-xl bg-card2 p-0.5">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 rounded-[10px] px-3 py-1.5 text-sm font-medium transition',
            value === o.value ? 'bg-card text-ink shadow-sm dark:bg-ink3/30' : 'text-ink2',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Grouped list in iOS style */
export function List({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card">{children}</div>
}

export function Row({ title, subtitle, right, onClick, icon }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; onClick?: () => void; icon?: ReactNode }) {
  return (
    <div
      onClick={onClick}
      className={cx('flex min-h-[52px] items-center gap-3 px-4 py-2.5', onClick && 'cursor-pointer active:bg-card2')}
    >
      {icon}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[16px]">{title}</div>
        {subtitle && <div className="truncate text-[13px] text-ink3">{subtitle}</div>}
      </div>
      {right}
    </div>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-center" onClick={onClose}>
      <div
        className="animate-slide-up max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-bg p-4 pb-[max(env(safe-area-inset-bottom),16px)] sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <IconButton onClick={onClose} aria-label="Schließen">
            <X size={18} />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-card px-6 py-10 text-center">
      <div className="mb-1 text-ink3">{icon}</div>
      <div className="font-semibold">{title}</div>
      {text && <p className="max-w-sm text-sm text-ink2">{text}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function Stat({ label, value, unit, sub, icon }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; icon?: ReactNode }) {
  return (
    <Card className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink2">
        {icon}
        {label}
      </div>
      <div className="tabular text-[26px] font-bold leading-tight tracking-tight">
        {value}
        {unit && <span className="ml-1 text-[15px] font-semibold text-ink2">{unit}</span>}
      </div>
      {sub && <div className="text-[13px] text-ink3">{sub}</div>}
    </Card>
  )
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'good' }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold',
        tone === 'neutral' && 'bg-card2 text-ink2',
        tone === 'accent' && 'bg-accent/15 text-accent',
        tone === 'good' && 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#30d158]',
      )}
    >
      {children}
    </span>
  )
}
