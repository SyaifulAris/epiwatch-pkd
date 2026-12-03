import { useEffect, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type InputHTMLAttributes } from 'react';
import { AlertTriangle, Info, Loader2, X } from 'lucide-react';
import { cn } from '../lib/utils';

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'navy';
const V: Record<BtnVariant, string> = {
  primary: 'bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50',
  secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 disabled:opacity-50',
  ghost: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 disabled:opacity-50',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:opacity-50',
  navy: 'bg-navy-800 text-white hover:bg-navy-700 disabled:opacity-50'
};
const SZ = { sm: 'h-8 px-2.5 text-xs', md: 'h-9 px-3 text-sm', lg: 'h-11 px-4 text-sm' };

export function Button({ variant = 'primary', size = 'md', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: keyof typeof SZ }) {
  return <button type="button" className={cn('inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40 disabled:cursor-not-allowed', V[variant], SZ[size], className)} {...p} />;
}

export function Card({ title, subtitle, actions, children, className, bodyClass }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn('card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn('p-4', bodyClass)}>{children}</div>
    </section>
  );
}

export type Tone = 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'grey' | 'navy' | 'teal';
export const TONE: Record<Tone, string> = {
  blue: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20 dark:bg-blue-500/10 dark:text-blue-300',
  green: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25 dark:bg-amber-500/10 dark:text-amber-300',
  red: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20 dark:bg-red-500/10 dark:text-red-300',
  purple: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/20 dark:bg-violet-500/10 dark:text-violet-300',
  grey: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20 dark:bg-slate-500/10 dark:text-slate-300',
  navy: 'bg-navy-50 text-navy-700 ring-1 ring-inset ring-navy-600/20 dark:bg-navy-500/20 dark:text-navy-100',
  teal: 'bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-600/20 dark:bg-teal-500/10 dark:text-teal-300'
};
export const TEXT_TONE: Record<Tone, string> = {
  blue: 'text-blue-600 dark:text-blue-400', green: 'text-emerald-600 dark:text-emerald-400', amber: 'text-amber-600 dark:text-amber-400',
  red: 'text-red-600 dark:text-red-400', purple: 'text-violet-600 dark:text-violet-400', grey: 'text-slate-500 dark:text-slate-400',
  navy: 'text-navy-800 dark:text-slate-100', teal: 'text-teal-700 dark:text-teal-400'
};

export function Badge({ tone = 'grey', children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cn('pill', TONE[tone], className)}>{children}</span>;
}

export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'md' | 'lg' | 'xl' }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', h);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  const w = size === 'xl' ? 'sm:max-w-5xl' : size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-lg';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-[1px] sm:items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true">
      <div className={cn('flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl dark:bg-slate-900 sm:rounded-2xl', w)} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div className="min-w-0 text-base font-semibold">{title}</div>
          <button className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={onClose} aria-label="Tutup"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="safe-bottom flex flex-wrap justify-end gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800">{footer}</div>}
      </div>
    </div>
  );
}

export function Select({ label, options, className, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string; options: { value: string; label: string }[] }) {
  return (
    <label className={cn('block min-w-0', className)}>
      {label && <span className="label">{label}</span>}
      <select className="input pr-8" {...p}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function Input({ label, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <label className={cn('block min-w-0', className)}>
      {label && <span className="label">{label}</span>}
      <input className="input" {...p} />
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} className={cn('rounded-md px-2.5 py-1 text-xs font-medium transition', value === o.value ? 'bg-white text-teal-800 shadow-sm dark:bg-slate-700 dark:text-teal-300' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Notice({ tone = 'blue', children, className }: { tone?: 'blue' | 'amber' | 'red' | 'grey'; children: ReactNode; className?: string }) {
  const Icon = tone === 'blue' || tone === 'grey' ? Info : AlertTriangle;
  const cls = {
    blue: 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200',
    amber: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
    red: 'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200',
    grey: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
  }[tone];
  return (
    <div className={cn('flex gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed', cls, className)}>
      <Icon size={15} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Loading({ text = 'Memuatkan…' }: { text?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm muted">
      <Loader2 size={16} className="animate-spin" /> {text}
    </div>
  );
}
export function ErrorBox({ error }: { error: string }) {
  return <Notice tone="red">{error}</Notice>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-8 text-center text-sm muted">{children}</div>;
}

export function Pager({ page, total, size, onPage, labels }: { page: number; total: number; size: number; onPage: (p: number) => void; labels: { prev: string; next: string; of: string } }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="flex items-center justify-between gap-2 pt-3 text-xs muted">
      <span className="tabular">{total ? `${(page - 1) * size + 1}–${Math.min(total, page * size)} ${labels.of} ${total}` : '0'}</span>
      <div className="flex gap-1">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>{labels.prev}</Button>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>{labels.next}</Button>
      </div>
    </div>
  );
}

export function Stat({ label, value, tone = 'navy', sub }: { label: string; value: ReactNode; tone?: Tone; sub?: ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <div className="text-[11px] font-medium muted">{label}</div>
      <div className={cn('mt-1 text-xl font-semibold tabular', TEXT_TONE[tone])}>{value}</div>
      {sub && <div className="mt-0.5 text-[11px] muted">{sub}</div>}
    </div>
  );
}
