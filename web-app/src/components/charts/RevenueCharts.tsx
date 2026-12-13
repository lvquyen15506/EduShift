'use client';
/**
 * Money charts for the admin revenue page, drawn in SVG with no chart library.
 * Colors come in a fixed, validated order (CVD-safe on white): magenta, gold, green, blue.
 * Every chart has a hover tooltip and a text alternative; identity is never color alone.
 */
import { useState, type ReactNode } from 'react';
import { formatVnd, shortVnd } from '@/lib/money';

export const SERIES = ['#b10e6b', '#b07a00', '#1f9d63', '#3b6fd8'];
export const OTHER = '#9a8a90';

type Tip = { x: number; y: number; body: ReactNode } | null;

function Frame({
  title,
  legend,
  children,
  tip,
  className = '',
}: {
  title: string;
  legend?: { label: string; color: string }[];
  children: ReactNode;
  tip: Tip;
  className?: string;
}) {
  return (
    <figure className={'chart-card rv-card ' + className}>
      <figcaption>
        <b>{title}</b>
        {legend && legend.length > 1 && (
          <ul className="chart-legend">
            {legend.map((item) => (
              <li key={item.label}>
                <i style={{ background: item.color }} /> {item.label}
              </li>
            ))}
          </ul>
        )}
      </figcaption>
      <div className="rv-plot">
        {children}
        {tip && (
          <div className="rv-tip" style={{ left: `${tip.x}%`, top: `${tip.y}%` }} role="status">
            {tip.body}
          </div>
        )}
      </div>
    </figure>
  );
}

