// A price breakdown. Kept apart from ui.tsx because interactive components use it too.
export function Lines({ rows, total, totalLabel }: { rows: [string, string, boolean?][]; total: string; totalLabel: string }) {
  return (
    <dl className="flex flex-col gap-2 text-[15px]">
      {rows.map(([name, value, good]) => (
        <div key={name} className="flex justify-between gap-4"><dt>{name}</dt><dd className={`text-end ${good ? "font-semibold text-brand" : ""}`}><bdi>{value}</bdi></dd></div>
      ))}
      <div className="flex justify-between gap-4 border-t border-line pt-2 text-lg font-bold"><dt>{totalLabel}</dt><dd>{total}</dd></div>
    </dl>
  );
}
