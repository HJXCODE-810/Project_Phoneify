import { useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { subscribeInstall, getInstallState, getServerInstallState, promptInstall } from '../pwa';

export default function InstallPage() {
  const state = useSyncExternalStore(subscribeInstall, getInstallState, getServerInstallState);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const install = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await promptInstall();
      setMessage(result === 'accepted' ? 'Installation requested. Follow your browser’s confirmation.' : 'You can install later using your browser menu.');
    } catch { setMessage('Could not open the install prompt. Try your browser’s install or Add to Home Screen option.'); }
    finally { setBusy(false); }
  };
  return <section className="bg-slate-50 px-5 py-12 text-slate-900 sm:py-20">
    <div className="mx-auto max-w-3xl">
      <img src="/pwa/icon-192.png" width="80" height="80" alt="" className="mb-6 rounded-2xl" />
      <p className="text-sm font-bold uppercase tracking-widest text-emerald-800">Phoneify on your phone</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">One tap from your home screen.</h1>
      <p className="mt-5 max-w-2xl text-lg text-slate-600">Install Phoneify to open it in its own app window. Browse phones and continue your trade-ins with the same account.</p>
      {state === 'installed' ? <p role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 font-semibold text-emerald-900">You’re using the installed Phoneify app.</p>
        : state === 'available' && <button type="button" disabled={busy} onClick={install} className="mt-6 rounded-xl bg-emerald-700 px-6 py-3 font-semibold text-white hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800 disabled:opacity-50">{busy ? 'Opening install…' : 'Install Phoneify'}</button>}
      {message && <p role="status" className="mt-4 text-sm text-slate-700">{message}</p>}
      {state !== 'installed' && <div className="mt-8 grid gap-5 sm:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-6"><h2 className="text-lg font-bold">Android & supported browsers</h2><p className="mt-3 text-slate-600">Open the browser menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. If available, you can also use the Install Phoneify button above.</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-6"><h2 className="text-lg font-bold">iPhone & iPad</h2><p className="mt-3 text-slate-600">Open Phoneify in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong> and confirm. Enable <strong>Open as Web App</strong> if your device offers it.</p></article>
      </div>}
      <p className="mt-6 text-sm text-slate-600">Installation options vary by browser and device. An internet connection is required for login, live inventory and order actions.</p>
      <Link to="/buy" className="mt-6 inline-block font-semibold text-emerald-800 underline underline-offset-4">Browse phones</Link>
    </div>
  </section>;
}
