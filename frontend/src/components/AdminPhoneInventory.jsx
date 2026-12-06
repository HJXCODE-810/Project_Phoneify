import React, { useEffect, useRef, useState } from 'react';
import {
  addBuyPhone,
  deleteBuyPhone,
  getAdminPhones,
  updateBuyPhone,
  uploadBuyPhoneImage,
} from '../api/phoneAdmin';
import { getOptimizedCloudinaryUrl } from '../utils/cloudinaryUrl';
import { formatStorageLabel, parseStorageLabel } from '../utils/phoneStorage';
import { createInventoryDraft } from '../utils/inventoryDraft';

const emptyDraft = { model: '', storageAmount: '', storageUnit: 'GB', condition: '', price: '', details: [] };

function canonicalStorage(value) {
  const parsed = parseStorageLabel(value);
  return formatStorageLabel(parsed.amount, parsed.unit);
}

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
  const [products, setProducts] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [newPhone, setNewPhone] = useState({ ...emptyDraft, quantity: '1' });
  const [newImage, setNewImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyPhoneId, setBusyPhoneId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const createFormRef = useRef(null);
  const stockRequest = useRef(null);
  const creating = useRef(false);

  const loadPhones = async () => {
    setError('');
    try {
      const data = await getAdminPhones();
      const list = data.phones || [];
      setProducts(data.products || []);
      setDrafts(Object.fromEntries(list.map((phone) => [phone._id, createInventoryDraft(phone)])));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load buy inventory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadPhones(); }, []);

  const handleCreate = async (event) => {
    event.preventDefault();
    if (creating.current) return;
    creating.current = true;
    const form = event.currentTarget;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const formData = new FormData();
      for (const [key, value] of Object.entries(newPhone)) {
        if (key === 'storageAmount' || key === 'storageUnit') continue;
        const optionalDetails = key === 'details'
          ? value.filter((detail) => detail.label.trim() && detail.value.trim())
          : value;
        formData.append(key, key === 'details' ? JSON.stringify(optionalDetails) : value);
      }
      formData.append('storage', formatStorageLabel(newPhone.storageAmount, newPhone.storageUnit));
      const signature = JSON.stringify(newPhone) + (newImage ? `${newImage.name}:${newImage.size}:${newImage.lastModified}` : '');
      if (stockRequest.current?.signature !== signature) stockRequest.current = { signature, key: crypto.randomUUID() };
      formData.append('requestKey', stockRequest.current.key);
      if (newImage) formData.append('image', newImage);
      const result = await addBuyPhone(formData);
      stockRequest.current = null;
      setNewPhone({ ...emptyDraft, quantity: '1' });
      setNewImage(null);
      form.reset();
      setMessage(`${result.addedCount || 1} unit${result.addedCount === 1 ? '' : 's'} added to the customer Buy catalog.`);
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not add this phone.');
    } finally {
      creating.current = false;
      setSaving(false);
    }
  };

  const handleSave = async (phoneId) => {
    setBusyPhoneId(phoneId);
    setError('');
    setMessage('');
    try {
      const draft = drafts[phoneId];
      const details = draft.details.filter((detail) => detail.label.trim() && detail.value.trim());
      const { storageAmount, storageUnit, ...fields } = draft;
      await updateBuyPhone(phoneId, {
        ...fields,
        storage: formatStorageLabel(storageAmount, storageUnit),
        details,
        price: Number(draft.price),
      });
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
    if (!phone.isAvailable) return;
    setBusyPhoneId(phone._id);
    setError('');
    setMessage('');
    try {
      await updateBuyPhone(phone._id, { isAvailable: false, isListed: true });
      setMessage('Unit marked out of stock. Add newly procured units to restock this variant.');
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update availability.');
    } finally {
      setBusyPhoneId('');
    }
  };

  const prepareVariantRestock = (product, variant) => {
    const variantUnits = product.units.filter((phone) => canonicalStorage(phone.storage) === variant.storageLabel);
    const sourceUnit = variantUnits.find((phone) => phone.isListed !== false) || variantUnits[0];
    const storage = parseStorageLabel(variant.storageLabel);
    setNewPhone({
      model: product.model,
      storageAmount: storage.amount,
      storageUnit: storage.unit,
      condition: sourceUnit?.condition || '',
      price: sourceUnit ? String(sourceUnit.price ?? '') : '',
      quantity: '1',
      details: (sourceUnit?.details || []).map((detail) => ({
        label: detail.label || '',
        value: detail.value || '',
      })),
    });
    setNewImage(null);
    setError('');
    setMessage(`Add newly procured ${product.model} ${variant.storageLabel} units below. Existing unavailable units stay unavailable.`);
    createFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleListingVisibility = async (phone) => {
    const isListed = phone.isListed === true || (phone.isListed === undefined && phone.isAvailable);
    setBusyPhoneId(phone._id);
    setError('');
    setMessage('');
    try {
      await updateBuyPhone(phone._id, { isListed: !isListed });
      setMessage(isListed ? 'Listing hidden from customers.' : 'Listing visible to customers.');
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update listing visibility.');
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

  const updateNewDetail = (index, field, value) => {
    setNewPhone((current) => ({
      ...current,
      details: current.details.map((detail, detailIndex) => detailIndex === index ? { ...detail, [field]: value } : detail),
    }));
  };

  const updateDraftDetail = (phoneId, index, field, value) => {
    setDrafts((current) => ({
      ...current,
      [phoneId]: {
        ...current[phoneId],
        details: current[phoneId].details.map((detail, detailIndex) => detailIndex === index ? { ...detail, [field]: value } : detail),
      },
    }));
  };

  const inputClass = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100';

  return (
    <section className="space-y-6 px-4">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Buy Inventory Management</h2>
        <p className="mt-1 text-sm text-gray-600">Add matching refurbished units in one batch. Each unit stays independently reservable, while model and storage variants are grouped on the Buy page and reflected live in Sell Devices Management.</p>
      </div>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {message && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div>}

      <form ref={createFormRef} onSubmit={handleCreate} className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm md:grid-cols-2 lg:grid-cols-6">
        <label className="text-sm font-medium text-gray-700">Model<input required value={newPhone.model} onChange={(event) => setNewPhone({ ...newPhone, model: event.target.value })} className={`${inputClass} mt-1`} placeholder="iPhone 16 Pro Max" /></label>
        <div className="text-sm font-medium text-gray-700">
          <label htmlFor="new-phone-storage-amount">Storage</label>
          <div className="mt-1 grid grid-cols-[1fr_auto] gap-2">
            <input id="new-phone-storage-amount" required min="1" step="1" type="number" value={newPhone.storageAmount} onChange={(event) => setNewPhone({ ...newPhone, storageAmount: event.target.value })} className={inputClass} placeholder="512" />
            <select aria-label="Storage unit" value={newPhone.storageUnit} onChange={(event) => setNewPhone({ ...newPhone, storageUnit: event.target.value })} className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900">
              <option value="GB">GB</option>
              <option value="TB">TB</option>
            </select>
          </div>
        </div>
        <label className="text-sm font-medium text-gray-700">Condition<input required value={newPhone.condition} onChange={(event) => setNewPhone({ ...newPhone, condition: event.target.value })} className={`${inputClass} mt-1`} placeholder="Like New" /></label>
        <label className="text-sm font-medium text-gray-700">Price (₹)<input required min="0" type="number" value={newPhone.price} onChange={(event) => setNewPhone({ ...newPhone, price: event.target.value })} className={`${inputClass} mt-1`} placeholder="164900" /></label>
        <label className="text-sm font-medium text-gray-700">Units to add<input required min="1" max="500" step="1" type="number" value={newPhone.quantity} onChange={(event) => setNewPhone({ ...newPhone, quantity: event.target.value })} className={`${inputClass} mt-1`} /></label>
        <label className="text-sm font-medium text-gray-700">Product image<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setNewImage(event.target.files?.[0] || null)} className="mt-2 block w-full text-xs text-gray-600" /><span className="mt-1 block text-xs text-gray-500">Optional, up to 5 MB</span></label>
        <div className="space-y-3 md:col-span-2 lg:col-span-6">
          <div>
            <p className="text-sm font-semibold text-gray-800">Optional buyer-visible details</p>
            <p className="text-xs text-gray-500">Add only what you know for this device, such as battery health, age, color, or specifications. These details are visible to customers; do not enter IMEI, ID, or private customer data.</p>
          </div>
          {newPhone.details.map((detail, index) => (
            <div key={`new-detail-${index}`} className="grid gap-2 md:grid-cols-[1fr_2fr_auto]">
              <input aria-label={`Detail ${index + 1} name`} value={detail.label} onChange={(event) => updateNewDetail(index, 'label', event.target.value)} className={inputClass} placeholder="Detail name (optional)" />
              <input aria-label={`Detail ${index + 1} value`} value={detail.value} onChange={(event) => updateNewDetail(index, 'value', event.target.value)} className={inputClass} placeholder="Detail value" />
              <button type="button" onClick={() => setNewPhone((current) => ({ ...current, details: current.details.filter((_, detailIndex) => detailIndex !== index) }))} className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-600">Remove</button>
            </div>
          ))}
          <button type="button" onClick={() => setNewPhone((current) => ({ ...current, details: [...current.details, { label: '', value: '' }] }))} className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-medium text-emerald-700">Add optional detail</button>
        </div>
        <div className="md:col-span-2 lg:col-span-6"><button disabled={saving} className="rounded-lg bg-emerald-600 px-5 py-2.5 font-semibold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">{saving ? 'Adding…' : 'Add units to Buy inventory'}</button></div>
      </form>

      {loading ? <div className="rounded-xl bg-white p-8 text-center text-gray-500">Loading buy inventory…</div> : products.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-gray-500">No phones are in the buy inventory yet.</div>
      ) : (
        <div className="space-y-4">
          {products.map((product) => {
            const listedUnits = product.units.filter((phone) => phone.isListed === true || (phone.isListed === undefined && phone.isAvailable === true));
            const availableUnits = listedUnits.filter((phone) => phone.isAvailable === true).length;
            const status = availableUnits > 0 ? 'In stock' : listedUnits.length > 0 ? 'Out of stock' : 'Hidden from Buy page';
            return (
              <article key={product.key} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="grid gap-4 md:grid-cols-[10rem_1fr]">
                  <PhoneImage phone={{ model: product.model, images: product.image ? [product.image] : [] }} />
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-bold text-gray-900">{product.model}</h3>
                        <p className="text-sm text-gray-600">{availableUnits} / {listedUnits.length} available · {product.units.length} physical units tracked</p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${availableUnits > 0 ? 'bg-emerald-100 text-emerald-800' : listedUnits.length > 0 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'}`}>
                        {status}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {product.variants.map((variant) => (
                        <div key={variant.storageLabel} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${variant.availableUnits > 0 ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : variant.totalUnits > 0 ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-gray-200 bg-gray-50 text-gray-600'}`}>
                          <span>
                            <strong>{variant.storageLabel}</strong> · {variant.availableUnits}/{variant.totalUnits} available
                            {variant.totalUnits === 0 && variant.hiddenUnits > 0 ? ' · Hidden' : variant.totalUnits === 0 ? ' · No stock' : ''}
                          </span>
                          <button type="button" onClick={() => prepareVariantRestock(product, variant)} className="rounded-md border border-emerald-700 bg-white px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
                            Add units
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <details className="mt-4 border-t border-gray-100 pt-3">
                  <summary className="cursor-pointer text-sm font-semibold text-emerald-700">Manage individual units ({product.units.length})</summary>
                  <p className="mt-2 text-xs text-gray-500">Edit a unit's variant and listing details while it is available. Unavailable units are locked; restock with Add units on a storage variant.</p>
                  <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {product.units.map((phone) => {
                      const draft = drafts[phone._id] || emptyDraft;
                      const busy = busyPhoneId === phone._id;
                      const canEditUnit = phone.isAvailable === true;
                      return (
                        <div key={phone._id} className="space-y-4 rounded-xl border border-gray-200 p-4">
                          <div className="grid grid-cols-2 gap-3">
                            <label className="text-xs font-semibold text-gray-600">Model
                              <input disabled={!canEditUnit} value={draft.model} onChange={(event) => updateDraft(phone._id, 'model', event.target.value)} className={`${inputClass} mt-1 disabled:cursor-not-allowed disabled:bg-gray-100`} />
                            </label>
                            <div className="text-xs font-semibold text-gray-600">
                              <label htmlFor={`storage-${phone._id}`}>Storage</label>
                              <div className="mt-1 grid grid-cols-[1fr_auto] gap-2">
                                <input disabled={!canEditUnit} id={`storage-${phone._id}`} min="1" step="1" type="number" value={draft.storageAmount} onChange={(event) => updateDraft(phone._id, 'storageAmount', event.target.value)} className={`${inputClass} disabled:cursor-not-allowed disabled:bg-gray-100`} />
                                <select disabled={!canEditUnit} aria-label={`Storage unit for ${phone.model}`} value={draft.storageUnit} onChange={(event) => updateDraft(phone._id, 'storageUnit', event.target.value)} className="rounded-lg border border-gray-300 px-2 py-2 text-sm text-gray-900 disabled:cursor-not-allowed disabled:bg-gray-100">
                                  <option value="GB">GB</option>
                                  <option value="TB">TB</option>
                                </select>
                              </div>
                            </div>
                            <label className="text-xs font-semibold capitalize text-gray-600">Condition
                              <input disabled={!canEditUnit} value={draft.condition} onChange={(event) => updateDraft(phone._id, 'condition', event.target.value)} className={`${inputClass} mt-1 disabled:cursor-not-allowed disabled:bg-gray-100`} />
                            </label>
                            <label className="text-xs font-semibold text-gray-600">Price (₹)
                              <input disabled={!canEditUnit} type="number" min="0" value={draft.price} onChange={(event) => updateDraft(phone._id, 'price', event.target.value)} className={`${inputClass} mt-1 disabled:cursor-not-allowed disabled:bg-gray-100`} />
                            </label>
                          </div>
                          <div className="space-y-2 rounded-lg border border-gray-100 p-3">
                            <div>
                              <p className="text-xs font-semibold text-gray-700">Optional buyer-visible details</p>
                              <p className="text-xs text-gray-500">Leave blank or add details specific to this physical unit.</p>
                            </div>
                            {draft.details.map((detail, index) => (
                              <div key={`${phone._id}-detail-${index}`} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                                <input disabled={!canEditUnit} aria-label={`Detail ${index + 1} name`} value={detail.label} onChange={(event) => updateDraftDetail(phone._id, index, 'label', event.target.value)} className={`${inputClass} disabled:cursor-not-allowed disabled:bg-gray-100`} placeholder="Detail name" />
                                <input disabled={!canEditUnit} aria-label={`Detail ${index + 1} value`} value={detail.value} onChange={(event) => updateDraftDetail(phone._id, index, 'value', event.target.value)} className={`${inputClass} disabled:cursor-not-allowed disabled:bg-gray-100`} placeholder="Detail value" />
                                <button type="button" disabled={!canEditUnit} onClick={() => updateDraft(phone._id, 'details', draft.details.filter((_, detailIndex) => detailIndex !== index))} className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-600 disabled:cursor-not-allowed disabled:opacity-50">Remove</button>
                              </div>
                            ))}
                            <button type="button" disabled={!canEditUnit} onClick={() => updateDraft(phone._id, 'details', [...draft.details, { label: '', value: '' }])} className="rounded-lg border border-emerald-700 px-3 py-2 text-xs font-medium text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">Add optional detail</button>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                            <button type="button" disabled={busy || !canEditUnit} onClick={() => handleSave(phone._id)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60">Save</button>
                            {phone.isAvailable ? (
                              <button type="button" disabled={busy} onClick={() => handleAvailability(phone)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">Mark out of stock</button>
                            ) : (
                              <span className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">Unavailable · add new units to restock</span>
                            )}
                            <button type="button" disabled={busy} onClick={() => handleListingVisibility(phone)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">{phone.isListed === true || (phone.isListed === undefined && phone.isAvailable) ? 'Hide listing' : 'Show listing'}</button>
                            <label className="cursor-pointer rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">{busy ? 'Working…' : 'Upload image'}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" disabled={busy} onChange={(event) => handleImageUpload(phone._id, event.target.files?.[0])} /></label>
                            <button type="button" disabled={busy || !phone.isAvailable} onClick={() => handleDelete(phone)} className="ml-auto rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60">Delete</button>
                          </div>
                          <p className="text-xs text-gray-500">{phone.images?.[0] ? 'Image connected to the customer listing' : 'No image uploaded yet'}</p>
                        </div>
                      );
                    })}
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
