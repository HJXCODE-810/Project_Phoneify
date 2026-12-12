import { useRef, useState } from 'react';
import { updateBuyPhone } from '../api/phoneAdmin';
import ListingDetailFields from './ListingDetailFields';

export default function AdminListingDetailsEditor({ phone, onSaved, onClose }) {
  const [details, setDetails] = useState(() => (phone.details || []).map((detail) => ({ label: detail.label, value: detail.value, evidence: 'admin-entered', checkMethod: '' })));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const save = async (event) => {
    event.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      await updateBuyPhone(phone._id, { details: details.filter((detail) => detail.label.trim() || detail.value.trim()) });
      onSaved();
    } catch (err) { setError(err.response?.data?.message || 'Could not save listing details. Refresh before retrying.'); }
    finally { savingRef.current = false; setSaving(false); }
  };
  return <form onSubmit={save} className="mt-4 space-y-4 rounded-xl border border-emerald-200 bg-white p-4" aria-label="Review unit listing evidence">
    <h4 className="font-semibold text-gray-900">Review unit #{phone._id.slice(-8).toUpperCase()}</h4>
    <p className="text-sm text-gray-600">Confirm each check for this physical unit. Evidence starts as admin-entered for this review; choose Checked by admin only for details you have checked. Saving replaces the unit’s details.</p>
    <ListingDetailFields details={details} onChange={setDetails} />
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    <div className="flex flex-wrap gap-3"><button disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save unit details'}</button><button type="button" disabled={saving} onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-gray-800">Cancel</button></div>
  </form>;
}
