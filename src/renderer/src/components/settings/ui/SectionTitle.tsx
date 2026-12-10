import type { JSX, ReactNode } from 'react';

interface SectionTitleProps {
  children: ReactNode;
  className?: string;
}

export function SectionTitle({ children, className = 'mb-2' }: SectionTitleProps): JSX.Element {
  return (
    <h3 className={`text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500 ${className}`}>
      {children}
    </h3>
  );
}
