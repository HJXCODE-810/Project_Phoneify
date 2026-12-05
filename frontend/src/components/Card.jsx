export default function Card({ title, children, actions }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-lg shadow-black/40">
      {title && <div className="mb-3 text-lg font-semibold text-white">{title}</div>}
      <div className="space-y-4 text-sm text-slate-200">{children}</div>
      {actions && <div className="mt-4 flex gap-3">{actions}</div>}
    </div>
  );
}