/* ---------- Donut: share of a whole, total in the middle ---------- */
export function Donut({
  title,
  slices,
  centerLabel,
  emptyText,
  format = formatVnd,
}: {
  title: string;
  slices: { label: string; value: number; color: string; note?: string }[];
  centerLabel: string;
  emptyText: string;
  format?: (value: number) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const R = 70;
  const STROKE = 22;
  const C = 2 * Math.PI * R;
  const GAP = slices.filter((s) => s.value > 0).length > 1 ? 2 : 0;
  // Where each slice starts along the ring, worked out before drawing.
  const starts = slices.map((_, index) =>
    slices.slice(0, index).reduce((sum, slice) => sum + (slice.value / (total || 1)) * C, 0),
  );
  const shown = active !== null ? slices[active] : null;
  return (
    <Frame title={title} tip={null} className="rv-donut-card">
      {total <= 0 ? (
        <p className="chart-empty">{emptyText}</p>
      ) : (
        <div className="rv-donut">
          <svg
            viewBox="0 0 180 180"
            role="img"
            aria-label={`${title}: ${slices.map((s) => `${s.label} ${format(s.value)}`).join(', ')}`}
          >
            <g transform="rotate(-90 90 90)">
              {slices.map((slice, index) => {
                if (slice.value <= 0) return null;
                const length = (slice.value / total) * C;
                const dash = Math.max(length - GAP, 0.5);
                const circle = (
                  <circle
                    key={slice.label}
                    cx="90"
                    cy="90"
                    r={R}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={active === index ? STROKE + 6 : STROKE}
                    strokeDasharray={`${dash} ${C - dash}`}
                    strokeDashoffset={-starts[index]}
                    opacity={active === null || active === index ? 1 : 0.35}
                    onMouseEnter={() => setActive(index)}
                    onMouseLeave={() => setActive(null)}
                    style={{ cursor: 'pointer', transition: 'opacity .15s, stroke-width .15s' }}
                  >
                    <title>{`${slice.label}: ${format(slice.value)}`}</title>
                  </circle>
                );
                return circle;
              })}
            </g>
            <text x="90" y="84" textAnchor="middle" className="rv-donut-label">
              {shown ? shown.label : centerLabel}
            </text>
            <text x="90" y="106" textAnchor="middle" className="rv-donut-value">
              {format === formatVnd
                ? shortVnd(shown ? shown.value : total)
                : format(shown ? shown.value : total)}
            </text>
          </svg>
          <ul className="rv-donut-legend">
            {slices.map((slice, index) => (
              <li
                key={slice.label}
                className={active === index ? 'is-active' : ''}
                onMouseEnter={() => setActive(index)}
                onMouseLeave={() => setActive(null)}
              >
                <i style={{ background: slice.color }} />
                <span>
                  {slice.label}
                  {slice.note && <small>{slice.note}</small>}
                </span>
                <b>{format(slice.value)}</b>
                <em>{total ? Math.round((slice.value * 100) / total) : 0}%</em>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Frame>
  );
}

/* ---------- Area: one money series over days, crosshair tooltip ---------- */
export function AreaTrend({
  title,
  points,
  emptyText,
}: {
  title: string;
  points: { day: string; amount: number }[];
  emptyText: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = 180;
  const PAD_L = 40;
  const PAD_B = 26;
  const max = Math.max(1, ...points.map((p) => p.amount));
  const niceMax = Math.ceil(max / 4 / 10_000) * 4 * 10_000 || 40_000;
  const x = (index: number) => PAD_L + (index * (W - PAD_L - 8)) / Math.max(points.length - 1, 1);
  const y = (value: number) => H - PAD_B - (value / niceMax) * (H - PAD_B - 12);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.amount).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1)},${H - PAD_B} L${x(0)},${H - PAD_B} Z`;
  const label = (day: string) => {
    const [, m, d] = day.split('-');
    return `${Number(d)}/${Number(m)}`;
  };
  const total = points.reduce((sum, p) => sum + p.amount, 0);
  const tip: Tip =
    hover === null
      ? null
      : {
          x: (x(hover) / W) * 100,
          y: (y(points[hover].amount) / H) * 100,
          body: (
            <>
              <small>{label(points[hover].day)}</small>
              <b>{formatVnd(points[hover].amount)}</b>
            </>
          ),
        };
  return (
    <Frame title={title} tip={tip}>
      {total <= 0 ? (
        <p className="chart-empty">{emptyText}</p>
      ) : (
        <svg
          className="rv-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${title}. Tổng ${formatVnd(total)}.`}
          onMouseLeave={() => setHover(null)}
          onMouseMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const px = ((event.clientX - box.left) / box.width) * W;
            const index = Math.round(((px - PAD_L) / (W - PAD_L - 8)) * (points.length - 1));
            setHover(Math.min(points.length - 1, Math.max(0, index)));
          }}
        >
          <defs>
            <linearGradient id="rv-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={SERIES[0]} stopOpacity="0.28" />
              <stop offset="100%" stopColor={SERIES[0]} stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line x1={PAD_L} x2={W - 8} y1={y(niceMax * t)} y2={y(niceMax * t)} className="rv-gridline" />
              <text x={PAD_L - 6} y={y(niceMax * t) + 4} textAnchor="end" className="rv-axis">
                {shortVnd(niceMax * t)}
              </text>
            </g>
          ))}
          <path d={area} fill="url(#rv-area)" />
          <path d={line} fill="none" stroke={SERIES[0]} strokeWidth="2" strokeLinejoin="round" />
          {points.map((p, i) =>
            i % 5 === 4 || i === 0 ? (
              <text key={p.day} x={x(i)} y={H - 6} textAnchor="middle" className="rv-axis">
                {label(p.day)}
              </text>
            ) : null,
          )}
          {hover !== null && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={8} y2={H - PAD_B} className="rv-cross" />
              <circle
                cx={x(hover)}
                cy={y(points[hover].amount)}
                r="5"
                fill={SERIES[0]}
                stroke="#fff"
                strokeWidth="2"
              />
            </>
          )}
        </svg>
      )}
    </Frame>
  );
}

/* ---------- Columns: grouped (side by side) or stacked, per month ---------- */
type Month = { month: string } & Record<string, number | string>;
const monthLabel = (month: string) => {
  const [year, value] = month.split('-');
  return `T${Number(value)}/${year.slice(2)}`;
};

