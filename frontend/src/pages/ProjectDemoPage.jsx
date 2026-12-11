import { useMemo, useState } from 'react';
import './ProjectDemoPage.css';

const caseId = 'PF-DEMO-001';

const timeline = [
  {
    stage: 'Seller estimate',
    owner: 'Seller + Phoneify pricing rules',
    amount: '₹20,000 estimated',
    detail: 'The seller answers the condition questions. The estimate keeps the configured pricing rules used for this quote.',
  },
  {
    stage: 'Doorstep inspection',
    owner: 'Assigned executive',
    amount: '₹18,500 proposed',
    detail: 'The executive records a cosmetic finding that differs from the seller’s answers. The saved rule snapshot explains the sample ₹1,500 adjustment.',
  },
  {
    stage: 'Negotiation + approval',
    owner: 'Seller + Phoneify admin',
    amount: '₹19,000 final approved',
    detail: 'The seller counters at ₹19,000, the admin accepts, and final approval records the agreed amount.',
  },
  {
    stage: 'ID + payout',
    owner: 'Phoneify admin / operator',
    amount: 'Manual payout',
    detail: 'The demo assumes ID verification is complete. The documented timing is 3–5 days after final price approval and ID verification; no payment gateway is represented.',
  },
  {
    stage: 'Refurbishment',
    owner: 'Operator responsibility in the proposed model',
    amount: 'Separate operation',
    detail: 'The phone is refurbished before resale intake. The repository does not identify a specific refurbishment provider.',
  },
  {
    stage: 'Resale intake',
    owner: 'Phoneify admin',
    amount: 'Explicit admin action',
    detail: 'After refurbishment, an admin creates a Buy inventory listing. Completing the trade-in does not automatically create stock.',
  },
];

const initialCosts = {
  resalePrice: 27500,
  sellerPayout: 19000,
  inspectionRefurbishment: 2000,
  logistics: 500,
  transactionCosts: 300,
  supportReserve: 500,
};

const costFields = [
  ['resalePrice', 'Resale price'],
  ['sellerPayout', 'Seller payout'],
  ['inspectionRefurbishment', 'Inspection + refurbishment'],
  ['logistics', 'Pickup + delivery'],
  ['transactionCosts', 'Transaction costs'],
  ['supportReserve', 'Expected support / return reserve'],
];

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

function formatRupees(value) {
  return rupees.format(Number.isFinite(value) ? value : 0);
}

