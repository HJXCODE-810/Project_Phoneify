export default function ListingDetailFields({ details, onChange }) {
  const update = (index, field, value) => onChange(details.map((detail, position) => position === index ? {
    ...detail, [field]: value,
    ...(['label', 'value'].includes(field) ? { evidence: 'admin-entered', checkMethod: '' } : {}),
  } : detail));
  const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900';
  return <div className="space-y-3">
    {details.map((detail, index) => <fieldset key={index} className="rounded-xl border border-gray-200 p-3">
      <legend className="px-1 text-sm font-semibold text-gray-800">Detail {index + 1}</legend>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm text-gray-700">Name<input maxLength={60} value={detail.label} onChange={(event) => update(index, 'label', event.target.value)} className={input} placeholder="Battery health" /></label>
        <label className="text-sm text-gray-700">Value<input maxLength={300} value={detail.value} onChange={(event) => update(index, 'value', event.target.value)} className={input} placeholder="86%" /></label>
        <label className="text-sm text-gray-700">Evidence<select value={detail.evidence || 'admin-entered'} onChange={(event) => update(index, 'evidence', event.target.value)} className={input}><option value="admin-entered">Admin-entered</option><option value="admin-checked">Checked by admin</option></select></label>
        {detail.evidence === 'admin-checked' && <label className="text-sm text-gray-700">How was it checked?<input required maxLength={160} value={detail.checkMethod || ''} onChange={(event) => update(index, 'checkMethod', event.target.value)} className={input} placeholder="Read Battery Health in Settings" /></label>}
      </div>
      <button type="button" onClick={() => onChange(details.filter((_, position) => position !== index))} className="mt-3 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700">Remove detail {index + 1}</button>
    </fieldset>)}
    <button type="button" disabled={details.length >= 30} onClick={() => onChange([...details, { label: '', value: '', evidence: 'admin-entered', checkMethod: '' }])} className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-800 disabled:opacity-50">Add optional detail</button>
  </div>;
}