export function MonthColumns({
  title,
  months,
  series,
  stacked = false,
  emptyText,
  format = formatVnd,
  short = shortVnd,
}: {
  title: string;
  months: Month[];
  series: { key: string; label: string; color: string }[];
  stacked?: boolean;
  emptyText: string;
  format?: (value: number) => string;
  short?: (value: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = 190;
  const PAD_B = 26;
  const value = (row: Month, key: string) => Number(row[key]) || 0;
  const heightOf = (row: Month) =>
    stacked
      ? series.reduce((sum, s) => sum + value(row, s.key), 0)
      : Math.max(...series.map((s) => value(row, s.key)));
  const max = Math.max(1, ...months.map(heightOf));
  const group = W / months.length;
  const groupInner = Math.min(group * 0.62, stacked ? 54 : 30 * series.length + 4);
  const bar = stacked ? groupInner : (groupInner - 2 * (series.length - 1)) / series.length;
  const scale = (amount: number) => (amount / max) * (H - PAD_B - 22);
  const hasData = months.some((row) => heightOf(row) > 0);
  const tip: Tip =
    hover === null
      ? null
      : {
          x: ((hover + 0.5) * group * 100) / W,
          y: Math.max(8, ((H - PAD_B - scale(heightOf(months[hover]))) / H) * 100),
          body: (
            <>
              <small>{monthLabel(months[hover].month)}</small>
              {series.map((s) => (
                <span key={s.key} className="rv-tip-row">
                  <i style={{ background: s.color }} /> {s.label}:{' '}
                  <b>{format(value(months[hover], s.key))}</b>
                </span>
              ))}
            </>
          ),
        };
  return (
    <Frame title={title} tip={tip} legend={series.map((s) => ({ label: s.label, color: s.color }))}>
      {!hasData ? (
        <p className="chart-empty">{emptyText}</p>
      ) : (
        <svg
          className="rv-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${title}. ${months
            .map(
              (row) =>
                `${monthLabel(row.month)}: ${series.map((s) => `${s.label} ${format(value(row, s.key))}`).join(', ')}`,
            )
            .join('; ')}`}
          onMouseLeave={() => setHover(null)}
        >
          <line x1="0" x2={W} y1={H - PAD_B} y2={H - PAD_B} className="chart-axis" />
          {months.map((row, index) => {
            const left = index * group + (group - groupInner) / 2;
            let top = H - PAD_B;
            return (
              <g key={row.month} onMouseEnter={() => setHover(index)}>
                <rect x={index * group} y={0} width={group} height={H} fill="transparent" />
                {hover === index && (
                  <rect
                    x={index * group + 4}
                    y={6}
                    width={group - 8}
                    height={H - PAD_B - 6}
                    className="rv-hover-band"
                  />
                )}
                {series.map((s, position) => {
                  const amount = value(row, s.key);
                  if (!amount) return null;
                  const h = Math.max(scale(amount), 2);
                  if (stacked) {
                    top -= h;
                    const rect = (
                      <rect
                        key={s.key}
                        x={left}
                        y={top}
                        width={bar}
                        height={Math.max(h - 2, 1)}
                        fill={s.color}
                        rx="3"
                      />
                    );
                    return rect;
                  }
                  const xPos = left + position * (bar + 2);
                  return (
                    <g key={s.key}>
                      <rect x={xPos} y={H - PAD_B - h} width={bar} height={h} fill={s.color} rx="3" />
                    </g>
                  );
                })}
                {stacked && heightOf(row) > 0 && (
                  <text
                    x={left + groupInner / 2}
                    y={H - PAD_B - scale(heightOf(row)) - 6}
                    className="chart-value"
                    textAnchor="middle"
                  >
                    {short(heightOf(row))}
                  </text>
                )}
                <text x={left + groupInner / 2} y={H - 6} className="chart-tick" textAnchor="middle">
                  {monthLabel(row.month)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </Frame>
  );
}

/* ---------- Lines: counts per month, end labels ---------- */
export function MonthLines({
  title,
  months,
  series,
  emptyText,
}: {
  title: string;
  months: Month[];
  series: { key: string; label: string; color: string }[];
  emptyText: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  // Drawn narrower than the others: it sits in the side column, so its text keeps a readable size.
  const W = 400;
  const H = 210;
  const PAD_L = 26;
  const PAD_R = 92;
  const PAD_B = 26;
  const value = (row: Month, key: string) => Number(row[key]) || 0;
  const max = Math.max(4, ...months.flatMap((row) => series.map((s) => value(row, s.key))));
  const x = (i: number) => PAD_L + (i * (W - PAD_L - PAD_R)) / Math.max(months.length - 1, 1);
  const y = (v: number) => H - PAD_B - (v / max) * (H - PAD_B - 14);
  const hasData = months.some((row) => series.some((s) => value(row, s.key) > 0));
  const tip: Tip =
    hover === null
      ? null
      : {
          x: (x(hover) / W) * 100,
          y: 10,
          body: (
            <>
              <small>{monthLabel(months[hover].month)}</small>
              {series.map((s) => (
                <span key={s.key} className="rv-tip-row">
                  <i style={{ background: s.color }} /> {s.label}: <b>{value(months[hover], s.key)}</b>
                </span>
              ))}
            </>
          ),
        };
  return (
    <Frame title={title} tip={tip}>
      {!hasData ? (
        <p className="chart-empty">{emptyText}</p>
      ) : (
        <svg
          className="rv-svg rv-narrow"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={title}
          onMouseLeave={() => setHover(null)}
          onMouseMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const px = ((event.clientX - box.left) / box.width) * W;
            const index = Math.round(((px - PAD_L) / (W - PAD_L - PAD_R)) * (months.length - 1));
            setHover(Math.min(months.length - 1, Math.max(0, index)));
          }}
        >
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y(max * t)} y2={y(max * t)} className="rv-gridline" />
              <text x={PAD_L - 6} y={y(max * t) + 4} textAnchor="end" className="rv-axis">
                {Math.round(max * t)}
              </text>
            </g>
          ))}
          {months.map((row, i) => (
            <text key={row.month} x={x(i)} y={H - 6} textAnchor="middle" className="rv-axis">
              {monthLabel(row.month)}
            </text>
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={8} y2={H - PAD_B} className="rv-cross" />}
          {series.map((s) => {
            const d = months.map((row, i) => `${i ? 'L' : 'M'}${x(i)},${y(value(row, s.key))}`).join(' ');
            const last = months.length - 1;
            return (
              <g key={s.key}>
                <path d={d} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
                {months.map((row, i) => (
                  <circle
                    key={row.month}
                    cx={x(i)}
                    cy={y(value(row, s.key))}
                    r={hover === i ? 5 : 4}
                    fill={s.color}
                    stroke="#fff"
                    strokeWidth="2"
                  />
                ))}
                <text x={x(last) + 10} y={y(value(months[last], s.key)) + 4} className="rv-end-label">
                  {s.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </Frame>
  );
}

/* ---------- Horizontal bars: ranking ---------- */
export function RankBars({
  title,
  rows,
  emptyText,
  color = SERIES[0],
}: {
  title: string;
  rows: { label: string; value: number; note?: string }[];
  emptyText: string;
  color?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <Frame title={title} tip={null}>
      {!rows.length ? (
        <p className="chart-empty">{emptyText}</p>
      ) : (
        <ol className="rv-rank">
          {rows.map((row) => (
            <li key={row.label} title={`${row.label}: ${formatVnd(row.value)}`}>
              <div className="rv-rank-head">
                <span>{row.label}</span>
                <b>{formatVnd(row.value)}</b>
              </div>
              <div className="rv-rank-track">
                <i style={{ width: `${Math.max((row.value / max) * 100, 2)}%`, background: color }} />
              </div>
              {row.note && <small>{row.note}</small>}
            </li>
          ))}
        </ol>
      )}
    </Frame>
  );
}

/* ---------- Sparkline for KPI tiles ---------- */
export function Spark({ values, color = '#fff' }: { values: number[]; color?: string }) {
  if (values.every((v) => v === 0)) return null;
  const W = 120;
  const H = 34;
  const max = Math.max(1, ...values);
  const x = (i: number) => (i * W) / Math.max(values.length - 1, 1);
  const y = (v: number) => H - 3 - (v / max) * (H - 6);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg className="rv-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r="3" fill={color} />
    </svg>
  );
}
