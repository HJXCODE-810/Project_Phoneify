import { useState } from 'react';
import { runAriaEvaluation } from '../api/admin';

export default function AdminAriaEvaluation() {
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    setBusy(true);
    setError('');
    try {
      setReport(await runAriaEvaluation());
    } catch {
      setError('Evaluation could not complete. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="text-xl font-semibold text-gray-900">ARIA tool evaluation</h2>
      <p className="text-sm text-gray-600">Run synthetic scenarios against the current tool policy. This checks tool behavior without calling a model.</p>
      <button onClick={run} disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white disabled:opacity-50">
        {busy ? 'Running…' : 'Run evaluation'}
      </button>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {report && <>
        <p role="status" className={`rounded-lg border px-4 py-3 text-sm font-semibold ${report.passed === report.total ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
          {report.passed} of {report.total} checks passed.
          {report.passed < report.total && <span className="ml-2 font-medium">{report.total - report.passed} failed.</span>}
        </p>
        <details className="rounded-lg border border-gray-200 bg-white text-gray-900">
          <summary className="cursor-pointer rounded-lg px-4 py-3 text-sm font-semibold text-gray-900 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700">Scenario results</summary>
          <div className="overflow-x-auto border-t border-gray-200">
            <table className="w-full text-left text-sm text-gray-800">
              <thead className="bg-gray-50 text-gray-700"><tr><th scope="col" className="px-4 py-3 font-semibold">Scenario</th><th scope="col" className="px-4 py-3 text-right font-semibold">Result</th></tr></thead>
              <tbody>{report.results.map((result) => <tr key={result.name} className="border-t border-gray-200">
                <td className="break-words px-4 py-3">{result.name}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right"><span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${result.passed ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-900'}`}>{result.passed ? 'Pass' : 'Fail'}</span></td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </>}
    </section>
  );
}
