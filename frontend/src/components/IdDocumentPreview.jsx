import { useEffect, useState } from 'react';

// Object URLs stay in this browser session and are released when the file changes.
export default function IdDocumentPreview({ file }) {
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return undefined;
    }
    let active = true;
    let objectUrl;

    const preparePreview = async () => {
      try {
        const isPdf = file.type === 'application/pdf';
        const isImage = ['image/jpeg', 'image/png'].includes(file.type);
        if (!isPdf && !isImage) throw new Error('Unsupported preview');
        if (isPdf && await file.slice(0, 5).text() !== '%PDF-') throw new Error('Invalid PDF');
        if (!active) return;
        // Give the PDF viewer an explicit PDF MIME type.
        const blob = isPdf ? new Blob([file], { type: 'application/pdf' }) : file;
        objectUrl = URL.createObjectURL(blob);
        setPreview({ file, url: objectUrl });
      } catch {
        if (active) setPreview({ file, unavailable: true });
      }
    };
    preparePreview();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  if (!file) return null;
  const current = preview?.file === file ? preview : null;

  return (
    <section className="mt-4" aria-label="ID document preview">
      <h3 className="mb-2 font-semibold text-gray-900">Document preview</h3>
      {!current && <p className="text-sm text-gray-600" role="status">Preparing preview...</p>}
      {current?.unavailable && <p className="text-sm text-gray-600" role="status">Preview unavailable. Please check the file format.</p>}
      {current?.url && (file.type === 'application/pdf' ? (
        <>
          <iframe src={current.url} title="Selected ID PDF preview" referrerPolicy="no-referrer" className="h-72 w-full rounded-xl border border-gray-200" />
          <a href={current.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-emerald-700 underline">Open PDF preview</a>
        </>
      ) : (
        <img src={current.url} alt="Selected ID document preview" referrerPolicy="no-referrer" onError={() => setPreview({ file, unavailable: true })} className="max-h-72 w-full rounded-xl border border-gray-200 bg-gray-50 object-contain" />
      ))}
    </section>
  );
}
