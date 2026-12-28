import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { closeDialog, getCurrentDialog, subscribeDialogs } from '../utils/dialogs';

function presentation(dialog) {
  if (dialog.type === 'confirm') return { title: 'Please confirm', tone: 'warning', icon: '!' };
  if (dialog.type === 'prompt') return { title: 'Enter details', tone: 'info', icon: '✎' };
  const message = dialog.message.toLowerCase();
  if (message.includes('failed') || message.includes('already registered') || message.includes('invalid') || message.includes('error')) {
    return { title: 'Something needs attention', tone: 'error', icon: '!' };
  }
  if (message.includes('expired') || message.includes('please') || message.includes('⚠')) {
    return { title: 'Phoneify notice', tone: 'warning', icon: '!' };
  }
  if (message.includes('✅') || message.includes('success') || message.includes('welcome')) {
    return { title: 'Success', tone: 'success', icon: '✓' };
  }
  return { title: 'Phoneify notice', tone: 'info', icon: 'i' };
}

const tones = {
  success: 'bg-emerald-100 text-emerald-800',
  warning: 'bg-amber-100 text-amber-800',
  error: 'bg-red-100 text-red-700',
  info: 'bg-emerald-100 text-emerald-800',
};

function DialogContent({ dialog }) {
  const ref = useRef(null);
  const [value, setValue] = useState(dialog.initialValue || '');
  const { title, tone, icon } = presentation(dialog);
  const finish = (accepted) => closeDialog(dialog.id, dialog.type === 'prompt' ? (accepted ? value : null) : accepted);

  useEffect(() => {
    const element = ref.current;
    const previous = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  return <dialog ref={ref} aria-labelledby="phoneify-dialog-title" aria-describedby="phoneify-dialog-message"
    onCancel={(event) => { event.preventDefault(); finish(false); }}
    className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-gray-950/55">
    <form onSubmit={(event) => { event.preventDefault(); finish(true); }} className="p-6">
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl font-bold ${tones[tone]}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-emerald-700">Phoneify</p>
          <h2 id="phoneify-dialog-title" className="text-xl font-bold">{title}</h2>
        </div>
      </div>
      <p id="phoneify-dialog-message" className="mt-4 whitespace-pre-wrap break-words text-sm leading-6 text-gray-700">{dialog.message.replace(/^[✅❌⚠🔒]\uFE0F?\s*/u, '')}</p>
      {dialog.type === 'prompt' && <input aria-label="Your response" autoFocus value={value} onChange={(event) => setValue(event.target.value)}
        className="mt-4 w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:ring-2 focus:ring-emerald-500" />}
      <div className="mt-6 flex justify-end gap-3">
        {dialog.type !== 'notice' && <button type="button" onClick={() => finish(false)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-emerald-500">Cancel</button>}
        <button type="submit" className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-500">{dialog.type === 'confirm' ? 'Confirm' : 'OK'}</button>
      </div>
    </form>
  </dialog>;
}

export default function PhoneifyDialog() {
  const dialog = useSyncExternalStore(subscribeDialogs, getCurrentDialog, () => null);
  return dialog ? <DialogContent key={dialog.id} dialog={dialog} /> : null;
}
