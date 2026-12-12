import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { pending?: boolean; tone?: 'primary' | 'secondary' | 'quiet'; children: ReactNode };

export function Button({ pending, tone = 'primary', children, disabled, ...props }: Props) {
  return (
    <button className={`button ${tone === 'primary' ? '' : tone}`} disabled={disabled || pending} aria-busy={pending || undefined} {...props}>
      {pending ? <span className="spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
