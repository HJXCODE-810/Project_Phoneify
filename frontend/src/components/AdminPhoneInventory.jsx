import React, { useEffect, useRef, useState } from 'react';
import {
  addBuyPhone,
  getAdminPhones,
  setBuyVariantListing,
  setBuyVariantPrice,
} from '../api/phoneAdmin';
import { formatStorageLabel, parseStorageLabel } from '../utils/phoneStorage';
import { copyListingDetails } from '../utils/listingEvidence';
import ListingDetailFields from './ListingDetailFields';
import AdminListingDetailsEditor from './AdminListingDetailsEditor';
import PhoneCatalogImage from './PhoneCatalogImage';

const emptyDraft = { model: '', storageAmount: '', storageUnit: 'GB', condition: '', price: '', details: [] };

function variantPriceKey(product, variant) {
  return `${product.key}:${canonicalStorage(variant.storageLabel).toLowerCase()}`;
}

function canonicalStorage(value) {
  const parsed = parseStorageLabel(value);
  return formatStorageLabel(parsed.amount, parsed.unit);
}

export default function AdminPhoneInventory({ initialSource = null, onSourceConsumed }) {
  const [source, setSource] = useState(initialSource);
  const [products, setProducts] = useState([]);
  const [newPhone, setNewPhone] = useState(() => {
    const storage = parseStorageLabel(initialSource?.storage);
    return { ...emptyDraft, quantity: '1', ...(initialSource ? {
      model: initialSource.model, storageAmount: storage.amount, storageUnit: storage.unit,
    } : {}) };
  });
  const [newImage, setNewImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyVariantKey, setBusyVariantKey] = useState('');
  const [variantPrices, setVariantPrices] = useState({});
  const [variantPriceConflicts, setVariantPriceConflicts] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reviewUnit, setReviewUnit] = useState(null);
  const createFormRef = useRef(null);
  const stockRequest = useRef(null);
  const creating = useRef(false);

  const loadPhones = async () => {
    setError('');
    try {
      const data = await getAdminPhones();
      const nextProducts = data.products || [];
      const nextVariantPrices = {};
      const nextPriceConflicts = {};
      for (const product of nextProducts) {
        for (const variant of product.variants) {
          const key = variantPriceKey(product, variant);
          const units = product.units.filter((phone) => canonicalStorage(phone.storage) === variant.storageLabel);
          const unitPrices = [...new Set(units.map((phone) => Number(phone.price || 0)))];
          const priceSource = units.find((phone) => phone.isAvailable === true) || units[0];
          nextVariantPrices[key] = String(priceSource?.price ?? '');
          nextPriceConflicts[key] = unitPrices.length > 1;
        }
      }
      setProducts(nextProducts);
      setVariantPrices(nextVariantPrices);
      setVariantPriceConflicts(nextPriceConflicts);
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
          ? value.filter((detail) => detail.label.trim() || detail.value.trim())
          : value;
        formData.append(key, key === 'details' ? JSON.stringify(optionalDetails) : value);
      }
      formData.append('storage', formatStorageLabel(newPhone.storageAmount, newPhone.storageUnit));
      if (source) formData.append('sourceTradeInOrderId', source.id);
      const signature = JSON.stringify([newPhone, source?.id || '']) + (newImage ? `${newImage.name}:${newImage.size}:${newImage.lastModified}` : '');
      if (stockRequest.current?.signature !== signature) stockRequest.current = { signature, key: crypto.randomUUID() };
      formData.append('requestKey', stockRequest.current.key);
      if (newImage) formData.append('image', newImage);
      const result = await addBuyPhone(formData);
      stockRequest.current = null;
      setSource(null);
      onSourceConsumed?.();
      setNewPhone({ ...emptyDraft, quantity: '1' });
      setNewImage(null);
      form.reset();
      const addedCount = result.addedCount || 1;
      const appliedPrice = Number(result.appliedPrice ?? newPhone.price);
      const requestedPrice = Number(newPhone.price);
      const storageLabel = formatStorageLabel(newPhone.storageAmount, newPhone.storageUnit);
      const addedStockLabel = `${addedCount} ${addedCount === 1 ? 'unit' : 'units'} of ${newPhone.model.trim()} (${storageLabel})`;
      setMessage(appliedPrice === requestedPrice
        ? `${addedStockLabel} added to the customer Buy catalog.`
        : `${addedStockLabel} added to the customer Buy catalog at the saved variant price ₹${appliedPrice.toLocaleString('en-IN')}. Use the variant price setter above to change it.`);
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not add this phone.');
    } finally {
      creating.current = false;
      setSaving(false);
    }
  };

  const handleVariantPriceSave = async (product, variant) => {
    const key = variantPriceKey(product, variant);
    if (String(variantPrices[key] ?? '').trim() === '') {
      setError('Enter a whole-number price before saving this variant.');
      return;
    }
    const price = Number(variantPrices[key]);
    if (!Number.isSafeInteger(price) || price < 0) {
      setError('Variant price must be a whole number of rupees.');
      return;
    }
    setBusyVariantKey(key);
    setError('');
    setMessage('');
    try {
      const result = await setBuyVariantPrice({ model: product.model, storage: variant.storageLabel, price });
      setMessage(`One price saved for all ${result.unitCount} ${product.model} ${variant.storageLabel} unit${result.unitCount === 1 ? '' : 's'}.`);
      await loadPhones();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not save the storage variant price.');
    } finally {
      setBusyVariantKey('');
    }
  };

  const handleVariantListing = async (product, variant, isListed) => {
    const key = variantPriceKey(product, variant);
    setBusyVariantKey(key);
    setError('');
    setMessage('');
    try {
      const result = await setBuyVariantListing({ model: product.model, storage: variant.storageLabel, isListed });
      setMessage(isListed
        ? `${product.model} ${variant.storageLabel} is visible on the Buy page.`
        : `${product.model} ${variant.storageLabel} is hidden from the Buy page.`);
      await loadPhones();
      return result;
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update the storage variant listing.');
      return null;
    } finally {
      setBusyVariantKey('');
    }
  };

  const prepareVariantRestock = (product, variant) => {
    setSource(null);
    onSourceConsumed?.();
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
      details: copyListingDetails(sourceUnit?.details),
    });
    setNewImage(null);
    setError('');
    setMessage(`Add newly procured ${product.model} ${variant.storageLabel} units below. Existing unavailable units stay unavailable.`);
    createFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const inputClass = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100';

  return (
    <section className="min-w-0 space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Buy Inventory Management</h2>
        <p className="mt-1 text-sm text-gray-600">Add refurbished stock in batches. Set one customer price for each model and storage variant, and track available quantities here.</p>
      </div>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {message && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div>}

      <form ref={createFormRef} onSubmit={handleCreate} className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm md:grid-cols-2 lg:grid-cols-6">
        {source && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900 md:col-span-2 lg:col-span-6">
          <span>Linking one resale unit to trade-in #{source.id.slice(-8).toUpperCase()}.</span>
          <button type="button" className="underline" onClick={() => { setSource(null); onSourceConsumed?.(); stockRequest.current = null; }}>Remove link</button>
        </div>}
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
        <label className="text-sm font-medium text-gray-700">Initial variant sell price (₹)<input required min="0" step="1" type="number" value={newPhone.price} onChange={(event) => setNewPhone({ ...newPhone, price: event.target.value })} className={`${inputClass} mt-1`} placeholder="164900" /><span className="mt-1 block text-xs font-normal text-gray-500">New variants start here; restocks inherit their saved variant price.</span></label>
        <label className="text-sm font-medium text-gray-700">Units to add<input required min="1" max="500" step="1" type="number" disabled={Boolean(source)} value={newPhone.quantity} onChange={(event) => setNewPhone({ ...newPhone, quantity: event.target.value })} className={`${inputClass} mt-1`} /></label>
        <label className="text-sm font-medium text-gray-700">Product image<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setNewImage(event.target.files?.[0] || null)} className="mt-2 block w-full text-xs text-gray-600" /><span className="mt-1 block text-xs text-gray-500">Optional, up to 5 MB</span></label>
        <div className="space-y-3 md:col-span-2 lg:col-span-6">
          <div>
            <p className="text-sm font-semibold text-gray-800">Optional buyer-visible details</p>
            <p className="text-xs text-gray-500">Add only what you know for this device, such as battery health, age, color, or specifications. These details are visible to customers; do not enter IMEI, ID, or private customer data.</p>
            <p className="mt-2 text-xs text-gray-600">Choose Checked by admin only after checking that detail on every unit being added. Record how you checked it. Restocking copies values but requires new checks.</p>
          </div>
          <ListingDetailFields details={newPhone.details} onChange={(details) => setNewPhone((current) => ({ ...current, details }))} />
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
                <div>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <PhoneCatalogImage model={product.model} coverImage={product.image} label={product.model} width={240} className="h-16 w-16 shrink-0 rounded-lg bg-gray-50 object-contain p-1" />
                        <div>
                          <h3 className="text-lg font-bold text-gray-900">{product.model}</h3>
                          <p className="text-sm text-gray-600">{availableUnits} / {listedUnits.length} available · {product.units.length} physical units tracked</p>
                        </div>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${availableUnits > 0 ? 'bg-emerald-100 text-emerald-800' : listedUnits.length > 0 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'}`}>
                        {status}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {product.variants.map((variant) => {
                        const key = variantPriceKey(product, variant);
                        const variantUnits = product.units.filter((phone) => canonicalStorage(phone.storage) === variant.storageLabel);
                        const isListed = variantUnits.some((phone) => phone.isListed === true || (phone.isListed === undefined && phone.isAvailable === true));
                        const busy = busyVariantKey === key;
                        return (
                          <div key={variant.storageLabel} className={`w-full rounded-lg border p-3 ${variant.availableUnits > 0 ? 'border-emerald-200 bg-emerald-50' : variant.totalUnits > 0 ? 'border-amber-200 bg-amber-50' : 'border-gray-200 bg-gray-50'}`}>
                            <div className="grid gap-3 md:grid-cols-[minmax(12rem,1fr)_10rem_auto_auto_auto] md:items-end">
                              <div>
                                <p className="text-sm font-semibold text-gray-900">
                                  {variant.storageLabel} · {variant.availableUnits}/{variant.totalUnits} available
                                  {variant.totalUnits === 0 && variant.hiddenUnits > 0 ? ' · Hidden' : variant.totalUnits === 0 ? ' · No stock' : ''}
                                </p>
                                <p className="mt-1 text-xs text-gray-600">One customer price shared by every {variant.storageLabel} unit.</p>
                              </div>
                              <label className="text-xs font-semibold text-gray-700">Sell price (₹)
                                <input aria-label={`${product.model} ${variant.storageLabel} sell price`} type="number" min="0" step="1" value={variantPrices[key] ?? ''} onChange={(event) => setVariantPrices((current) => ({ ...current, [key]: event.target.value }))} className={`${inputClass} mt-1`} />
                              </label>
                              <button type="button" disabled={busy} onClick={() => handleVariantPriceSave(product, variant)} className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">{busy ? 'Saving…' : 'Save price'}</button>
                              <button type="button" disabled={busy} onClick={() => prepareVariantRestock(product, variant)} className="rounded-md border border-emerald-700 bg-white px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60">Add units</button>
                              <button type="button" disabled={busy} onClick={() => handleVariantListing(product, variant, !isListed)} className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">{isListed ? 'Hide variant' : 'Show variant'}</button>
                            </div>
                            {variantPriceConflicts[key] && <p className="mt-2 text-xs font-medium text-amber-800">Existing units have different prices. Save this value to set one price across the variant.</p>}
                          </div>
                        );
                      })}
                    </div>
                </div>
                <p className="mt-3 border-t border-gray-100 pt-3 text-xs text-gray-500">Physical units are tracked separately for stock and reservations. Set price and listing visibility once for each storage variant above.</p>
                <details className="mt-4 rounded-lg border border-gray-200 p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-gray-800">Review individual unit details</summary>
                  <div className="mt-3 flex flex-wrap gap-2">{product.units.map((phone) => <button key={phone._id} type="button" disabled={!phone.isAvailable} onClick={() => setReviewUnit(phone)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 disabled:opacity-50">{phone.storage} · #{phone._id.slice(-8).toUpperCase()}{!phone.isAvailable ? ' · Unavailable' : ''}</button>)}</div>
                  {reviewUnit && product.units.some((phone) => phone._id === reviewUnit._id) && <AdminListingDetailsEditor key={reviewUnit._id} phone={reviewUnit} onClose={() => setReviewUnit(null)} onSaved={() => { setReviewUnit(null); setMessage('Unit listing details saved.'); loadPhones(); }} />}
                </details>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
