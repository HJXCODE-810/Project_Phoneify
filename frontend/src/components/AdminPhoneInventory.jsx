import React, { useEffect, useState } from 'react';
import {
  addBuyPhone,
  deleteBuyPhone,
  getAdminPhones,
  updateBuyPhone,
  uploadBuyPhoneImage,
} from '../api/phoneAdmin';
import { getOptimizedCloudinaryUrl } from '../utils/cloudinaryUrl';

const emptyDraft = { model: '', storage: '', condition: '', price: '' };

function PhoneImage({ phone }) {
  const [failed, setFailed] = useState(false);
  const imageUrl = phone.images?.[0];

  useEffect(() => { setFailed(false); }, [imageUrl]);

  if (!imageUrl || failed) {
    return (
      <div className="flex h-40 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
        <svg className="h-16 w-16" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-label="No phone image">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14z" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={getOptimizedCloudinaryUrl(imageUrl)}
      alt={phone.model}
      className="h-40 w-full rounded-lg bg-gray-100 object-cover"
      onError={() => setFailed(true)}
    />
  );
}

export default function AdminPhoneInventory() {
  const [phones, setPhones] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [newPhone, setNewPhone] = useState(emptyDraft);
  const [newImage, setNewImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyPhoneId, setBusyPhoneId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadPhones = async () => {
    setError('');
    try {
      const data = await getAdminPhones();
      const list = data.phones || [];
      setPhones(list);
      setDrafts(Object.fromEntries(list.map((phone) => [phone._id, {
        model: phone.model || '',
        storage: phone.storage || '',
        condition: phone.condition || '',
        price: String(phone.price ?? ''),
      }])));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load buy inventory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadPhones(); }, []);

  const handleCreate = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const formData = new FormData();
      Object.entries(newPhone).forEach(([key, value]) => formData.append(key, value));
      if (newImage) formData.append('image', newImage);
      await addBuyPhone(formData);
      setNewPhone(emptyDraft);
      setNewImage(null);
      form.reset();
      setMessage('Phone added to the customer Buy catalog.');
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not add this phone.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (phoneId) => {
    setBusyPhoneId(phoneId);
    setError('');
    setMessage('');
    try {
      const draft = drafts[phoneId];
      await updateBuyPhone(phoneId, { ...draft, price: Number(draft.price) });
      setMessage('Phone details saved.');
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not save phone details.');
    } finally {
      setBusyPhoneId('');
    }
  };

  const handleImageUpload = async (phoneId, file) => {
    if (!file) return;
    setBusyPhoneId(phoneId);
    setError('');
    setMessage('');
    try {
      const formData = new FormData();
      formData.append('image', file);
      await uploadBuyPhoneImage(phoneId, formData);
      setMessage('Image uploaded to Cloudinary and connected to the customer Buy listing.');
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not upload this image.');
    } finally {
      setBusyPhoneId('');
    }
  };

  const handleAvailability = async (phone) => {
    setBusyPhoneId(phone._id);
    setError('');
    setMessage('');
    try {
      await updateBuyPhone(phone._id, { isAvailable: !phone.isAvailable });
      setMessage(phone.isAvailable ? 'Phone hidden from customers.' : 'Phone is available to customers.');
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update availability.');
    } finally {
      setBusyPhoneId('');
    }
  };

  const handleDelete = async (phone) => {
    if (!window.confirm(`Remove ${phone.model} (${phone.storage}) from the buy catalog?`)) return;
    setBusyPhoneId(phone._id);
    setError('');
    setMessage('');
    try {
      await deleteBuyPhone(phone._id);
      setMessage('Phone removed from the catalog.');
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not remove this phone.');
    } finally {
      setBusyPhoneId('');
    }
  };

  const updateDraft = (phoneId, field, value) => {
    setDrafts((current) => ({ ...current, [phoneId]: { ...current[phoneId], [field]: value } }));
  };

  const inputClass = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100';

  return (
    <section className="space-y-6 px-4">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Buy Inventory Management</h2>
        <p className="mt-1 text-sm text-gray-600">Manage products shown on the customer Buy page. Product images upload to Cloudinary from the backend.</p>
      </div>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {message && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div>}

      <form onSubmit={handleCreate} className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm md:grid-cols-2 lg:grid-cols-5">
        <label className="text-sm font-medium text-gray-700">Model<input required value={newPhone.model} onChange={(event) => setNewPhone({ ...newPhone, model: event.target.value })} className={`${inputClass} mt-1`} placeholder="iPhone 16 Pro Max" /></label>
        <label className="text-sm font-medium text-gray-700">Storage<input required value={newPhone.storage} onChange={(event) => setNewPhone({ ...newPhone, storage: event.target.value })} className={`${inputClass} mt-1`} placeholder="256GB" /></label>
        <label className="text-sm font-medium text-gray-700">Condition<input required value={newPhone.condition} onChange={(event) => setNewPhone({ ...newPhone, condition: event.target.value })} className={`${inputClass} mt-1`} placeholder="Like New" /></label>
        <label className="text-sm font-medium text-gray-700">Price (₹)<input required min="0" type="number" value={newPhone.price} onChange={(event) => setNewPhone({ ...newPhone, price: event.target.value })} className={`${inputClass} mt-1`} placeholder="164900" /></label>
        <label className="text-sm font-medium text-gray-700">Product image<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setNewImage(event.target.files?.[0] || null)} className="mt-2 block w-full text-xs text-gray-600" /><span className="mt-1 block text-xs text-gray-500">Optional, up to 5 MB</span></label>
        <div className="md:col-span-2 lg:col-span-5"><button disabled={saving} className="rounded-lg bg-emerald-600 px-5 py-2.5 font-semibold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">{saving ? 'Adding…' : 'Add phone to Buy page'}</button></div>
      </form>

      {loading ? <div className="rounded-xl bg-white p-8 text-center text-gray-500">Loading buy inventory…</div> : phones.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-gray-500">No phones are in the buy inventory yet.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {phones.map((phone) => {
            const draft = drafts[phone._id] || emptyDraft;
            const busy = busyPhoneId === phone._id;
            return (
              <article key={phone._id} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <PhoneImage phone={phone} />
                <div className="grid grid-cols-2 gap-3">
                  {['model', 'storage', 'condition', 'price'].map((field) => (
                    <label key={field} className="text-xs font-semibold capitalize text-gray-600">{field === 'price' ? 'Price (₹)' : field}
                      <input type={field === 'price' ? 'number' : 'text'} min={field === 'price' ? '0' : undefined} value={draft[field]} onChange={(event) => updateDraft(phone._id, field, event.target.value)} className={`${inputClass} mt-1`} />
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                  <button disabled={busy} onClick={() => handleSave(phone._id)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">Save</button>
                  <button disabled={busy} onClick={() => handleAvailability(phone)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">{phone.isAvailable ? 'Hide from Buy' : 'Show on Buy'}</button>
                  <label className="cursor-pointer rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">{busy ? 'Working…' : 'Upload image'}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" disabled={busy} onChange={(event) => handleImageUpload(phone._id, event.target.files?.[0])} /></label>
                  <button disabled={busy} onClick={() => handleDelete(phone)} className="ml-auto rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60">Delete</button>
                </div>
                <p className="text-xs text-gray-500">{phone.images?.[0] ? 'Image connected to the customer listing' : 'No image uploaded yet'}</p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
