import { listingEvidenceRows } from '../utils/listingEvidence';

export default function ListingEvidence({ details }) {
  return <section className="mt-6" aria-labelledby="listing-evidence-title">
    <h3 id="listing-evidence-title" className="font-semibold text-gray-900">Device details & evidence</h3>
    <p className="mt-2 text-sm text-gray-600">Admin-entered details come from the listing. “Checked by admin” means the admin recorded how that individual detail was checked.</p>
    <dl className="mt-3 divide-y divide-gray-100 rounded-xl border border-gray-200 px-4">
      {listingEvidenceRows(details).map((detail, index) => {
        const checked = detail.evidence === 'admin-checked' && detail.checkMethod?.trim() && detail.checkedAt && Number.isFinite(new Date(detail.checkedAt).getTime());
        return <div key={`${detail.label}-${index}`} className="grid gap-2 py-4 sm:grid-cols-[1fr_2fr]">
          <dt className="text-sm font-medium text-gray-600">{detail.label}</dt>
          <dd className="min-w-0 break-words text-sm text-gray-900">
            <p>{detail.missing ? 'Not provided' : detail.value}</p>
            {!detail.missing && <span className={`mt-2 inline-block rounded-full px-2 py-1 text-xs font-semibold ${checked ? 'bg-emerald-50 text-emerald-900' : 'bg-gray-100 text-gray-700'}`}>{checked ? 'Checked by admin' : 'Admin-entered'}</span>}
            {checked && <><p className="mt-2 text-xs text-gray-600">How checked: {detail.checkMethod}</p><p className="mt-1 text-xs text-gray-500">Recorded {new Date(detail.checkedAt).toLocaleDateString('en-IN')}</p></>}
          </dd>
        </div>;
      })}
    </dl>
    <p className="mt-3 text-xs text-gray-500">Checks apply only to the detail shown and are not independent certification. “Not provided” means this listing contains no information for that field.</p>
  </section>;
}
