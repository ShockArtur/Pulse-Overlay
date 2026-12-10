import type { JSX } from 'react';

interface ToggleProps {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  tone?: 'cyan' | 'amber';
}

export function Toggle({
  checked,
  onChange,
  disabled = false,
  tone = 'cyan',
}: ToggleProps): JSX.Element {
  const activeClass =
    tone === 'amber'
      ? 'border-amber-300/35 bg-amber-300/25'
      : 'border-cyan-300/30 bg-cyan-300/25';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition disabled:opacity-50 ${
        checked ? activeClass : 'border-white/10 bg-white/[0.06]'
      }`}
    >
      <span
        className={`absolute top-0.5 size-3.5 rounded-full bg-white shadow transition-all ${
          checked ? 'left-[18px]' : 'left-0.5'
        }`}
      />
    </button>
  );
}
