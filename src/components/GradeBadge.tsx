import React from 'react';
import { GradeValue } from '../types/diary';

export function getGradeSurfaceClass(value: GradeValue | number | null): string {
  if (value === null) return 'bg-slate-800/60 text-slate-500 border-slate-700/60';
  if (value >= 4.5 || value === 5) {
    return 'bg-emerald-500/12 text-emerald-400 border-emerald-500/30';
  }
  if (value >= 3.5 || value === 4) {
    return 'bg-sky-500/12 text-sky-400 border-sky-500/30';
  }
  if (value >= 2.5 || value === 3) {
    return 'bg-amber-500/12 text-amber-400 border-amber-500/30';
  }
  return 'bg-rose-500/12 text-rose-400 border-rose-500/30';
}

export function getGradeTextClass(value: GradeValue | number | null): string {
  if (value === null) return 'text-slate-500';
  if (value >= 4.5 || value === 5) return 'text-emerald-400';
  if (value >= 3.5 || value === 4) return 'text-sky-400';
  if (value >= 2.5 || value === 3) return 'text-amber-400';
  return 'text-rose-400';
}

interface GradeTileProps {
  value: GradeValue;
  weight?: number;
  title?: string;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
}

export const GradeTile: React.FC<GradeTileProps> = ({
  value,
  weight,
  title,
  size = 'md',
  onClick,
}) => {
  const sizeClasses =
    size === 'sm'
      ? 'h-7 min-w-7 px-1.5 text-xs'
      : size === 'lg'
        ? 'h-10 min-w-10 px-2.5 text-base'
        : 'h-8 min-w-8 px-2 text-sm';

  const Tag = onClick ? 'button' : 'span';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      title={title || (weight !== undefined ? `Вес ×${weight}` : undefined)}
      className={`inline-flex items-center justify-center rounded-md border font-mono tabular-nums font-semibold transition-colors ${sizeClasses} ${getGradeSurfaceClass(value)} ${
        onClick ? 'cursor-pointer hover:brightness-125 focus-visible:outline-2 focus-visible:outline-indigo-500' : ''
      }`}
    >
      <span>{value}</span>
    </Tag>
  );
};
