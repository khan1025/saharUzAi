import React, { useState, useMemo } from 'react';
import { ChevronDown, BarChart2 } from 'lucide-react';
import { getTashkentDateString } from '../../../utils/tashkentDate';

export interface DailyDataPoint {
  date: string;
  dayLabel: string;
  sales: number;
  orders: number;
  customers: number;
}

export interface EnterpriseSalesChartProps {
  data?: DailyDataPoint[];
  period?: '7d' | '30d';
  onPeriodChange?: (period: '7d' | '30d') => void;
  totalSales?: number;
  salesGrowthPercent?: number | null;
}

export const EnterpriseSalesChart: React.FC<EnterpriseSalesChartProps> = ({
  data = [],
  period = '7d',
  onPeriodChange,
  totalSales = 0,
  salesGrowthPercent = null,
}) => {
  const [activeMetric, setActiveMetric] = useState<'sales' | 'orders' | 'customers'>('sales');
  const [selectedPeriod, setSelectedPeriod] = useState<'7d' | '30d'>(period);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Generate strictly real data points for the period (zeros if no sales, NO synthetic mock curves)
  const chartPoints: DailyDataPoint[] = useMemo(() => {
    if (data && data.length > 0) return data;

    const count = selectedPeriod === '30d' ? 30 : 7;
    const monthNamesUz = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];
    const points: DailyDataPoint[] = [];

    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const ds = getTashkentDateString(d);
      const dayLabel = `${d.getDate()} ${monthNamesUz[d.getMonth()]}`;

      points.push({
        date: ds,
        dayLabel,
        sales: 0,
        orders: 0,
        customers: 0,
      });
    }

    return points;
  }, [data, selectedPeriod]);

  // Compute values for SVG
  const values = chartPoints.map((p) =>
    activeMetric === 'sales' ? p.sales : activeMetric === 'orders' ? p.orders : p.customers
  );

  const rawMax = Math.max(...values, 0);
  const maxValue = rawMax > 0 ? rawMax : (activeMetric === 'sales' ? 1000000 : 10);
  const width = 600;
  const height = 180;
  const paddingX = 40;
  const paddingY = 25;

  const points = chartPoints.map((p, idx) => {
    const val = activeMetric === 'sales' ? p.sales : activeMetric === 'orders' ? p.orders : p.customers;
    const x = paddingX + (idx / Math.max(1, chartPoints.length - 1)) * (width - paddingX * 2);
    const y = height - paddingY - (val / maxValue) * (height - paddingY * 2);
    return { x, y, raw: p, val };
  });

  // Build smooth bezier curve
  const pathD = useMemo(() => {
    if (points.length < 2) return '';
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const current = points[i];
      const next = points[i + 1];
      const controlX = (current.x + next.x) / 2;
      d += ` C ${controlX} ${current.y}, ${controlX} ${next.y}, ${next.x} ${next.y}`;
    }
    return d;
  }, [points]);

  // Closed area under the curve
  const areaD = useMemo(() => {
    if (points.length < 2) return '';
    const last = points[points.length - 1];
    const first = points[0];
    return `${pathD} L ${last.x} ${height - paddingY} L ${first.x} ${height - paddingY} Z`;
  }, [pathD, points, height, paddingY]);

  const hasSalesData = totalSales > 0 || rawMax > 0;
  const hasComparison = typeof salesGrowthPercent === 'number' && !isNaN(salesGrowthPercent);
  const isPositiveGrowth = hasComparison && (salesGrowthPercent || 0) >= 0;

  return (
    <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-4">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 flex items-end gap-0.5 text-red-600">
            <span className="w-1.5 h-3 bg-red-600 rounded-xs" />
            <span className="w-1.5 h-5 bg-red-600 rounded-xs" />
            <span className="w-1.5 h-4 bg-red-600 rounded-xs" />
          </div>
          <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 tracking-tight">
            Sotuv grafigi
          </h3>
        </div>

        {/* Period Selector Dropdown */}
        <div className="relative">
          <select
            value={selectedPeriod}
            onChange={(e) => {
              const val = e.target.value as '7d' | '30d';
              setSelectedPeriod(val);
              onPeriodChange?.(val);
            }}
            className="text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-slate-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-red-100 pr-7 appearance-none"
          >
            <option value="7d">So‘nggi 7 kun</option>
            <option value="30d">So‘nggi 30 kun</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* Highlighted Total & Growth with explicit period distinction */}
      <div className="flex flex-col items-end pr-1">
        <div className="flex items-baseline gap-2">
          <span className="text-[11px] text-slate-500 font-medium">Bugungi tushum:</span>
          <span className="font-heading font-black text-base sm:text-xl text-slate-900 tracking-tight">
            {totalSales.toLocaleString('uz-UZ')} so‘m
          </span>
          {hasComparison ? (
            <span
              className={`text-xs sm:text-sm font-black flex items-center gap-0.5 ${
                isPositiveGrowth ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              <span>{isPositiveGrowth ? '↗ +' : '↘ '}</span>
              <span>{salesGrowthPercent}%</span>
            </span>
          ) : (
            <span className="text-[10px] font-medium text-slate-400">
              (Oldingi davr ma’lumoti yo‘q)
            </span>
          )}
        </div>
        <span className="text-[11px] text-slate-400 font-medium mt-0.5">
          {selectedPeriod === '30d' ? 'So‘nggi 30 kunlik tushum:' : 'So‘nggi 7 kunlik tushum:'}{' '}
          <strong className="text-slate-600 font-bold">
            {chartPoints.reduce((acc, p) => acc + p.sales, 0).toLocaleString('uz-UZ')} so‘m
          </strong>
        </span>
      </div>

      {/* Chart SVG */}
      <div className="relative w-full aspect-21/9 sm:aspect-24/9 bg-slate-50/50 rounded-2xl p-2 border border-slate-100 overflow-hidden">
        {!hasSalesData && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50/80 backdrop-blur-2xs z-10 text-center p-4">
            <BarChart2 className="w-7 h-7 text-slate-400 mb-1" />
            <p className="text-xs font-bold text-slate-700">Tanlangan davrda sotuvlar mavjud emas</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Kassa yoki onlayn buyurtmalar amalga oshgach, grafik real vaqtda shakllanadi.</p>
          </div>
        )}

        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="salesAreaGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#dc2626" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#dc2626" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          <line x1={paddingX} y1={paddingY} x2={width - paddingX} y2={paddingY} stroke="#e2e8f0" strokeDasharray="3 3" />
          <line x1={paddingX} y1={height / 2} x2={width - paddingX} y2={height / 2} stroke="#e2e8f0" strokeDasharray="3 3" />
          <line x1={paddingX} y1={height - paddingY} x2={width - paddingX} y2={height - paddingY} stroke="#cbd5e1" />

          {/* Filled Area */}
          {hasSalesData && areaD && <path d={areaD} fill="url(#salesAreaGradient)" />}

          {/* Spline Path */}
          {hasSalesData && pathD && (
            <path d={pathD} fill="none" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" />
          )}

          {/* Data Points */}
          {points.map((pt, idx) => (
            <g key={idx} className="cursor-pointer">
              <circle
                cx={pt.x}
                cy={pt.y}
                r={hoveredIndex === idx ? 5 : 3}
                fill={hoveredIndex === idx ? '#991b1b' : '#dc2626'}
                stroke="#ffffff"
                strokeWidth="2"
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
              />
              {/* Day label */}
              {(idx % (chartPoints.length > 10 ? 3 : 1) === 0 || idx === chartPoints.length - 1) && (
                <text
                  x={pt.x}
                  y={height - 8}
                  textAnchor="middle"
                  className="text-[9px] fill-slate-400 font-medium"
                >
                  {pt.raw.dayLabel}
                </text>
              )}
            </g>
          ))}
        </svg>

        {/* Hover Tooltip */}
        {hoveredIndex !== null && points[hoveredIndex] && (
          <div
            className="absolute top-2 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[11px] px-2.5 py-1 rounded-lg shadow-lg font-bold pointer-events-none z-20 flex items-center gap-1.5"
          >
            <span>{points[hoveredIndex].raw.dayLabel}:</span>
            <span className="text-amber-300 font-mono">
              {points[hoveredIndex].val.toLocaleString('uz-UZ')}{' '}
              {activeMetric === 'sales' ? 'so‘m' : activeMetric === 'orders' ? 'ta chek' : 'xaridor'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
