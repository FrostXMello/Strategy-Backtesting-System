export default function CodeEditor({ title, value, onChange, hint }) {
  return (
    <div className="rounded border border-slate-700 bg-slate-900 p-3">
      <div className="mb-2 text-sm font-semibold text-slate-200">{title}</div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-44 w-full rounded bg-slate-950 p-2 font-mono text-xs text-emerald-300 outline-none"
      />
      <div className="mt-2 text-xs text-slate-400">{hint}</div>
    </div>
  );
}

