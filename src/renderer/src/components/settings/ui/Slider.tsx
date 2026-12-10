import type { CSSProperties, JSX } from 'react';

interface SliderProps {
  id: string;
  label: string;
  valueLabel: string | number;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  className?: string;
  labelClassName?: string;
  valueClassName?: string;
}

export function Slider({
  id,
  label,
  valueLabel,
  min,
  max,
  step = 1,
  value,
  onChange,
  className = 'mt-2 w-full',
  labelClassName = 'text-[10px] text-slate-300',
  valueClassName = 'font-mono text-[10px] tabular-nums text-cyan-200/90',
}: SliderProps): JSX.Element {
  const range = max - min;
  const progress = range > 0 ? `${((value - min) / range) * 100}%` : '0%';

  return (
    <>
      <div className="flex items-center justify-between">
        <label htmlFor={id} className={labelClassName}>
          {label}
        </label>
        <span className={valueClassName}>{valueLabel}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className={className}
        style={{ '--range-progress': progress } as CSSProperties}
      />
    </>
  );
}
