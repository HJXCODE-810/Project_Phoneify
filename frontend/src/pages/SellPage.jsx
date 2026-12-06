import { useEffect, useMemo, useState } from 'react';
import Button from '../components/Button';
import { getUser } from '../api/client';
import { fetchSellCatalog, fetchSellQuestions, requestSellQuote, submitSellRequest, fetchAvailableSlots } from '../api/sell';
import { computeLocalSellQuote } from '../utils/sellPricing';
import androidIcon from '../assets/images/android.png';
import appleIcon from '../assets/images/apple.png';
import { getIphoneImage, getDefaultPhoneImage } from '../config/phoneImages';
import { getOptimizedCloudinaryUrl } from '../utils/cloudinaryUrl';

const shimmerBg = 'bg-gradient-to-br from-emerald-500/10 to-teal-500/20';

const SellPage = () => {
  const user = getUser();
  const [catalog, setCatalog] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState(null);
  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [answers, setAnswers] = useState({});
  const [lockedQuote, setLockedQuote] = useState(null);
  const [step, setStep] = useState('selectOS'); // selectOS -> selectModel -> selectVariant -> evaluate -> quote -> details -> selectSlot -> success
  const [loading, setLoading] = useState({ catalog: true, quote: false, submit: false, slots: false });
  const [error, setError] = useState('');
  const [availableDates, setAvailableDates] = useState([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [form, setForm] = useState({
    // Do not use signup `address` — require user to enter pickup address during sell flow
    pickupAddress: '',
    notes: '',
  });
  const [useAlternateEmail, setUseAlternateEmail] = useState(false);
  const [alternateEmail, setAlternateEmail] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        setLoading((state) => ({ ...state, catalog: true }));
        const [catalogResp, questionsResp, slotsResp] = await Promise.all([
          fetchSellCatalog(),
          fetchSellQuestions(),
          fetchAvailableSlots(),
        ]);
        console.log('📦 Catalog Response:', catalogResp);
        console.log('❓ Questions Response:', questionsResp);
        console.log('📅 Slots Response:', slotsResp);
        setCatalog(catalogResp.devices || []);
        setQuestions(questionsResp.questions || []);
        setAvailableDates(slotsResp.dates || []);
        console.log('✅ Questions set:', questionsResp.questions?.length || 0);
        setError(''); // Clear any previous errors
      } catch (err) {
        console.error('Failed to load sell data:', err);
        setError(err.response?.data?.message || 'Failed to load data. Please refresh the page.');
      } finally {
        setLoading((state) => ({ ...state, catalog: false }));
      }
    };
    load();
  }, []);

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
      // Removed window.scrollTo - preserve current scroll position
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
    // Removed window.scrollTo - preserve current scroll position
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
    // Removed window.scrollTo - preserve current scroll position
  };

  const handleAnswerToggle = (question, optionKey) => {
    setAnswers((prev) => {
      if (question.multiSelect) {
        const current = Array.isArray(prev[question.key]) ? prev[question.key] : [];
        const exists = current.includes(optionKey);
        const cleaned = exists ? current.filter((item) => item !== optionKey) : [...current, optionKey];
        return { ...prev, [question.key]: cleaned };
      }
      return { ...prev, [question.key]: optionKey };
    });
  };

  const handleLockQuote = async () => {
    if (!selectedDevice || !selectedVariant) return;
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
      setError(err.response?.data?.message || 'Unable to lock quote');
    } finally {
      setLoading((state) => ({ ...state, quote: false }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDevice || !selectedVariant) return;
    setError('');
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
        customerName: user?.name || 'Customer',
        pickupAddress: form.pickupAddress,
        contactEmail: useAlternateEmail ? alternateEmail : (user?.email || ''),
        payoutMethod: 'UPI (manual payout)',
        preferredSlot: selectedSlot?.dayName || 'Flexible window',
        pickupDate: selectedDate,
        notes: form.notes,
        accessories: accessoriesArray,
      };
      const response = await submitSellRequest(payload);
      setLockedQuote(response.quote || lockedQuote);
      setStep('success');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit request');
    } finally {
      setLoading((state) => ({ ...state, submit: false }));
    }
  };

  const renderQuestion = (question) => {
    const value = answers[question.key];
    return (
      <div key={question._id} className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h4 className="text-xl font-semibold text-gray-900">{question.title}</h4>
            {question.description && <p className="text-gray-600 text-sm mt-1">{question.description}</p>}
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {question.options.map((option) => {
            const isSelected = question.multiSelect
              ? Array.isArray(value) && value.includes(option.key)
              : value === option.key;
            return (
              <button
                key={option.key}
                type="button"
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
      </div>
    );
  };

  return (
    <div className="bg-white min-h-screen">
      <section className="bg-gradient-to-br from-gray-900 via-black to-gray-800 text-white py-24 px-6">
        <div className="max-w-5xl mx-auto text-center">
          <p className="uppercase tracking-[0.4em] text-sm text-emerald-300 mb-6">Sell Phone</p>
          <h1 className="text-5xl md:text-6xl font-bold leading-tight mb-6">
            Sell your iPhone in minutes. Cash hits before the cab does.
          </h1>
          <p className="text-lg md:text-xl text-white/80 max-w-3xl mx-auto">
            Get the best value for your iPhone with our concierge-style pickup service.
            Start with a base price, answer a few condition questions, and get your final offer locked instantly.
          </p>
        </div>
      </section>

      <section className="container mx-auto px-6 py-16">
        <div className="text-center mb-12">
          <h2 className="text-4xl font-bold text-gray-900 mb-4">How Phoneify Sell Flow Works</h2>
          <p className="text-lg text-gray-600">Three checkpoints. Zero surprises.</p>
        </div>
        <div className="grid gap-8 md:grid-cols-3">
          {[{
            title: 'Check approximate price',
            text: 'Tap your iPhone model to see the refurbished selling price we use as a starting point.',
            icon: '💸',
          }, {
            title: 'Tell us the condition',
            text: 'Pick quick toggles for screen, body, functional issues, and accessories. Price adjusts instantly.',
            icon: '📋',
          }, {
            title: 'Lock quote & book pickup',
            text: 'Get your exact payout locked and schedule a doorstep pickup slot.',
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

      {/* Step 0: Select OS */}
      {step === 'selectOS' && (
        <section className="bg-gray-50 py-16 px-6">
          <div className="max-w-4xl mx-auto">
            {loading.catalog && (
              <div className="text-center py-12">
                <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-solid border-emerald-500 border-r-transparent"></div>
                <p className="mt-4 text-gray-600">Loading data...</p>
              </div>
            )}
            {error && !loading.catalog && (
              <div className="mb-8 rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-red-700">
                {error}
                <button 
                  onClick={() => window.location.reload()} 
                  className="ml-4 text-red-800 underline hover:text-red-900"
                >
                  Reload Page
                </button>
              </div>
            )}
            {!loading.catalog && !error && (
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

            {error && (
              <div className="mb-8 rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-red-700">
                {error}
                <button 
                  onClick={() => {setError(''); window.location.reload();}} 
                  className="ml-4 text-red-800 underline hover:text-red-900"
                >
                  Reload
                </button>
              </div>
            )}

            {loading.catalog ? (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {[1,2,3,4,5,6].map(i => (
                  <div key={i} className={`rounded-3xl h-32 animate-pulse ${shimmerBg}`} />
                ))}
              </div>
            ) : catalog.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-3xl border border-gray-200">
                <p className="text-gray-600 mb-4">No iPhone models available at the moment.</p>
                <button 
                  onClick={() => window.location.reload()} 
                  className="text-emerald-600 hover:text-emerald-700 underline"
                >
                  Refresh Page
                </button>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {catalog.map((device) => {
                  const imageUrl = device.coverImage || getIphoneImage(device.model);
                  return (
                    <button
                      key={device._id}
                      type="button"
                      onClick={() => handleDeviceSelect(device._id)}
                      className="flex items-center gap-4 rounded-2xl border-2 p-4 transition-all duration-200 bg-white border-gray-200 hover:border-emerald-500 hover:shadow-lg text-left group"
                    >
                      {/* iPhone Image */}
                      <div className="flex-shrink-0 w-16 h-20 flex items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-gray-50 to-gray-100">
                        <img 
                          src={getOptimizedCloudinaryUrl(imageUrl)}
                          alt={device.displayName || device.model}
                          className="w-14 h-18 object-contain transition-transform duration-300 group-hover:scale-110"
                          onError={(e) => {
                            e.target.src = getDefaultPhoneImage();
                          }}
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
                        <p className="text-gray-600 text-sm mb-4">Approximate refurbished selling price</p>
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
                Get Actual Price →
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
              <p className="uppercase text-sm tracking-[0.3em] text-emerald-500 mb-2">Step 3</p>
              <h3 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">Tell us about the condition</h3>
              <p className="text-gray-600">Answer a few questions about your device condition to get accurate pricing.</p>
            </div>

            <div className="grid lg:grid-cols-3 gap-8">
              {/* Left Side - Form Sections */}
              <div className="lg:col-span-2 space-y-6">
                {/* Debug Info */}
                {questions.length === 0 && (
                  <div className="bg-yellow-50 border-2 border-yellow-200 rounded-xl p-6 text-center">
                    <p className="text-yellow-800 font-semibold mb-2">⚠️ No questions loaded</p>
                    <p className="text-yellow-700 text-sm">Questions array is empty. Check console for errors.</p>
                    <p className="text-xs text-yellow-600 mt-2">Questions count: {questions.length}</p>
                  </div>
                )}
                
                {/* Group questions by category */}
                {(() => {
                  const categories = [
                    { id: 'basics', title: 'Device Basics', description: 'Tell us about your device basics' },
                    { id: 'screen', title: 'Screen & Touch Condition', description: 'Be honest about cracks, replacements, or touch issues' },
                    { id: 'body', title: 'Body & Frame Defects', description: 'Share dents, bends, or panel gaps' },
                    { id: 'functional', title: 'Functional or Physical Problems', description: 'Select all that apply to get the most accurate quote' },
                    { id: 'age', title: 'Device Age', description: 'How old is your device? This affects pricing.' },
                    { id: 'accessories', title: 'Accessories & Box', description: 'What comes with your device?' }
                  ];

                  console.log('🔍 Rendering categories, questions available:', questions.length);
                  console.log('🔑 Question keys:', questions.map(q => q.key));

                  return categories.map((category) => {
                    const categoryQuestions = questions.filter(q => {
                      if (category.id === 'basics') return q.key === 'connectivity';
                      if (category.id === 'screen') return q.key === 'screen-condition';
                      if (category.id === 'body') return q.key === 'body-condition';
                      if (category.id === 'functional') return q.key === 'functional-issues';
                      if (category.id === 'age') return q.key === 'device-age';
                      if (category.id === 'accessories') return q.key === 'accessories';
                      return false;
                    });

                    console.log(`📋 Category ${category.id}: ${categoryQuestions.length} questions`);

                    if (categoryQuestions.length === 0) return null;

                    return (
                      <div key={category.id} className="bg-white border-2 border-gray-200 rounded-3xl p-8 shadow-sm">
                        <div className="mb-6">
                          <h4 className="text-2xl font-bold text-gray-900 mb-2">{category.title}</h4>
                          <p className="text-gray-600 text-sm">{category.description}</p>
                        </div>
                        
                        <div className="space-y-6">
                          {categoryQuestions.map((question) => {
                            const value = answers[question.key];
                            return (
                              <div key={question._id}>
                                <h5 className="text-lg font-semibold text-gray-900 mb-4">{question.title}</h5>
                                <div className="grid gap-3 md:grid-cols-2">
                                  {question.options.map((option) => {
                                    const isSelected = question.multiSelect
                                      ? Array.isArray(value) && value.includes(option.key)
                                      : value === option.key;
                                    return (
                                      <button
                                        key={option.key}
                                        type="button"
                                        onClick={() => handleAnswerToggle(question, option.key)}
                                        className={`text-left rounded-xl border-2 px-4 py-3 transition-all duration-200 ${
                                          isSelected
                                            ? 'border-emerald-500 bg-emerald-50 shadow-sm'
                                            : 'border-gray-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/30'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between">
                                          <p className="font-semibold text-gray-900 text-sm">{option.label}</p>
                                          {isSelected && (
                                            <svg className="w-5 h-5 text-emerald-600" fill="currentColor" viewBox="0 0 20 20">
                                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                                            </svg>
                                          )}
                                        </div>
                                        {option.description && (
                                          <p className="text-gray-600 text-xs mt-1">{option.description}</p>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  });
                })()}

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-4 sticky bottom-4 bg-white p-4 rounded-2xl border-2 border-gray-200 shadow-lg">
                  <Button
                    type="button"
                    className="flex-1 bg-gray-200 text-gray-900 hover:bg-gray-300"
                    onClick={() => setAnswers({})}
                  >
                    Reset All Answers
                  </Button>
                  <Button
                    type="button"
                    disabled={loading.quote}
                    className="flex-1 bg-emerald-500 hover:bg-emerald-600 disabled:bg-gray-400"
                    onClick={handleLockQuote}
                  >
                    {loading.quote ? 'Locking quote...' : 'Lock Quote & Continue →'}
                  </Button>
                </div>
              </div>

              {/* Right Side - Device Summary */}
              <div className="lg:col-span-1">
                <div className="sticky top-24 bg-gradient-to-br from-emerald-600 to-teal-600 text-white rounded-3xl p-6 shadow-xl">
                  <div className="mb-6">
                    <p className="text-emerald-100 text-xs uppercase tracking-wider mb-2">Your Device</p>
                    <h4 className="text-2xl font-bold mb-1">{selectedDevice.displayName || selectedDevice.model}</h4>
                    <p className="text-emerald-100 text-sm">{selectedVariant.storageLabel}</p>
                  </div>

                  <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-4 mb-6">
                    <p className="text-emerald-100 text-xs uppercase tracking-wider mb-2">Base Price</p>
                    <p className="text-3xl font-black">₹{selectedVariant.approxPrice.toLocaleString('en-IN')}</p>
                    <p className="text-emerald-100 text-xs mt-2">
                      Final price calculated after evaluation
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
                      💡 The final quote will be revealed after you complete the form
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
            <p className="text-sm uppercase tracking-[0.4em] text-emerald-500">Step 5</p>
            <h3 className="text-4xl font-bold text-gray-900 mt-4 mb-6">Exact value locked</h3>
            <p className="text-gray-600 mb-6">Share pickup details to schedule a doorstep inspection.</p>
            <div className="text-6xl font-black text-emerald-600 mb-6">₹{lockedQuote.calculatedPrice.toLocaleString('en-IN')}</div>
            <Button
              type="button"
              className="bg-emerald-500 hover:bg-emerald-600"
              onClick={() => setStep('selectSlot')}
            >
              Continue to pickup form
            </Button>
          </div>
        </section>
      )}

      {/* Step 5.5: Select Pickup Slot */}
      {step === 'selectSlot' && (
        <section className="container mx-auto px-6 py-16">
          <div className="max-w-4xl mx-auto">
            <button
              type="button"
              onClick={() => setStep('quote')}
              className="mb-8 text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-2"
            >
              ← Back
            </button>
            <div className="mb-10 text-center">
              <p className="text-sm uppercase tracking-[0.4em] text-emerald-500">Step 5.5</p>
              <h3 className="text-3xl font-bold text-gray-900 mt-2">Schedule your pickup</h3>
              <p className="text-gray-600 mt-2">Choose a date and time within the next 2 days</p>
            </div>

            {error && (
              <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-red-700">
                {error}
              </div>
            )}

            <div className="bg-white border border-gray-200 rounded-3xl p-10 shadow-lg">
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
                      {selectedDate === dateOption.date && (
                        <p className="text-emerald-600 text-sm font-semibold mt-2">Selected ✓</p>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Selected Slot Summary */}
              {selectedDate && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 mb-8">
                  <p className="text-sm font-semibold text-emerald-800 mb-2">✓ Date Confirmed</p>
                  <p className="text-gray-900 font-semibold">
                    {availableDates.find(d => d.date === selectedDate)?.dayName}
                  </p>
                  <p className="text-sm text-emerald-700 mt-2">Our executive will visit on this date. You can change the date later if needed.</p>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-4">
                <button
                  type="button"
                  onClick={() => setStep('quote')}
                  className="flex-1 rounded-2xl border-2 border-gray-200 bg-white px-6 py-3 font-semibold text-gray-900 transition-all hover:border-gray-300"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={!selectedDate}
                  onClick={() => setStep('details')}
                  className={`flex-1 rounded-2xl px-6 py-3 font-semibold transition-all ${
                    selectedDate
                      ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  Continue to pickup details →
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Step 6: Pickup Details */}
      {step === 'details' && (
        <section className="container mx-auto px-6 py-16">
          <div className="max-w-3xl mx-auto">
            <button
              type="button"
              onClick={() => setStep('selectSlot')}
              className="mb-8 text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-2"
            >
              ← Back to slot selection
            </button>
            <div className="mb-10 text-center">
              <p className="text-sm uppercase tracking-[0.4em] text-emerald-500">Step 6</p>
              <h3 className="text-3xl font-bold text-gray-900 mt-2">Pickup details</h3>
              <p className="text-gray-600 mt-2">We only need contact info. Everything else is ready.</p>
            </div>
            <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-3xl p-10 shadow-lg space-y-6">
              {/* Selected Date Display */}
              {selectedDate && (
                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4">
                  <p className="text-sm font-semibold text-blue-800 mb-1">Scheduled Pickup</p>
                  <p className="text-gray-900 font-semibold">
                    {availableDates.find(d => d.date === selectedDate)?.dayName}
                  </p>
                </div>
              )}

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
                {loading.submit ? 'Placing order...' : 'Place order'}
              </Button>
            </form>
          </div>
        </section>
      )}

      {/* Step 7: Success */}
      {step === 'success' && lockedQuote && (
        <section className="bg-gray-900 text-white py-20 px-6">
          <div className="max-w-3xl mx-auto text-center">
            <div className="text-5xl mb-6">🎉</div>
            <h3 className="text-4xl font-bold mb-4">Order placed</h3>
            <p className="text-white/80 mb-8">
              Your order has been placed successfully. You'll receive a confirmation email and our executive will contact you shortly.
            </p>
            <div className="bg-white/10 rounded-3xl p-8">
              <p className="uppercase text-xs tracking-[0.4em] text-emerald-300">Order value</p>
              <p className="text-5xl font-black mt-4">₹{lockedQuote.calculatedPrice.toLocaleString('en-IN')}</p>
              <p className="text-white/70 mt-2">{selectedDevice.displayName || selectedDevice.model} · {selectedVariant.storageLabel}</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};

export default SellPage;
