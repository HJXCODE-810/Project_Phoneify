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
        <p role="status">{report.passed} of {report.total} checks passed.</p>
        <details>
          <summary className="cursor-pointer font-medium">Scenario results</summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr><th>Scenario</th><th>Result</th></tr></thead>
              <tbody>{report.results.map((result) => <tr key={result.name} className="border-t">
                <td className="py-2 pr-3">{result.name}</td>
                <td>{result.passed ? 'Pass' : 'Fail'}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </>}
    </section>
  );
}
