export default function FormField({ label, children }) {
  return (
    <label className="flex flex-col gap-2 text-sm">
      <span className="font-semibold text-foreground">{label}</span>
      {children}
    </label>
  );
}
