import { useEffect, useRef, useState } from 'react';
import { getMyIdDocumentPreview } from '../api/orders';

export default function UploadedIdPreview() {
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return undefined;
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    getMyIdDocumentPreview().then((result) => {
      if (!result?.previewUrl || !['image/jpeg', 'image/png', 'application/pdf'].includes(result.mimeType)) {
        throw new Error('Unsupported preview');
      }
      if (active) setPreview(result);
    }).catch(() => {
      if (active) setError('Could not load the document. Please try again.');
    });
    return () => { active = false; };
  }, [open, attempt]);

  const close = () => {
    setOpen(false);
    setPreview(null);
    setError('');
  };

  return <>
    <button type="button" onClick={() => setOpen(true)} className="rounded-lg border border-emerald-700 px-4 py-2 font-semibold text-emerald-800 hover:bg-emerald-100">View uploaded document</button>
    {open && <dialog ref={dialog} onCancel={close} aria-labelledby="uploaded-id-title" className="m-auto max-h-[90vh] w-[min(92vw,42rem)] overflow-auto rounded-2xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/50">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="uploaded-id-title" className="text-xl font-bold">Uploaded ID document</h2>
        <button type="button" onClick={close} className="rounded border px-3 py-1 font-semibold">Close</button>
      </div>
      {!preview && !error && <p role="status">Loading document…</p>}
      {error && <div role="alert"><p className="text-red-700">{error}</p><button type="button" className="mt-2 font-semibold text-emerald-700 underline" onClick={() => { setError(''); setAttempt((value) => value + 1); }}>Try again</button></div>}
      {preview?.mimeType === 'application/pdf' && <>
        <iframe src={preview.previewUrl} title="Uploaded ID PDF preview" referrerPolicy="no-referrer" className="h-[60vh] w-full rounded border" />
        <a href={preview.previewUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-semibold text-emerald-700 underline">Open PDF preview</a>
      </>}
      {preview && ['image/jpeg', 'image/png'].includes(preview.mimeType) && <img src={preview.previewUrl} alt="Uploaded ID document" referrerPolicy="no-referrer" className="max-h-[60vh] w-full object-contain" onError={() => { setPreview(null); setError('Could not display the document. Please try again.'); }} />}
    </dialog>}
  </>;
}
