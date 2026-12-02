import React from 'react';

interface BalanceSwitchProps {
  inBalance: boolean;
  onChange: (nextInBalance: boolean) => void;
  size?: 'xs' | 'sm';
  className?: string;
}

export const BalanceSwitch: React.FC<BalanceSwitchProps> = ({
  inBalance,
  onChange,
  size = 'sm',
  className = '',
}) => {
  const pad = size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';
  return (
    <div
      className={`inline-flex items-center rounded-md border border-slate-700/90 bg-[#0B0F17] p-0.5 shrink-0 ${className}`}
      role="group"
      aria-label="Учёт оценки в балансе"
    >
      <button
        type="button"
        onClick={() => {
          if (!inBalance) onChange(true);
        }}
        className={`rounded-xs font-medium transition-colors whitespace-nowrap ${pad} ${
          inBalance
            ? 'bg-emerald-600 text-white'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        В баланс
      </button>
      <button
        type="button"
        onClick={() => {
          if (inBalance) onChange(false);
        }}
        className={`rounded-xs font-medium transition-colors whitespace-nowrap ${pad} ${
          !inBalance
            ? 'bg-amber-600/90 text-white'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        Не учитывать
      </button>
    </div>
  );
};
