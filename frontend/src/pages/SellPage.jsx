import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Button from '../components/Button';
import { getUser } from '../api/client';
import { fetchSellCatalog, fetchSellQuestions, requestSellQuote, submitSellRequest, fetchAvailableSlots } from '../api/sell';
import { computeLocalSellQuote, validateSellAnswers, toggleSellAnswer } from '../utils/sellPricing';
import androidIcon from '../assets/images/android.png';
import appleIcon from '../assets/images/apple.png';
import PhoneCatalogImage from '../components/PhoneCatalogImage';
import TradeInPreview from '../components/TradeInPreview';
import { getQueryUserId, queryKeys } from '../utils/queryKeys';

const shimmerBg = 'bg-gradient-to-br from-emerald-500/10 to-teal-500/20';

const SellPage = () => {
  const user = getUser();
  const queryClient = useQueryClient();
  const submissionKey = useRef(crypto.randomUUID());
  const [scheduleState, setScheduleState] = useState('');
  const sellOrdersQueryKey = queryKeys.memberSellOrders(getQueryUserId(user));
  const sellFlowQuery = useQuery({
    queryKey: queryKeys.sellCatalogFlow,
    queryFn: async () => {
      const [catalogResponse, questionsResponse, slotsResponse] = await Promise.all([
        fetchSellCatalog(),
        fetchSellQuestions(),
        fetchAvailableSlots(),
      ]);
      return {
        catalog: catalogResponse.devices || [],
        questions: questionsResponse.questions || [],
        availableDates: slotsResponse.dates || [],
      };
    },
    staleTime: 0,
  });
  const catalog = sellFlowQuery.data?.catalog || [];
  const questions = sellFlowQuery.data?.questions || [];
  const availableDates = sellFlowQuery.data?.availableDates || [];
  const catalogLoading = sellFlowQuery.isLoading;
  const catalogError = sellFlowQuery.isError
    ? sellFlowQuery.error?.response?.data?.message || 'Failed to load sell catalog. Please try again.'
    : '';
  const [selectedDeviceId, setSelectedDeviceId] = useState(null);
  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [answers, setAnswers] = useState({});
  const [lockedQuote, setLockedQuote] = useState(null);
  const [step, setStep] = useState('selectOS'); // Device -> condition -> estimate -> pickup details -> review -> success
  const [loading, setLoading] = useState({ quote: false, submit: false });
  const [error, setError] = useState('');
  const [questionIssues, setQuestionIssues] = useState([]);
  const stepRef = useRef(null);
  const submittingRef = useRef(false);
  useEffect(() => {
    if (step === 'selectOS') return;
    const frame = window.requestAnimationFrame(() => {
      stepRef.current?.focus({ preventScroll: true });
      stepRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [step]);

  const showAnswerIssues = (issues) => {
    setQuestionIssues(issues);
    setError('Please complete the highlighted condition sections.');
    window.requestAnimationFrame(() => {
      const field = document.getElementById(`condition-${issues[0].questionKey}`);
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
  };
  const [selectedDate, setSelectedDate] = useState('');
  const [form, setForm] = useState({
    // Do not use signup `address` — require user to enter pickup address during sell flow
    pickupAddress: '',
    declaredImeiNumber: '',
    declaredImeiSkipped: false,
    notes: '',
  });
  const [useAlternateEmail, setUseAlternateEmail] = useState(false);
  const [alternateEmail, setAlternateEmail] = useState('');

  const selectedDevice = catalog.find((device) => device._id === selectedDeviceId) || null;
  const selectedVariant = selectedDevice?.variants?.find((variant) => variant._id === selectedVariantId) || null;

  const handleOSSelect = (os) => {
    if (os === 'android') {
      const supportPhone = import.meta.env.VITE_SUPPORT_PHONE?.trim();
      if (supportPhone) {
        window.location.href = `tel:${supportPhone}`;
      } else {
        setError('Android trade-ins are not available yet. Please contact Phoneify support.');
      }
    } else {
      setStep('selectModel');
    }
  };

  const quotePreview = useMemo(() => {
    if (!selectedVariant) return null;
    return computeLocalSellQuote(selectedVariant.approxPrice, questions, answers);
  }, [selectedVariant, questions, answers]);

  const handleDeviceSelect = (deviceId) => {
    setSelectedDeviceId(deviceId);
    setSelectedVariantId(null);
    setAnswers({});
    setLockedQuote(null);
    setStep('selectVariant');
    setError('');
  };

  const handleVariantSelect = (variantId) => {
    setSelectedVariantId(variantId);
    setError('');
  };

  const handleProceedToEvaluate = () => {
    if (!selectedVariantId) {
      setError('Please select a storage option');
      return;
    }
    setStep('evaluate');
  };

  const handleAnswerToggle = (question, optionKey) => {
    setAnswers((prev) => ({ ...prev, [question.key]: toggleSellAnswer(question, prev[question.key], optionKey) }));
    setQuestionIssues((prev) => prev.filter((issue) => issue.questionKey !== question.key));
    setLockedQuote(null);
    setError('');
  };

  const handleLockQuote = async () => {
    if (!selectedDevice || !selectedVariant) return;
    const issues = validateSellAnswers(answers, questions);
    if (issues.length) { showAnswerIssues(issues); return; }
    if (!questions.length) { setError('Condition questions are unavailable. Please reload and try again.'); return; }
    try {
      setError('');
      setLoading((state) => ({ ...state, quote: true }));
      const { quote } = await requestSellQuote({
        deviceId: selectedDevice._id,
        variantId: selectedVariant._id,
        answers,
      });
      setLockedQuote(quote);
      setStep('quote');
    } catch (err) {
      const issues = err.response?.data?.issues;
      if (issues?.length) showAnswerIssues(issues);
      else setError(err.response?.data?.message || 'Unable to calculate estimate');
    } finally {
      setLoading((state) => ({ ...state, quote: false }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDevice || !selectedVariant) return;
    setError('');
    if (step !== 'review') return;
    if (submittingRef.current) return;
    const issues = validateSellAnswers(answers, questions);
    if (issues.length) { setStep('evaluate'); showAnswerIssues(issues); return; }
    submittingRef.current = true;
    try {
      setLoading((state) => ({ ...state, submit: true }));
      const accessoriesArray = Array.isArray(answers.accessories)
        ? answers.accessories
        : answers.accessories
        ? [answers.accessories]
        : [];
      
      // Validate slot selection
      if (!selectedDate) {
        setError('Please select a pickup date');
        setLoading((state) => ({ ...state, submit: false }));
        return;
      }
      
      const selectedSlot = availableDates.find((dateOption) => dateOption.date === selectedDate);

      const payload = {
        deviceId: selectedDevice._id,
        variantId: selectedVariant._id,
        answers,
        expectedEstimate: { basePrice: lockedQuote?.basePrice, calculatedPrice: lockedQuote?.calculatedPrice },
        customerName: user?.name || 'Customer',
        pickupAddress: form.pickupAddress,
        declaredImeiNumber: form.declaredImeiSkipped ? '' : form.declaredImeiNumber.trim(),
        declaredImeiSkipped: form.declaredImeiSkipped,
        contactEmail: useAlternateEmail ? alternateEmail : (user?.email || ''),
        payoutMethod: 'UPI (manual payout)',
        preferredSlot: selectedSlot?.dayName || 'Flexible window',
        pickupDate: selectedDate,
        submissionKey: submissionKey.current,
        notes: form.notes,
        accessories: accessoriesArray,
      };
      const response = await submitSellRequest(payload);
      await queryClient.invalidateQueries({ queryKey: sellOrdersQueryKey });
      setLockedQuote(response.quote || lockedQuote);
      setScheduleState(response.order?.tradeInDetails?.schedule?.state || 'needs-admin-review');
      setStep('success');

    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit request');
      if (err.response?.status === 409) { setLockedQuote(null); setStep('evaluate'); }
    } finally {
      submittingRef.current = false;
      setLoading((state) => ({ ...state, submit: false }));
    }
  };

  const renderQuestion = (question) => {
    const value = answers[question.key];
    return (
      <fieldset key={question.key} id={`condition-${question.key}`} tabIndex={-1} aria-describedby={`condition-error-${question.key}`} className="scroll-mt-24 bg-white border border-gray-200 rounded-2xl p-6 shadow-sm focus:outline-emerald-600">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h4 className="text-xl font-semibold text-gray-900">{question.title}</h4>
            {question.description && <p className="text-gray-600 text-sm mt-1">{question.description}</p>}
          </div>
        </div>
        <p className="mb-3 text-xs text-gray-600">{question.multiSelect ? 'Select all that apply; explicitly confirm no issues or accessory availability.' : 'Choose one answer.'}</p>
        <p id={`condition-error-${question.key}`} className="mb-3 text-sm font-medium text-red-700">{questionIssues.find((issue) => issue.questionKey === question.key)?.message}</p>
        <div className="grid gap-3 md:grid-cols-2">
          {question.options.map((option) => {
            const isSelected = question.multiSelect
              ? Array.isArray(value) && value.includes(option.key)
              : value === option.key;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleAnswerToggle(question, option.key)}
                className={`text-left rounded-2xl border px-5 py-4 transition-all duration-200 ${
                  isSelected
                    ? 'border-emerald-500 bg-emerald-50 shadow-sm'
                    : 'border-gray-200 bg-white hover:border-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-gray-900">{option.label}</p>
                  {isSelected && (
                    <span className="text-emerald-600 text-sm font-semibold">Selected</span>
                  )}
                </div>
                {option.description && (
                  <p className="text-gray-600 text-sm mt-2">{option.description}</p>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  };

  return (
    <div className="bg-white min-h-screen">
      <section className="bg-gradient-to-br from-gray-900 via-black to-gray-800 text-white py-24 px-6">
        <div className="max-w-5xl mx-auto text-center">
          <p className="uppercase tracking-[0.4em] text-sm text-emerald-300 mb-6">Sell Phone</p>
          <h1 className="text-5xl md:text-6xl font-bold leading-tight mb-6">
            Trade in your phone with a clear estimate.
          </h1>
          <p className="text-lg md:text-xl text-white/80 max-w-3xl mx-auto">
            Get the best value for your iPhone with our concierge-style pickup service.
            Answer condition questions for an estimated offer. The final amount follows inspection, agreement and admin approval.
          </p>
        </div>
      </section>

      <section className="container mx-auto px-6 py-16">
        <div className="text-center mb-12">
          <h2 className="text-4xl font-bold text-gray-900 mb-4">How Phoneify Sell Flow Works</h2>
          <p className="text-lg text-gray-600">Estimate, inspection and approval.</p>
        </div>
        <div className="grid gap-8 md:grid-cols-3">
          {[{
            title: 'Check approximate price',
            text: 'Choose your model and storage to see the base trade-in offer.',
            icon: '💸',
          }, {
            title: 'Tell us the condition',
            text: 'Pick quick toggles for screen, body, functional issues, and accessories. Price adjusts instantly.',
            icon: '📋',
          }, {
            title: 'Review estimate & book pickup',
            text: 'Book an inspection. You can accept or negotiate the admin offer afterward.',
            icon: '🚀',
          }].map((item) => (
            <div key={item.title} className="text-center">
              <div className="text-5xl mb-4">{item.icon}</div>
              <h3 className="text-2xl font-bold text-gray-900 mb-3">{item.title}</h3>
              <p className="text-gray-600">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      <div ref={stepRef} tabIndex={-1} aria-label="Trade-in step" className="scroll-mt-20 focus:outline-none">
      {error && step !== 'selectOS' && <p role="alert" className="mx-auto max-w-4xl rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      {/* Step 0: Select OS */}
      {step === 'selectOS' && (
        <section className="bg-gray-50 py-16 px-6">
          <div className="max-w-4xl mx-auto">
            {catalogLoading && (
              <div className="text-center py-12">
                <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-solid border-emerald-500 border-r-transparent"></div>
                <p className="mt-4 text-gray-600">Loading data...</p>
              </div>
            )}
            {(catalogError || error) && !catalogLoading && (
              <div className="mb-8 rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-red-700">
                {catalogError || error}
                <button
                  type="button"
                  onClick={() => sellFlowQuery.refetch()}
                  className="ml-4 text-red-800 underline hover:text-red-900"
                >
                  Retry
                </button>
              </div>
            )}
            {!catalogLoading && !catalogError && !error && (
              <>
                <div className="text-center mb-10">
                  <p className="uppercase text-sm tracking-[0.3em] text-emerald-500 mb-2">Step 1</p>
                  <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">Which phone are you selling?</h2>
                  <p className="text-gray-600 mt-2">Choose your device operating system</p>
                </div>

            <div className="grid gap-6 md:grid-cols-2">
              {/* Android Option */}
              <button
                type="button"
                onClick={() => handleOSSelect('android')}
                className="group bg-white rounded-3xl border-2 border-gray-200 hover:border-emerald-500 p-10 transition-all duration-300 hover:shadow-xl text-center"
              >
                <div className="w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-6">
                  <img src={androidIcon} alt="Android" className="w-full h-full object-contain" />
                </div>
                <h3 className="text-2xl font-bold text-gray-900 mb-3">Android</h3>
                <p className="text-gray-600">Call us to get a quote for your Android device</p>
              </button>

              {/* Apple Option */}
              <button
                type="button"
                onClick={() => handleOSSelect('apple')}
                className="group bg-white rounded-3xl border-2 border-gray-200 hover:border-emerald-500 p-10 transition-all duration-300 hover:shadow-xl text-center"
              >
                <div className="w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-6">
                  <img src={appleIcon} alt="Apple" className="w-full h-full object-contain" />
                </div>
                <h3 className="text-2xl font-bold text-gray-900 mb-3">Apple iPhone</h3>
                <p className="text-gray-600">Get instant quote online for your iPhone</p>
              </button>
            </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* Step 2: Select iPhone Model */}
      {step === 'selectModel' && (
        <section className="bg-gray-50 py-16 px-6">
          <div className="max-w-6xl mx-auto">
            <button
              type="button"
              onClick={() => setStep('selectOS')}
              className="mb-8 text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-2"
            >
              ← Back to OS selection
            </button>
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-10">
              <div>
                <p className="uppercase text-sm tracking-[0.3em] text-emerald-500 mb-2">Step 2</p>
                <h2 className="text-3xl md:text-4xl font-bold text-gray-900">Pick the iPhone you are selling</h2>
                <p className="text-gray-600 mt-2">Select your iPhone model to continue</p>
              </div>
            </div>

            {(catalogError || error) && (
              <div className="mb-8 rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-red-700">
                {catalogError || error}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    sellFlowQuery.refetch();
                  }}
                  className="ml-4 text-red-800 underline hover:text-red-900"
                >
                  Retry
                </button>
              </div>
            )}

            {catalogLoading ? (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {[1,2,3,4,5,6].map(i => (
                  <div key={i} className={`rounded-3xl h-32 animate-pulse ${shimmerBg}`} />
                ))}
              </div>
            ) : catalog.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-3xl border border-gray-200">
                <p className="text-gray-600 mb-4">No iPhone models available at the moment.</p>
                <button 
                  onClick={() => sellFlowQuery.refetch()}
                  className="text-emerald-600 hover:text-emerald-700 underline"
                >
                  Refresh models
                </button>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {catalog.map((device) => {
                  return (
                    <button
                      key={device._id}
                      type="button"
                      onClick={() => handleDeviceSelect(device._id)}
                      className="flex items-center gap-4 rounded-2xl border-2 p-4 transition-all duration-200 bg-white border-gray-200 hover:border-emerald-500 hover:shadow-lg text-left group"
                    >
                      {/* iPhone Image */}
                      <div className="flex-shrink-0 w-16 h-20 flex items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-gray-50 to-gray-100">
                        <PhoneCatalogImage
                          model={device.model}
                          coverImage={device.coverImage}
                          label={device.displayName || device.model}
                          width={360}
                          className="h-16 w-14 object-contain transition-transform duration-300 group-hover:scale-110"
                        />
                      </div>
                      
                      {/* Device Info */}
                      <div className="flex-1 min-w-0">
                        {/* Device Name */}
                        <h3 className="text-base font-bold text-gray-900 mb-1 truncate">
                          {device.displayName || device.model}
                        </h3>
                        
                        {/* Tagline */}
                        {device.tagline && (
                          <p className="text-xs text-gray-500 mt-1 italic truncate">{device.tagline}</p>
                        )}
                      </div>

                      {/* Arrow Icon */}
                      <div className="flex-shrink-0">
                        <svg className="w-5 h-5 text-gray-400 group-hover:text-emerald-500 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Step 2: Select Storage Variant */}
      {step === 'selectVariant' && selectedDevice && (
        <section className="bg-gray-50 py-16 px-6">
          <div className="max-w-4xl mx-auto">
            <button
              type="button"
              onClick={() => {
                setStep('selectModel');
                setSelectedDeviceId(null);
                setSelectedVariantId(null);
              }}
              className="mb-8 text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-2"
            >
              ← Back to models
            </button>

            <div className="text-center mb-10">
              <p className="uppercase text-sm tracking-[0.3em] text-emerald-500 mb-2">Step 3</p>
              <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">
                {selectedDevice.displayName || selectedDevice.model}
              </h2>
            </div>

            {error && (
              <div className="mb-8 rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-red-700">
                {error}
              </div>
            )}

            <div className="bg-white rounded-3xl p-8 shadow-lg border border-gray-200">
              <h3 className="text-xl font-semibold text-gray-900 mb-6">Choose storage capacity</h3>
              <div className="grid gap-4 md:grid-cols-2 mb-8">
                {selectedDevice.variants.map((variant) => (
                  <button
                    key={variant._id}
                    type="button"
                    onClick={() => handleVariantSelect(variant._id)}
                    className={`rounded-2xl border-2 p-6 text-left transition-all duration-200 ${
                      selectedVariantId === variant._id
                        ? 'border-emerald-500 bg-emerald-50 shadow-md'
                        : 'border-gray-200 bg-white hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-2xl font-bold text-gray-900">{variant.storageLabel}</h4>
                      {variant.badge && (
                        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-yellow-100 text-yellow-700">
                          {variant.badge}
                        </span>
                      )}
                    </div>
                    {selectedVariantId === variant._id && (
                      <>
                        <p className="text-gray-600 text-sm mb-4">Base trade-in offer</p>
                        <div className="flex items-center justify-between">
                          <p className="text-3xl font-bold text-emerald-600">
                            ₹{variant.approxPrice.toLocaleString('en-IN')}
                          </p>
                          <span className="text-emerald-600 font-semibold">Selected ✓</span>
                        </div>
                      </>
                    )}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                disabled={!selectedVariantId}
                className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:bg-gray-300"
                onClick={handleProceedToEvaluate}
              >
                Describe condition →
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Step 3: Condition Evaluation */}
      {step === 'evaluate' && selectedVariant && (
        <section className="container mx-auto px-6 py-16">
          <button
            type="button"
            onClick={() => setStep('selectVariant')}
            className="mb-8 text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-2"
          >
            ← Back to storage selection
          </button>
          
          <div className="max-w-7xl mx-auto">
            <div className="mb-10 text-center">
              <p className="uppercase text-sm tracking-[0.3em] text-emerald-500 mb-2">Condition</p>
              <h3 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">Tell us about the condition</h3>
              <p className="text-gray-600">Answer a few questions about your device condition to get accurate pricing.</p>
            </div>

            <div className="grid lg:grid-cols-[2fr_1fr] gap-6">
              {/* Left Side - Form Sections */}
              <div className="condition-questions space-y-6 min-w-0">
                {!questions.length && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-900">Condition questions are unavailable. Please reload before continuing.</p>}
                {questions.map(renderQuestion)}

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-4 lg:sticky bottom-4 bg-white p-4 rounded-2xl border-2 border-gray-200 shadow-lg">
                  <Button
                    type="button"
                    className="flex-1 bg-gray-200 text-gray-900 hover:bg-gray-300"
                    onClick={() => { setAnswers({}); setQuestionIssues([]); setError(''); setLockedQuote(null); }}
                  >
                    Reset All Answers
                  </Button>
                  <Button
                    type="button"
                    disabled={loading.quote || !questions.length}
                    className="flex-1 bg-emerald-500 hover:bg-emerald-600 disabled:bg-gray-400"
                    onClick={handleLockQuote}
                  >
                    {loading.quote ? 'Calculating…' : 'Get estimated offer →'}
                  </Button>
                </div>
              </div>

              {/* Right Side - Device Summary */}
              <div className="contents lg:block lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto lg:rounded-3xl">
                <TradeInPreview answers={answers} />
                <div className="bg-gradient-to-br from-emerald-600 to-teal-600 text-white rounded-3xl p-6 shadow-xl">
                  <div className="mb-6">
                    <p className="text-emerald-100 text-xs uppercase tracking-wider mb-2">Your Device</p>
                    <h4 className="text-2xl font-bold mb-1">{selectedDevice.displayName || selectedDevice.model}</h4>
                    <p className="text-emerald-100 text-sm">{selectedVariant.storageLabel}</p>
                  </div>

                  <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-4 mb-6">
                    <p className="text-emerald-100 text-xs uppercase tracking-wider mb-2">Base Price</p>
                    <p className="text-3xl font-black">₹{selectedVariant.approxPrice.toLocaleString('en-IN')}</p>
                    <p className="text-emerald-100 text-xs mt-2">
                      Estimated offer follows your answers; final approval follows inspection.
                    </p>
                  </div>

                  {/* Condition Summary */}
                  <div className="space-y-4">
                    <p className="text-emerald-100 text-xs uppercase tracking-wider">Selected Conditions</p>
                    
                    {Object.entries(answers).map(([key, value]) => {
                      const question = questions.find(q => q.key === key);
                      if (!question) return null;
                      
                      const selectedOptions = question.multiSelect
                        ? (Array.isArray(value) ? value : [value]).map(v => 
                            question.options.find(opt => opt.key === v)?.label
                          ).filter(Boolean)
                        : [question.options.find(opt => opt.key === value)?.label].filter(Boolean);

                      if (selectedOptions.length === 0) return null;

                      return (
                        <div key={key} className="bg-white/10 backdrop-blur-sm rounded-xl p-3">
                          <p className="text-white text-xs font-semibold mb-1">{question.title}</p>
                          <div className="flex flex-wrap gap-1">
                            {selectedOptions.map((label, idx) => (
                              <span key={idx} className="text-emerald-100 text-xs bg-white/20 px-2 py-1 rounded">
                                {label}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}

                    {Object.keys(answers).length === 0 && (
                      <p className="text-emerald-100 text-sm italic">No conditions selected yet</p>
                    )}
                  </div>

                  <div className="mt-6 pt-6 border-t border-white/20">
                    <p className="text-emerald-100 text-xs">
                      💡 Your estimate will be calculated after all condition answers are complete.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Step 5: Locked Quote */}
      {lockedQuote && step === 'quote' && (
        <section className="bg-emerald-50 py-16 px-6">
          <div className="max-w-4xl mx-auto bg-white rounded-3xl shadow-xl border border-emerald-100 p-10 text-center">
            <p className="text-sm uppercase tracking-[0.4em] text-emerald-500">Estimate</p>
            <h3 className="text-4xl font-bold text-gray-900 mt-4 mb-6">Your estimated trade-in offer</h3>
            <p className="text-gray-600 mb-6">Subject to inspection, customer agreement and final admin approval.</p>
            <div className="text-6xl font-black text-emerald-600 mb-6">₹{lockedQuote.calculatedPrice.toLocaleString('en-IN')}</div>
            <dl className="mb-6 space-y-2 text-left text-sm text-gray-900"><div className="flex justify-between"><dt>Base trade-in offer</dt><dd>₹{lockedQuote.basePrice.toLocaleString('en-IN')}</dd></div>{lockedQuote.breakdown.map((item, index) => <div key={index} className="flex justify-between gap-3"><dt>{item.label}</dt><dd>−₹{item.deduction.toLocaleString('en-IN')}</dd></div>)}</dl>
            <button type="button" onClick={() => setStep('evaluate')} className="mb-4 block text-emerald-800 underline">Edit condition answers</button>
            <Button
              type="button"
              className="bg-emerald-500 hover:bg-emerald-600"
              onClick={() => setStep('details')}
            >
              Continue to pickup details
            </Button>
          </div>
        </section>
      )}

      {/* Step 6: Pickup Details */}
      {step === 'details' && (
        <section className="container mx-auto px-6 py-16">
          <div className="max-w-3xl mx-auto">
            <button
              type="button"
              onClick={() => setStep('quote')}
              className="mb-8 text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-2"
            >
              ← Back to estimate
            </button>
            <div className="mb-10 text-center">
              <p className="text-sm uppercase tracking-[0.4em] text-emerald-500">Pickup details</p>
              <h3 className="text-3xl font-bold text-gray-900 mt-2">Pickup details</h3>
              <p className="text-gray-600 mt-2">Choose a pickup date within the next seven days, enter the IMEI if known, and provide your address.</p>
            </div>
            <form onSubmit={(event) => { event.preventDefault(); if (!selectedDate) { setError('Choose a pickup date.'); return; } setStep('review'); }} className="bg-white border border-gray-200 rounded-3xl p-10 shadow-lg space-y-6">
              {/* Date Selection */}
              <div className="mb-8">
                <label className="block text-lg font-semibold text-gray-900 mb-4">
                  📅 Select Date
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {availableDates.map((dateOption) => (
                    <button
                      key={dateOption.date}
                      type="button"
                      onClick={() => setSelectedDate(dateOption.date)}
                      className={`rounded-xl border-2 p-4 text-left transition-all duration-200 ${
                        selectedDate === dateOption.date
                          ? 'border-emerald-500 bg-emerald-50 shadow-md'
                          : 'border-gray-200 bg-white hover:border-emerald-300'
                      }`}
                    >
                      <p className="font-semibold text-gray-900">{dateOption.dayName}</p>
                      <p className="text-sm text-gray-600 mt-1">{dateOption.date}</p>
                      <p className={`text-xs mt-1 ${dateOption.available ? 'text-emerald-700' : 'text-amber-700'}`}>{dateOption.available ? 'Executive capacity available now' : 'Team will confirm availability'}</p>
                      {selectedDate === dateOption.date && (
                        <p className="text-emerald-600 text-sm font-semibold mt-2">Selected ✓</p>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Selected Date Display */}
              {selectedDate && (
                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4">
                  <p className="text-sm font-semibold text-blue-800 mb-1">Requested pickup day</p>
                  <p className="text-gray-900 font-semibold">
                    {availableDates.find(d => d.date === selectedDate)?.dayName}
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2" htmlFor="trade-in-imei">
                  Device IMEI number
                </label>
                <input
                  id="trade-in-imei"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  pattern="[0-9]{15}"
                  maxLength={15}
                  minLength={15}
                  disabled={form.declaredImeiSkipped}
                  value={form.declaredImeiNumber}
                  onChange={(event) => setForm((prev) => ({
                    ...prev,
                    declaredImeiNumber: event.target.value.replace(/[^0-9]/g, '').slice(0, 15),
                  }))}
                  className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="Enter the 15-digit IMEI"
                  required={!form.declaredImeiSkipped}
                />
                <label className="mt-3 flex items-start gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={form.declaredImeiSkipped} onChange={(event) => setForm(prev => ({ ...prev, declaredImeiSkipped: event.target.checked, declaredImeiNumber: '' }))} className="mt-1 accent-emerald-600" />
                  I cannot find my IMEI. Let the executive verify it during pickup.
                </label>
                <p className="mt-2 text-xs text-gray-600">Physical IMEI verification is required before the trade-in can be completed.</p>
                <details className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-gray-800">How to find your IMEI</summary>
                  <div className="mt-3 space-y-3 text-sm text-gray-700">
                    <p><strong>iPhone:</strong> Open Settings → General → About, then scroll to IMEI.</p>
                    <p><strong>Android:</strong> Open Settings → About phone and look for IMEI. On supported phones, open the Phone app and dial <span className="font-mono font-semibold">*#06#</span>.</p>
                    <p>If two IMEIs are shown, enter <strong>IMEI 1</strong>. Enter the 15-digit IMEI, not the serial number or EID. If the phone cannot be opened, check its original box label.</p>
                    <p className="text-xs text-gray-600">The assigned executive and admin use this number to confirm the device at pickup.</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      <a href="https://support.apple.com/en-us/108037" target="_blank" rel="noreferrer" className="text-emerald-700 underline">Apple instructions</a>
                      <a href="https://support.google.com/store/answer/3333000?hl=en" target="_blank" rel="noreferrer" className="text-emerald-700 underline">Google / Android instructions</a>
                      <a href="https://www.samsung.com/in/support/mobile-devices/where-can-i-check-imei-model-code-serial-number-in-samsung-mobile/" target="_blank" rel="noreferrer" className="text-emerald-700 underline">Samsung instructions</a>
                    </div>
                  </div>
                </details>
              </div>

              {/* Pickup Address */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Pickup address
                </label>
                <textarea
                  rows={4}
                  value={form.pickupAddress}
                  onChange={(e) => setForm((prev) => ({ ...prev, pickupAddress: e.target.value }))}
                  className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="Enter your complete pickup address"
                  required
                />
              </div>

              {/* Alternate Email Checkbox */}
              <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useAlternateEmail}
                    onChange={(e) => {
                      setUseAlternateEmail(e.target.checked);
                      if (!e.target.checked) {
                        setAlternateEmail('');
                      }
                    }}
                    className="mt-1 w-4 h-4 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500"
                  />
                  <div className="flex-1">
                    <span className="text-sm font-semibold text-gray-900 block">
                      Use alternate email for notifications
                    </span>
                    <span className="text-xs text-gray-600">
                      By default, we'll send updates to your registered email ({user?.email || 'not available'})
                    </span>
                  </div>
                </label>
                {useAlternateEmail && (
                  <input
                    type="email"
                    value={alternateEmail}
                    onChange={(e) => setAlternateEmail(e.target.value)}
                    placeholder="Enter alternate email address"
                    className="w-full mt-3 border border-gray-200 rounded-2xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    required={useAlternateEmail}
                  />
                )}
              </div>

              {/* Notes for Executive */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Notes for our executive (optional)
                </label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                  className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="Any special instructions or preferred time slots..."
                />
              </div>

              <Button type="submit" disabled={loading.submit} className="w-full bg-emerald-500 hover:bg-emerald-600">
                Review trade-in request →
              </Button>
            </form>
          </div>
        </section>
      )}

      {step === 'review' && lockedQuote && (
        <section className="mx-auto max-w-3xl px-4 py-10 text-gray-900">
          <h2 className="text-3xl font-bold">Review your trade-in request</h2>
          <p className="mt-2 text-gray-600">Confirm the details below. The estimated offer may change after inspection and agreement.</p>
          <dl className="my-6 space-y-3 rounded-2xl border bg-white p-6">
            <div><dt className="text-sm text-gray-500">Device</dt><dd>{selectedDevice.displayName || selectedDevice.model} · {selectedVariant.storageLabel}</dd></div>
            <div><dt className="text-sm text-gray-500">Estimated offer</dt><dd className="text-xl font-bold text-emerald-700">₹{lockedQuote.calculatedPrice.toLocaleString('en-IN')}</dd></div>
            <div><dt className="text-sm text-gray-500">Pickup date</dt><dd>{availableDates.find((date) => date.date === selectedDate)?.dayName || selectedDate}</dd></div>
            <div><dt className="text-sm text-gray-500">Pickup address</dt><dd className="whitespace-pre-wrap">{form.pickupAddress}</dd></div>
            <div><dt className="text-sm text-gray-500">Device IMEI</dt><dd className="font-mono">{form.declaredImeiSkipped ? 'Executive will verify at pickup' : form.declaredImeiNumber}</dd></div>
            <div><dt className="text-sm text-gray-500">Notification email</dt><dd>{useAlternateEmail ? alternateEmail : user?.email}</dd></div>
            {questions.map((question) => {
              const selected = Array.isArray(answers[question.key]) ? answers[question.key] : [answers[question.key]];
              return <div key={question.key}><dt className="text-sm text-gray-500">{question.title}</dt><dd>{question.options.filter((option) => selected.includes(option.key)).map((option) => option.label).join(', ')}</dd></div>;
            })}
            {form.notes && <div><dt className="text-sm text-gray-500">Pickup notes</dt><dd>{form.notes}</dd></div>}
          </dl>
          <div className="flex flex-wrap gap-3"><Button type="button" disabled={loading.submit} onClick={() => setStep('details')} className="bg-gray-100 text-gray-900">Edit pickup details</Button><Button type="button" disabled={loading.submit} onClick={handleSubmit} className="bg-emerald-600 text-white">{loading.submit ? 'Submitting…' : 'Submit trade-in request'}</Button></div>
        </section>
      )}

      {/* Step 7: Success */}
      {step === 'success' && lockedQuote && (
        <section className="bg-gray-900 text-white py-20 px-6">
          <div className="max-w-3xl mx-auto text-center">
            <div className="text-5xl mb-6">🎉</div>
            <h3 className="text-4xl font-bold mb-4">Order placed</h3>
            <p className="text-white/80 mb-8">
              {scheduleState === 'assigned' ? 'An executive has been assigned for your chosen day. The arrival time will be confirmed.' : 'Your request is awaiting pickup scheduling review. We will confirm the day and executive.'} You'll receive a confirmation email.
            </p>
            <div className="bg-white/10 rounded-3xl p-8">
              <p className="uppercase text-xs tracking-[0.4em] text-emerald-300">Estimated trade-in offer</p>
              <p className="text-5xl font-black mt-4">₹{lockedQuote.calculatedPrice.toLocaleString('en-IN')}</p>
              <p className="text-white/70 mt-2">{selectedDevice.displayName || selectedDevice.model} · {selectedVariant.storageLabel}</p>
            </div>
          </div>
        </section>
      )}
      </div>
    </div>
  );
};

export default SellPage;
