/** Applied → hired → finished, as bars that shrink step by step, with the share kept at each step. */
type Step = { label: string; value: number };

export default function Funnel({
  title,
  steps,
  emptyText,
}: {
  title: string;
  steps: Step[];
  emptyText: string;
}) {
  const first = steps[0]?.value ?? 0;
  return (
    <figure className="chart-card">
      <figcaption>
        <b>{title}</b>
      </figcaption>
      {first === 0 ? (
        <p className="chart-empty">{emptyText}</p>
      ) : (
        <ol className="funnel" aria-label={title}>
          {steps.map((step, index) => {
            const share = Math.round((step.value / first) * 100);
            return (
              <li key={step.label}>
                <span className="funnel-label">{step.label}</span>
                <span className="funnel-track">
                  {/* A small share keeps a sliver so it stays visible; nothing at all stays empty. */}
                  <span
                    className={'funnel-bar step-' + index}
                    style={{ width: (step.value > 0 ? Math.max(share, 2) : 0) + '%' }}
                  />
                </span>
                <span className="funnel-value">
                  <b>{step.value}</b>
                  {index > 0 && <small>{share}%</small>}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </figure>
  );
}
