import React from 'react';
import { TopRankLimit } from '../../../services/superAdminEngineService';

interface Props {
  value: TopRankLimit;
  onChange: (limit: TopRankLimit) => void;
  label?: string;
}

export const SuperEngineTopSelector: React.FC<Props> = ({ value, onChange, label = 'Ko‘rsatish' }) => {
  const options: TopRankLimit[] = [5, 10, 20, 50];

  return (
    <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
      {label && <span className="text-slate-500 dark:text-slate-400 font-medium px-1.5">{label}:</span>}
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(opt)}
          className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
            value === opt
              ? 'bg-amber-500 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          Top {opt}
        </button>
      ))}
    </div>
  );
};
