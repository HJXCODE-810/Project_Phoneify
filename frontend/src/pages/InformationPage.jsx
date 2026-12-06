import { Link } from 'react-router-dom';

const content = {
  about: ['About Phoneify',
    'Phoneify helps customers trade in used phones for inspection and a final offer. After refurbishment, admins add ready-to-sell devices to Buy Inventory.',
    'Browse the Buy page for available storage variants, condition, price, and device details. Trade-in quotes can change after inspection and customer approval.'],
  privacy: ['Privacy information',
    'Phoneify uses account and contact details to sign you in, arrange pickup or delivery, and provide order updates. Device condition details support trade-in quotes and inspection.',
    'Identity documents are used for verification and are accessible through authorized workflows. Avoid putting identity numbers or other private information in device notes or public listing details.',
    'For account or data questions, use the support contact shown in the footer when available.'],
  terms: ['How orders work',
    'Trade-in quotes are initial estimates. Inspection findings and the approval or negotiation workflow determine the final agreed offer.',
    'Buy listings describe a storage variant, condition, and price. Submitting a purchase order reserves an available physical unit; availability is checked again when the order is placed.',
    'Review pickup, delivery, cancellation, and verification details in your dashboard. Trade-in payouts are currently processed manually after the required approvals and ID verification.'],
  cookies: ['Browser storage',
    'Phoneify stores the sign-in token, user profile, and session activity timestamps in local storage to manage your session. Signing out clears these session entries.',
    'Clearing browser storage signs you out. Your orders remain associated with your account on the server.'],
};

export default function InformationPage({ page }) {
  const [title, ...paragraphs] = content[page];
  return (
    <section className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-3xl font-bold">{title}</h1>
      {paragraphs.map((paragraph) => <p key={paragraph} className="mb-4 leading-relaxed text-gray-700">{paragraph}</p>)}
      <Link to="/buy" className="font-semibold text-emerald-700">Browse phones</Link>
    </section>
  );
}
