import React, { useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp } from 'lucide-react';
import { formatCurrency, formatNumber } from '../../utils/calculations';

export interface ChartDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

interface SectorChartPanelProps {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}

export const SectorChartPanel: React.FC<SectorChartPanelProps> = ({
  title,
  subtitle,
  defaultOpen = true,
  children,
  className = '',
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={`bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden ${className}`}
    >
      <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center space-x-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 truncate">{title}</h3>
            {subtitle && (
              <p className="text-[10.5px] text-slate-500 truncate">{subtitle}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="no-print text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-2.5 py-1 rounded-lg flex items-center space-x-1 shrink-0 transition"
        >
          <span>{open ? 'গ্রাফ লুকান' : 'গ্রাফ দেখুন'}</span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>
      {open && <div className="p-4">{children}</div>}
    </div>
  );
};

interface BarChartCardProps {
  title: string;
  data: ChartDatum[];
  primaryLabel?: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  valueType?: 'currency' | 'number';
  unitSuffix?: string;
  lang?: 'bn' | 'en';
  numFmt?: 'bn' | 'en';
  height?: number;
}

export const VerticalBarChart: React.FC<BarChartCardProps> = ({
  title,
  data,
  primaryLabel = 'মান',
  secondaryLabel,
  primaryColor = '#059669',
  secondaryColor = '#e11d48',
  valueType = 'number',
  unitSuffix = '',
  lang = 'bn',
  numFmt,
  height = 175,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const fmtVal = (v: number) =>
    valueType === 'currency'
      ? formatCurrency(v, lang, true, numFmt)
      : `${formatNumber(v, lang, numFmt)}${unitSuffix ? ` ${unitSuffix}` : ''}`;

  const safeData = data.slice(-14);
  const maxVal = Math.max(
    1,
    ...safeData.map((d) => Math.max(d.value || 0, d.secondaryValue || 0))
  );

  const svgWidth = 560;
  const svgHeight = height;
  const padTop = 18;
  const padBottom = 28;
  const padLeft = 10;
  const padRight = 10;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const hasSecondary = secondaryLabel !== undefined && safeData.some((d) => d.secondaryValue !== undefined);

  return (
    <div className="bg-slate-50/50 rounded-xl border border-slate-100 p-3 flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <span className="text-xs font-bold text-slate-800">{title}</span>
        <div className="flex items-center space-x-3 text-[10px] font-bold text-slate-600">
          <span className="flex items-center space-x-1">
            <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: primaryColor }} />
            <span>{primaryLabel}</span>
          </span>
          {hasSecondary && (
            <span className="flex items-center space-x-1">
              <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: secondaryColor }} />
              <span>{secondaryLabel}</span>
            </span>
          )}
        </div>
      </div>

      {safeData.length === 0 ? (
        <div className="h-36 flex items-center justify-center text-xs text-slate-400">
          গ্রাফ প্রদর্শনের জন্য পর্যাপ্ত তথ্য নেই
        </div>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-auto overflow-visible">
            {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
              const y = padTop + plotH * (1 - ratio);
              return (
                <line
                  key={idx}
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
              );
            })}

            {safeData.map((d, i) => {
              const groupW = plotW / safeData.length;
              const barW = hasSecondary
                ? Math.min(20, Math.max(6, groupW * 0.34))
                : Math.min(32, Math.max(8, groupW * 0.52));
              const centerX = padLeft + groupW * i + groupW / 2;

              const h1 = Math.max(2, ((d.value || 0) / maxVal) * plotH);
              const y1 = padTop + plotH - h1;

              const h2 = hasSecondary
                ? Math.max(2, ((d.secondaryValue || 0) / maxVal) * plotH)
                : 0;
              const y2 = padTop + plotH - h2;

              const x1 = hasSecondary ? centerX - barW - 1.5 : centerX - barW / 2;
              const x2 = centerX + 1.5;

              const isHovered = hoverIdx === i;

              return (
                <g
                  key={i}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className="cursor-pointer"
                >
                  {isHovered && (
                    <rect
                      x={padLeft + groupW * i + 2}
                      y={padTop}
                      width={Math.max(4, groupW - 4)}
                      height={plotH}
                      rx={4}
                      fill="#f1f5f9"
                    />
                  )}
                  <rect
                    x={x1}
                    y={y1}
                    width={barW}
                    height={h1}
                    rx={3}
                    fill={d.color || primaryColor}
                    opacity={hoverIdx === null || isHovered ? 0.92 : 0.55}
                  />
                  {hasSecondary && (
                    <rect
                      x={x2}
                      y={y2}
                      width={barW}
                      height={h2}
                      rx={3}
                      fill={secondaryColor}
                      opacity={hoverIdx === null || isHovered ? 0.92 : 0.55}
                    />
                  )}
                  <text
                    x={centerX}
                    y={svgHeight - 8}
                    textAnchor="middle"
                    className="fill-slate-500 text-[9.5px] font-semibold"
                  >
                    {d.label.length > 9 ? `${d.label.slice(0, 8)}..` : d.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {hoverIdx !== null && safeData[hoverIdx] && (
            <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] flex flex-wrap items-center justify-between gap-2 shadow-sm">
              <span className="font-bold">{safeData[hoverIdx].label}</span>
              <div className="flex items-center space-x-3 tabular-nums">
                <span>
                  {primaryLabel}: <b>{fmtVal(safeData[hoverIdx].value)}</b>
                </span>
                {hasSecondary && safeData[hoverIdx].secondaryValue !== undefined && (
                  <span>
                    {secondaryLabel}: <b>{fmtVal(safeData[hoverIdx].secondaryValue || 0)}</b>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface HorizontalBarListProps {
  title: string;
  data: ChartDatum[];
  valueType?: 'currency' | 'number';
  unitSuffix?: string;
  barColor?: string;
  lang?: 'bn' | 'en';
  numFmt?: 'bn' | 'en';
  maxItems?: number;
}

export const HorizontalBarList: React.FC<HorizontalBarListProps> = ({
  title,
  data,
  valueType = 'number',
  unitSuffix = '',
  barColor = '#059669',
  lang = 'bn',
  numFmt,
  maxItems = 6,
}) => {
  const items = [...data].sort((a, b) => b.value - a.value).slice(0, maxItems);
  const maxVal = Math.max(1, ...items.map((i) => Math.abs(i.value)));

  const fmtVal = (v: number) =>
    valueType === 'currency'
      ? formatCurrency(v, lang, true, numFmt)
      : `${formatNumber(v, lang, numFmt)}${unitSuffix ? ` ${unitSuffix}` : ''}`;

  return (
    <div className="bg-slate-50/50 rounded-xl border border-slate-100 p-3 space-y-2.5">
      <div className="text-xs font-bold text-slate-800">{title}</div>
      {items.length === 0 ? (
        <div className="h-32 flex items-center justify-center text-xs text-slate-400">
          তথ্য পাওয়া যায়নি
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item, idx) => {
            const pct = Math.min(100, Math.max(2, (Math.abs(item.value) / maxVal) * 100));
            return (
              <div key={idx} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] gap-2">
                  <span className="font-semibold text-slate-700 truncate">{item.label}</span>
                  <span className="font-bold text-slate-900 tabular-nums shrink-0">
                    {fmtVal(item.value)}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-200/70 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: item.color || barColor,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  title: string;
  slices: DonutSlice[];
  centerLabel?: string;
  valueType?: 'currency' | 'number';
  unitSuffix?: string;
  lang?: 'bn' | 'en';
  numFmt?: 'bn' | 'en';
}

const DEFAULT_PALETTE = [
  '#059669',
  '#4f46e5',
  '#d97706',
  '#e11d48',
  '#0284c7',
  '#7c3aed',
  '#475569',
];

export const DonutChartCard: React.FC<DonutChartProps> = ({
  title,
  slices,
  centerLabel = 'মোট',
  valueType = 'number',
  unitSuffix = '',
  lang = 'bn',
  numFmt,
}) => {
  const validSlices = slices.filter((s) => s.value > 0);
  const total = validSlices.reduce((sum, s) => sum + s.value, 0);

  const fmtVal = (v: number) =>
    valueType === 'currency'
      ? formatCurrency(v, lang, true, numFmt)
      : `${formatNumber(v, lang, numFmt)}${unitSuffix ? ` ${unitSuffix}` : ''}`;

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let cumulativePct = 0;

  return (
    <div className="bg-slate-50/50 rounded-xl border border-slate-100 p-3 flex flex-col justify-between">
      <div className="text-xs font-bold text-slate-800 mb-2">{title}</div>
      {total <= 0 ? (
        <div className="h-32 flex items-center justify-center text-xs text-slate-400">
          তথ্য পাওয়া যায়নি
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="relative w-28 h-28 shrink-0">
            <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="14"
              />
              {validSlices.map((slice, idx) => {
                const pct = slice.value / total;
                const dashLen = pct * circumference;
                const dashOffset = -cumulativePct * circumference;
                cumulativePct += pct;
                const color = slice.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
                return (
                  <circle
                    key={idx}
                    cx="55"
                    cy="55"
                    r={radius}
                    fill="none"
                    stroke={color}
                    strokeWidth="14"
                    strokeDasharray={`${dashLen} ${circumference - dashLen}`}
                    strokeDashoffset={dashOffset}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
              <span className="text-[9.5px] font-bold text-slate-500">{centerLabel}</span>
              <span className="text-[11px] font-black text-slate-900 tabular-nums truncate max-w-full">
                {valueType === 'currency'
                  ? formatNumber(Math.round(total), lang, numFmt)
                  : formatNumber(total, lang, numFmt)}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-1.5 min-w-0">
            {validSlices.slice(0, 6).map((slice, idx) => {
              const pct = Math.round((slice.value / total) * 1000) / 10;
              const color = slice.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
              return (
                <div key={idx} className="flex items-center justify-between text-[11px] gap-2">
                  <div className="flex items-center space-x-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="text-slate-700 font-semibold truncate">{slice.label}</span>
                  </div>
                  <div className="text-right shrink-0 tabular-nums font-bold text-slate-900">
                    {fmtVal(slice.value)}{' '}
                    <span className="text-[10px] text-slate-400 font-normal">
                      ({formatNumber(pct, lang, numFmt)}%)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
