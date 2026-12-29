import { notify } from '../utils/dialogs';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../components/Button';
import {
  getSellPricingSnapshot,
  updateSellVariant,
  updateSellQuestionOption,
} from '../api/admin';

const SellPricingPage = ({ embedded = false }) => {
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState({ devices: [], questions: [] });
  const [variantDrafts, setVariantDrafts] = useState({});
  const [optionValueDrafts, setOptionValueDrafts] = useState({});
  const [optionTypeDrafts, setOptionTypeDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadSnapshot();
  }, []);

  const loadSnapshot = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getSellPricingSnapshot();
      const devices = data.devices || [];
      const questions = data.questions || [];
      setSnapshot({ devices, questions });

      const variantMap = {};
      devices.forEach((device) => {
        device.variants?.forEach((variant) => {
          variantMap[`${device._id}-${variant._id}`] = variant.approxPrice;
        });
      });
      setVariantDrafts(variantMap);

      const valueMap = {};
      const typeMap = {};
      questions.forEach((question) => {
        question.options?.forEach((option) => {
          const key = `${question._id}-${option.key}`;
          valueMap[key] = option.penaltyValue;
          typeMap[key] = option.penaltyType;
        });
      });
      setOptionValueDrafts(valueMap);
      setOptionTypeDrafts(typeMap);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load sell pricing data');
    } finally {
      setLoading(false);
    }
  };

  const handleVariantSave = async (deviceId, variantId) => {
    const key = `${deviceId}-${variantId}`;
    try {
      setSavingKey(key);
      await updateSellVariant(deviceId, variantId, { approxPrice: Number(variantDrafts[key]) });
      await loadSnapshot();
      setSavingKey('');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to update price');
      setSavingKey('');
    }
  };

  const handleOptionSave = async (questionId, optionKey) => {
    const key = `${questionId}-${optionKey}`;
    try {
      setSavingKey(key);
      await updateSellQuestionOption(questionId, optionKey, {
        penaltyType: optionTypeDrafts[key],
        penaltyValue: Number(optionValueDrafts[key]),
      });
      await loadSnapshot();
      setSavingKey('');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to update deduction');
      setSavingKey('');
    }
  };

  return (
    <div className={embedded ? "min-w-0" : "min-h-screen bg-gray-50 py-8 px-4"}>
      <div className="max-w-7xl mx-auto space-y-10">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.4em] text-emerald-500">Pricing console</p>
            <h1 className="text-2xl font-bold text-gray-900 mt-3">Trade-in base offers & rules</h1>
            <p className="text-gray-600 mt-2">Set what you offer customers for each storage variant and the deductions applied to their condition answers.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {!embedded && <Button type="button" className="bg-gray-200 text-gray-900 hover:bg-gray-300" onClick={() => navigate('/admin')}>
              ← Back to Admin
            </Button>}
            <Button type="button" className="bg-emerald-500 hover:bg-emerald-600" onClick={loadSnapshot}>
              Refresh data
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-red-700">{error}</div>
        )}

        {loading ? (
          <div className="h-64 rounded-3xl bg-white shadow animate-pulse" />
        ) : (
          <div className="space-y-10">
            <section className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 shadow-sm">
              <div className="mb-8">
                <p className="text-sm uppercase tracking-[0.4em] text-emerald-500">Devices</p>
                <h2 className="text-2xl font-bold text-gray-900 mt-2">Base trade-in offers</h2>
              </div>
              <div className="space-y-6">
                {snapshot.devices.map((device) => (
                  <div key={device._id} className="border border-gray-100 rounded-2xl p-4 sm:p-6">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-4">
                      <div>
                        <h3 className="text-xl font-semibold text-gray-900">{device.displayName || device.model}</h3>
                        <p className="text-sm text-gray-500">{device.tagline || 'Starting offer before condition deductions'}</p>
                      </div>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      {device.variants.map((variant) => {
                        const key = `${device._id}-${variant._id}`;
                        return (
                          <div key={variant._id} className="rounded-2xl border border-gray-200 p-4">
                            <div className="flex items-center justify-between mb-3">
                              <p className="text-sm uppercase tracking-wide text-gray-500">{variant.storageLabel}</p>
                              {variant.badge && (
                                <span className="text-xs px-3 py-1 rounded-full bg-emerald-100 text-emerald-700">{variant.badge}</span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                              <div className="min-w-0 flex-1">
                                <label className="text-xs text-gray-500">Base offer (₹)</label>
                                <input
                                  type="number"
                                  min={0}
                                  value={variantDrafts[key] ?? variant.approxPrice}
                                  onChange={(e) =>
                                    setVariantDrafts((draft) => ({
                                      ...draft,
                                      [key]: e.target.value,
                                    }))
                                  }
                                  className="w-full border border-gray-200 rounded-2xl px-4 py-2 mt-1 text-gray-900"
                                />
                              </div>
                              <Button
                                type="button"
                                disabled={savingKey === key}
                                className="bg-emerald-500 hover:bg-emerald-600"
                                onClick={() => handleVariantSave(device._id, variant._id)}
                              >
                                {savingKey === key ? 'Saving...' : 'Save'}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 shadow-sm">
              <div className="mb-8">
                <p className="text-sm uppercase tracking-[0.4em] text-emerald-500">Deduction rules</p>
                <h2 className="text-2xl font-bold text-gray-900 mt-2">Questionnaire penalties</h2>
              </div>
              <div className="space-y-6">
                {snapshot.questions.map((question) => (
                  <div key={question._id} className="border border-gray-100 rounded-2xl p-4 sm:p-6">
                    <div className="mb-4">
                      <h3 className="text-xl font-semibold text-gray-900">{question.title}</h3>
                      {question.description && (
                        <p className="text-sm text-gray-500">{question.description}</p>
                      )}
                    </div>
                    <div className="space-y-4">
                      {question.options.map((option) => {
                        const key = `${question._id}-${option.key}`;
                        return (
                          <div key={option.key} className="flex flex-col lg:flex-row lg:items-center gap-3 border border-gray-100 rounded-2xl p-4">
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-gray-900">{option.label}</p>
                              {option.description && (
                                <p className="text-sm text-gray-500">{option.description}</p>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                              <select
                                value={optionTypeDrafts[key] || 'flat'}
                                onChange={(e) =>
                                  setOptionTypeDrafts((draft) => ({
                                    ...draft,
                                    [key]: e.target.value,
                                  }))
                                }
                                className="border border-gray-200 rounded-2xl px-3 py-2 text-gray-900"
                              >
                                <option value="flat">Flat (₹)</option>
                                <option value="percent">% of base</option>
                              </select>
                              <input
                                type="number"
                                min={0}
                                value={optionValueDrafts[key] ?? option.penaltyValue}
                                onChange={(e) =>
                                  setOptionValueDrafts((draft) => ({
                                    ...draft,
                                    [key]: e.target.value,
                                  }))
                                }
                                className="border border-gray-200 rounded-2xl px-3 py-2 w-28 text-gray-900"
                              />
                              <Button
                                type="button"
                                disabled={savingKey === key}
                                className="bg-emerald-500 hover:bg-emerald-600"
                                onClick={() => handleOptionSave(question._id, option.key)}
                              >
                                {savingKey === key ? 'Saving...' : 'Save'}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};

export default SellPricingPage;
