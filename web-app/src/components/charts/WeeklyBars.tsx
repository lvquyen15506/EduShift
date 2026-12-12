/** One bar group per week, drawn in SVG so no chart library is needed. */
export type BarSeries = { key: string; label: string; color: string };

type Props = {
  title: string;
  /** One row per week, oldest first; `start` is the Monday (YYYY-MM-DD). */
  weeks: ({ start: string } & Record<string, number | string>)[];
  series: BarSeries[];
  /** Shown instead of the chart while there is too little to draw. */
  emptyText: string;
  /** Fewer non-empty weeks than this and the chart is not drawn. */
  minWeeks?: number;
};

// Drawn at a fixed size and scaled as a whole, so text keeps its proportions.
const WIDTH = 600;
const HEIGHT = 150;
const LABEL_SPACE = 32;

function weekLabel(start: string): string {
  const [, month, day] = start.split('-');
  return `${Number(day)}/${Number(month)}`;
}

export default function WeeklyBars({ title, weeks, series, emptyText, minWeeks = 2 }: Props) {
  const value = (week: Props['weeks'][number], key: string) => Number(week[key]) || 0;
  const busyWeeks = weeks.filter((week) => series.some((item) => value(week, item.key) > 0)).length;
  const max = Math.max(1, ...weeks.flatMap((week) => series.map((item) => value(week, item.key))));
  const groupWidth = WIDTH / weeks.length;
  const barWidth = (groupWidth * 0.7) / series.length;
  const summary = series
    .map((item) => `${item.label}: ${weeks.reduce((sum, week) => sum + value(week, item.key), 0)}`)
    .join(', ');

  return (
    <figure className="chart-card">
      <figcaption>
        <b>{title}</b>
        <ul className="chart-legend">
          {series.map((item) => (
            <li key={item.key}>
              <i style={{ background: item.color }} /> {item.label}
            </li>
          ))}
        </ul>
      </figcaption>
      {busyWeeks < minWeeks ? (
        <p className="chart-empty">{emptyText}</p>
      ) : (
        <svg
          className={'chart-svg' + (series.length > 2 ? ' chart-many' : '')}
          viewBox={`0 0 ${WIDTH} ${HEIGHT + LABEL_SPACE}`}
          role="img"
          aria-label={`${title}, ${weeks.length} tuần gần nhất. Tổng ${summary}.`}
        >
          <line x1="0" x2={WIDTH} y1={HEIGHT} y2={HEIGHT} className="chart-axis" />
          {weeks.map((week, index) => (
            <g key={week.start}>
              {series.map((item, position) => {
                const amount = value(week, item.key);
                const height = (amount / max) * (HEIGHT - 18);
                const x = index * groupWidth + groupWidth * 0.15 + position * barWidth;
                return (
                  <g key={item.key}>
                    <rect
                      x={x}
                      y={HEIGHT - height}
                      width={barWidth * 0.9}
                      height={height}
                      fill={item.color}
                      rx="3"
                    >
                      <title>{`Tuần ${weekLabel(week.start)} · ${item.label}: ${amount}`}</title>
                    </rect>
                    {amount > 0 && (
                      <text x={x + barWidth * 0.45} y={HEIGHT - height - 5} className="chart-value">
                        {amount}
                      </text>
                    )}
                  </g>
                );
              })}
              <text x={index * groupWidth + groupWidth / 2} y={HEIGHT + 24} className="chart-tick">
                {weekLabel(week.start)}
              </text>
            </g>
          ))}
        </svg>
      )}
    </figure>
  );
}
