import React from 'react';
import { Loader2 } from 'lucide-react';

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    className={`raksha-card rounded-xl border border-slate-800 bg-slate-900/90 shadow-lg ${className}`}
  >
    {children}
  </div>
);

export const CardHeader: React.FC<{
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, action, className = '' }) => (
  <div className={`flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 px-5 py-4 ${className}`}>
    <div>
      <h3 className="text-base font-semibold text-white">{title}</h3>
      {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
    </div>
    {action && <div>{action}</div>}
  </div>
);

export const CardBody: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => <div className={`p-5 ${className}`}>{children}</div>;

type ButtonVariant = 'primary' | 'danger' | 'secondary' | 'ghost' | 'success';

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    loading?: boolean;
    size?: 'sm' | 'md' | 'lg';
  }
> = ({ variant = 'primary', loading = false, size = 'md', children, className = '', disabled, ...props }) => {
  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-teal-600 hover:bg-teal-500 text-white border-transparent',
    danger: 'bg-red-600 hover:bg-red-500 text-white border-transparent',
    secondary: 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700',
    ghost: 'bg-transparent hover:bg-slate-800 text-slate-300 border-transparent',
    success: 'bg-emerald-600 hover:bg-emerald-500 text-white border-transparent',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-2.5 text-base',
  };

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
};

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'red' | 'amber' | 'green' | 'blue' | 'slate' | 'teal';
  className?: string;
}> = ({ children, tone = 'slate', className = '' }) => {
  const tones = {
    red: 'bg-red-500/15 text-red-300 border-red-500/30',
    amber: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    green: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    blue: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    teal: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    slate: 'bg-slate-800 text-slate-300 border-slate-700',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

export const Input: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }
> = ({
  label,
  error,
  className = '',
  id,
  ...props
}) => (
  <div className="space-y-1.5">
    {label && (
      <label htmlFor={id} className="block text-xs font-medium text-slate-300">
        {label}
      </label>
    )}
    <input
      id={id}
      aria-invalid={error ? 'true' : undefined}
      className={`w-full rounded-lg border bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-1 ${
        error
          ? 'border-red-500 focus:border-red-400 focus:ring-red-500'
          : 'border-slate-700 focus:border-teal-500 focus:ring-teal-500'
      } ${className}`}
      {...props}
    />
    {error && <p className="text-xs text-red-400">{error}</p>}
  </div>
);

export const Select: React.FC<
  React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string }
> = ({
  label,
  error,
  className = '',
  id,
  children,
  ...props
}) => (
  <div className="space-y-1.5">
    {label && (
      <label htmlFor={id} className="block text-xs font-medium text-slate-300">
        {label}
      </label>
    )}
    <select
      id={id}
      aria-invalid={error ? 'true' : undefined}
      className={`w-full rounded-lg border bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 ${
        error
          ? 'border-red-500 focus:border-red-400 focus:ring-red-500'
          : 'border-slate-700 focus:border-teal-500 focus:ring-teal-500'
      } ${className}`}
      {...props}
    >
      {children}
    </select>
    {error && <p className="text-xs text-red-400">{error}</p>}
  </div>
);

export const Textarea: React.FC<
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }
> = ({ label, className = '', id, ...props }) => (
  <div className="space-y-1.5">
    {label && (
      <label htmlFor={id} className="block text-xs font-medium text-slate-300">
        {label}
      </label>
    )}
    <textarea
      id={id}
      className={`w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 ${className}`}
      {...props}
    />
  </div>
);

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-24 w-full' }) => (
  <div className={`animate-pulse rounded-xl bg-slate-800/70 ${className}`} />
);

export function severityTone(sev: string): 'red' | 'amber' | 'blue' | 'slate' {
  if (sev === 'critical') return 'red';
  if (sev === 'high') return 'amber';
  if (sev === 'medium') return 'blue';
  return 'slate';
}
