export default function InfoTip({ text, className = "" }) {
  if (!text) return null;
  return (
    <span
      className={`inline-flex h-4 w-4 shrink-0 cursor-help items-center justify-center rounded-full border border-emerald-500/50 bg-emerald-950/80 text-[9px] font-bold text-emerald-400 ${className}`}
      title={text}
      role="img"
      aria-label={text}
    >
      i
    </span>
  );
}