function ProjectDemoPage() {
  const [costs, setCosts] = useState(initialCosts);
  const contribution = useMemo(() => (
    costs.resalePrice
    - costs.sellerPayout
    - costs.inspectionRefurbishment
    - costs.logistics
    - costs.transactionCosts
    - costs.supportReserve
  ), [costs]);

  const updateCost = (key, value) => {
    setCosts((current) => ({ ...current, [key]: value === '' ? 0 : Math.max(0, Number(value) || 0) }));
  };

  return (
    <div className="project-demo-page min-h-screen bg-[#f5f7f8] px-4 py-8 text-slate-900 sm:px-6 lg:px-8">
      <main className="mx-auto max-w-6xl">
        <header className="rounded-[2rem] bg-slate-950 px-6 py-8 text-white shadow-xl sm:px-10 sm:py-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-emerald-300/40 bg-emerald-300/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-emerald-200">Local project demo</span>
            <span className="rounded-full border border-white/15 px-3 py-1 text-xs font-semibold text-slate-300">Synthetic scenario · no live order</span>
          </div>
          <div className="mt-6 grid gap-8 lg:grid-cols-[1.5fr_0.8fr] lg:items-end">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-300">One phone · two sides of the trade</p>
              <h1 className="mt-3 max-w-3xl text-4xl font-black leading-tight tracking-tight sm:text-5xl">A recorded path from estimate to resale listing.</h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300">Follow synthetic case {caseId} through the operator-managed trade-in flow, then inspect the buyer listing and the assumptions behind one unit’s contribution.</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">Demo device</p>
              <p className="mt-2 text-xl font-bold">iPhone 13 · 128 GB</p>
              <p className="mt-1 text-sm text-slate-300">Scenario ID: {caseId}</p>
              <p className="mt-3 text-xs leading-5 text-slate-400">No customer identity, serial number, or IMEI is used on this page.</p>
            </div>
          </div>
        </header>

        <section className="project-demo-boundary mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6" aria-labelledby="demo-boundary-title">
          <h2 id="demo-boundary-title" className="project-demo-boundary-title font-bold text-amber-950">Project boundary</h2>
          <p className="mt-2 text-sm leading-6 text-amber-900">This page is a dev-only storyboard with editable illustrative assumptions. It does not call the API, create inventory, verify ID, or prove a live transaction. Trade-in orders and Buy inventory remain separate records in the current app; this scenario does not add a source-order link.</p>
        </section>

        <div className="mt-8 grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
          <section aria-labelledby="lifecycle-title">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">Phone lifecycle</p>
                <h2 id="lifecycle-title" className="mt-1 text-2xl font-black tracking-tight">Seller intake → buyer listing</h2>
              </div>
              <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm">All states are illustrative</span>
            </div>

            <ol className="space-y-3">
              {timeline.map((item, index) => (
                <li key={item.stage} className="project-demo-lifecycle-card relative rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  {index < timeline.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[2.15rem] top-[3.8rem] w-px bg-emerald-200" />}
                  <div className="relative flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-sm font-bold text-white">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-slate-950">{item.stage}</h3>
                          <p className="project-demo-owner mt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Owner · {item.owner}</p>
                        </div>
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-900">{item.amount}</span>
                      </div>
                      <p className="project-demo-detail mt-3 text-sm leading-6 text-slate-600">{item.detail}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>

            <article className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-950 p-5 text-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">Buyer view · after refurbishment</p>
                  <h3 className="mt-1 text-xl font-bold">iPhone 13 · 128 GB</h3>
                </div>
                <span className="rounded-full bg-emerald-300/15 px-3 py-1.5 text-sm font-bold text-emerald-100">In stock · 1 available</span>
              </div>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-white/10 pt-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-200">Admin-entered condition</p>
                  <p className="mt-1 font-semibold">Good · refurbished</p>
                </div>
                <p className="text-2xl font-black">{formatRupees(initialCosts.resalePrice)} <span className="text-xs font-medium text-emerald-200">illustrative price</span></p>
              </div>
              <dl className="mt-4 grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-white/5 p-3"><dt className="text-xs text-emerald-200">Battery health</dt><dd className="mt-1 text-sm font-semibold">Not provided</dd></div>
                <div className="rounded-xl bg-white/5 p-3"><dt className="text-xs text-emerald-200">Warranty</dt><dd className="mt-1 text-sm font-semibold">Not provided</dd></div>
              </dl>
              <p className="mt-3 text-xs leading-5 text-emerald-100/75">The listing shows details entered for this scenario. It does not imply independent certification or a warranty.</p>
            </article>
          </section>

          <aside className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="margin-title">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">Business model hypothesis</p>
              <h2 id="margin-title" className="mt-1 text-2xl font-black tracking-tight">Contribution per phone</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">Change these sample inputs to see the calculation. They are fictional scenario values, not Phoneify results or market research.</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {costFields.map(([key, label]) => (
                  <label key={key} className="block text-xs font-semibold text-slate-600">
                    {label} <span className="font-normal text-slate-400">(assumption)</span>
                    <div className="mt-1 flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-100">
                      <span className="text-sm text-slate-500">₹</span>
                      <input
                        aria-label={`${label} illustrative assumption in rupees`}
                        className="w-full border-0 bg-transparent px-2 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:ring-0"
                        type="number"
                        min="0"
                        step="100"
                        value={costs[key]}
                        onChange={(event) => updateCost(key, event.target.value)}
                      />
                    </div>
                  </label>
                ))}
              </div>
              <div className="mt-5 rounded-xl bg-slate-950 p-4 text-white">
                <p className="text-xs font-semibold uppercase tracking-[0.13em] text-slate-400">Illustrative contribution</p>
                <p className={`mt-1 text-3xl font-black ${contribution < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>{formatRupees(contribution)}</p>
                <p className="mt-2 text-xs leading-5 text-slate-400">Resale price − payout − inspection/refurbishment − logistics − transaction costs − support/return reserve</p>
              </div>
            </section>

            <section className="rounded-2xl border border-sky-200 bg-sky-50 p-5 sm:p-6" aria-labelledby="ops-title">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-800">Pitch decisions to confirm</p>
              <h2 id="ops-title" className="mt-1 text-xl font-black tracking-tight text-slate-950">Define the operating boundary</h2>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-700">
                <li><strong>Legal ownership:</strong> the exact point when title or possession passes to Phoneify is not established in the repository.</li>
                <li><strong>Refurbishment:</strong> the proposed operator is accountable; name the actual provider before presenting a launch commitment.</li>
                <li><strong>Service area + delivery:</strong> no launch locality or delivery provider is specified in this demo.</li>
              </ul>
            </section>
          </aside>
        </div>

        <footer className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-600">
          <strong className="text-slate-900">What this prototype supports:</strong> a coherent project explanation and a repeatable synthetic scenario. It does not replace buyer/seller interviews, a live product walkthrough, or an admin action linking a completed trade-in to a resale unit.
        </footer>
      </main>
    </div>
  );
}

export default ProjectDemoPage;
