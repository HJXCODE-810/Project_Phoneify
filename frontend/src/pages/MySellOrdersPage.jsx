import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import TradeInPriceSummary from '../components/TradeInPriceSummary';
import { canRespondToTradeInOffer, expectedTradeInOffer, getTradeInPrices, formatTradeInMoney, getIdVerificationLabel, getTradeInProgress } from '../utils/tradeInPresentation';
import { canGenerateTradeInBill, openTradeInBill } from '../utils/tradeInBill';
import Button from '../components/Button';
import { getMyOrders, updatePickupSlot, requestCancellation, cancelByCustomer, uploadIdDocument, getIdVerificationStatus, proposeNegotiation, acceptCounterOffer } from '../api/orders';
import { fetchAvailableSlots } from '../api/sell';
import PhoneCatalogImage from '../components/PhoneCatalogImage';
import IdDocumentPreview from '../components/IdDocumentPreview';
import { getUser } from '../api/client';
import { getQueryUserId, queryKeys } from '../utils/queryKeys';

const MySellOrdersPage = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const focusedOrderId = searchParams.get('orderId') || '';
  const sellOrdersQueryKey = queryKeys.memberSellOrders(getQueryUserId(getUser()), focusedOrderId || null);
  const sellOrdersQuery = useQuery({
    queryKey: sellOrdersQueryKey,
    queryFn: async () => {
      const { orders: myOrders = [] } = await getMyOrders(focusedOrderId || undefined);
      return myOrders.filter((order) => (
        order.isTradeIn &&
        order.tradeInDetails &&
        (!focusedOrderId || order._id === focusedOrderId)
      ));
    },
    staleTime: 0,
  });
  const orders = sellOrdersQuery.data || [];
  const loading = sellOrdersQuery.isLoading;
  const error = sellOrdersQuery.isError
    ? sellOrdersQuery.error?.response?.data?.message || 'Failed to load orders'
    : '';
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [showSlotModal, setShowSlotModal] = useState(false);
  const [showCancellationModal, setShowCancellationModal] = useState(false);
  const [availableDates, setAvailableDates] = useState([]);
  const [newDate, setNewDate] = useState('');
  const [updateReason, setUpdateReason] = useState('');
  const [cancellationReason, setCancellationReason] = useState('');
  const [cancellationMode, setCancellationMode] = useState('request'); // 'request' | 'cancelled-by-customer'
  const [submitting, setSubmitting] = useState(false);
  const [idVerification, setIdVerification] = useState({});
  const [showIdUploadModal, setShowIdUploadModal] = useState(false);
  const [idFile, setIdFile] = useState(null);
  const idFileInput = useRef(null);
  const [idNumber, setIdNumber] = useState('');
  const [idUploading, setIdUploading] = useState(false);
  const [offerDrafts, setOfferDrafts] = useState({});
  const [negotiatingOrderId, setNegotiatingOrderId] = useState(null);
  const [billWindowBlockedOrderId, setBillWindowBlockedOrderId] = useState(null);

  useEffect(() => {
    loadSlots();
    loadIdVerificationStatus();
  }, []);

  // Tick for countdown UI (3-hour window on assigned day)
  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const loadOrders = () => queryClient.invalidateQueries({ queryKey: sellOrdersQueryKey });

  const loadSlots = async () => {
    try {
      const { dates } = await fetchAvailableSlots();
      setAvailableDates(dates || []);
    } catch (err) {
      console.error('Failed to load available slots:', err);
      setAvailableDates([]);
    }
  };

  const loadIdVerificationStatus = async () => {
    try {
      const data = await getIdVerificationStatus();
      setIdVerification(data.idVerification || {});
    } catch (err) {
      console.error('Failed to load ID verification status:', err);
    }
  };

  const handleIdFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      // Validate file size (5MB max)
      if (file.size > 5 * 1024 * 1024) {
        setIdFile(null);
        e.target.value = '';
        alert('File size must be less than 5MB');
        return;
      }
      // Validate file type
      const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
      if (!allowedTypes.includes(file.type)) {
        setIdFile(null);
        e.target.value = '';
        alert('Only JPEG, PNG, and PDF files are allowed');
        return;
      }
      setIdFile(file);
    }
  };

  const handleUploadId = async () => {
    if (!idFile) {
      alert('Please select a file to upload');
      return;
    }
    if (!idNumber || idNumber.trim().length < 12) {
      alert('Please enter a valid 12-digit Aadhar number');
      return;
    }

    try {
      setIdUploading(true);
      const formData = new FormData();
      formData.append('idDocument', idFile);
      formData.append('idNumber', idNumber.trim());

      await uploadIdDocument(formData);
      
      // Reload verification status
      await loadIdVerificationStatus();
      
      setShowIdUploadModal(false);
      setIdFile(null);
      setIdNumber('');
      alert('✅ ID uploaded successfully! Our team will verify it shortly.');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to upload ID');
    } finally {
      setIdUploading(false);
    }
  };

  const handleUpdateSlot = async () => {
    if (!newDate) {
      alert('Please select a new date');
      return;
    }

    try {
      setSubmitting(true);
      await updatePickupSlot(selectedOrderId, newDate, updateReason);
      setShowSlotModal(false);
      setNewDate('');
      setUpdateReason('');
      await loadOrders();
      alert('Pickup date updated successfully. An email has been sent to the executive.');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update date');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestCancellation = async () => {
    if (!cancellationReason.trim()) {
      alert('Please provide a reason for cancellation');
      return;
    }

    try {
      setSubmitting(true);
      if (cancellationMode === 'cancelled-by-customer') {
        await cancelByCustomer(selectedOrderId, cancellationReason);
        alert('✅ Order cancelled successfully. Thank you for your feedback.');
      } else {
        await requestCancellation(selectedOrderId, cancellationReason);
        alert('Cancellation request submitted. An email has been sent to the admin.');
      }
      setShowCancellationModal(false);
      setCancellationReason('');
      await loadOrders();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to request cancellation');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadgeColor = (status) => {
    switch (status) {
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'assigned':
        return 'bg-blue-100 text-blue-800';
      case 'in-verification':
        return 'bg-purple-100 text-purple-800';
      case 'awaiting-customer-approval':
        return 'bg-orange-100 text-orange-800';
      case 'awaiting-final-approval':
        return 'bg-indigo-100 text-indigo-800';
      case 'completed':
      case 'delivered':
        return 'bg-green-100 text-green-800';
      case 'cancelled':
      case 'cancelled-by-customer':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const handleAcceptTradeInOffer = async (orderId) => {
    try {
      setNegotiatingOrderId(orderId);
      await acceptCounterOffer(orderId, expectedTradeInOffer(orders.find((order) => order._id === orderId)));
      await loadOrders();
      alert('You accepted the offer. The admin will complete the final approval.');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to accept offer');
      if (err.response?.status === 409) await loadOrders();
    } finally {
      setNegotiatingOrderId(null);
    }
  };

  const handleCounterTradeInOffer = async (orderId) => {
    const draft = offerDrafts[orderId] || {};
    const amount = Number(draft.amount);
    if (!Number.isFinite(amount) || amount < 500) {
      alert('Enter an amount of at least ₹500');
      return;
    }
    try {
      setNegotiatingOrderId(orderId);
      await proposeNegotiation(orderId, Math.round(amount), draft.notes || '', expectedTradeInOffer(orders.find((order) => order._id === orderId)));
      await loadOrders();
      setOfferDrafts((prev) => ({ ...prev, [orderId]: { amount: '', notes: '' } }));
      alert('Your counter offer was sent to Phoneify for review.');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to send counter offer');
      if (err.response?.status === 409) await loadOrders();
    } finally {
      setNegotiatingOrderId(null);
    }
  };

  const isSameDay = (a, b) => {
    if (!a || !b) return false;
    const d1 = new Date(a);
    const d2 = new Date(b);
    d1.setHours(0, 0, 0, 0);
    d2.setHours(0, 0, 0, 0);
    return d1.getTime() === d2.getTime();
  };

  const getThreeHourCountdown = () => {
    const end = nowTick + 3 * 60 * 60 * 1000;
    const remaining = Math.max(0, end - nowTick);
    const hrs = Math.floor(remaining / (1000 * 60 * 60));
    const mins = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
    const secs = Math.floor((remaining % (1000 * 60)) / 1000);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const getCancellationStatusBadge = (status) => {
    switch (status) {
      case 'requested':
        return 'bg-yellow-100 text-yellow-800';
      case 'approved':
        return 'bg-green-100 text-green-800';
      case 'rejected':
        return 'bg-red-100 text-red-800';
      default:
        return '';
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'Not set';
    return new Date(dateString).toLocaleDateString('en-IN', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  // Check if pickup date has exceeded 2-day window
  const isDateExceeded = (pickupDate) => {
    if (!pickupDate) return false;
    
    const now = new Date();
    const pickup = new Date(pickupDate);
    
    // Set both to midnight for accurate comparison
    now.setHours(0, 0, 0, 0);
    pickup.setHours(0, 0, 0, 0);
    
    // Calculate difference in days
    const diffTime = now - pickup;
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    
    return diffDays > 2;
  };

  const getDaysOverdue = (pickupDate) => {
    if (!pickupDate) return 0;
    
    const now = new Date();
    const pickup = new Date(pickupDate);
    
    now.setHours(0, 0, 0, 0);
    pickup.setHours(0, 0, 0, 0);
    
    const diffTime = now - pickup;
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    
    return diffDays;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 py-16 px-6">
        <div className="max-w-6xl mx-auto text-center">
          <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-solid border-emerald-500 border-r-transparent"></div>
          <p className="mt-4 text-gray-600">Loading your orders...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-16 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold text-gray-900 mb-2">
              {focusedOrderId ? 'Trade-in Order Details' : 'My Sell Orders'}
            </h1>
            <p className="text-gray-600">
              {focusedOrderId
                ? 'Review this order’s offer, negotiation, and final bill.'
                : 'Track your device trade-in orders and manage pickup slots'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {focusedOrderId && (
              <button
                type="button"
                onClick={() => {
                  const historyIndex = window.history.state?.idx;
                  if (Number.isInteger(historyIndex) && historyIndex > 0) navigate(-1);
                  else navigate('/dashboard');
                }}
                className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                ← Back
              </button>
            )}
            {focusedOrderId && (
              <Link to="/my-sell-orders" className="text-sm font-semibold text-emerald-800 underline">
                All sell orders
              </Link>
            )}
            <button type="button" onClick={loadOrders} disabled={sellOrdersQuery.isFetching} className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60">
              {sellOrdersQuery.isFetching ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-8 rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-red-700">
            {error}
          </div>
        )}

        {error && orders.length === 0 ? <button type="button" onClick={loadOrders} className="rounded-xl border border-red-200 bg-white px-4 py-3 font-semibold text-red-800">Retry loading orders</button> : orders.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-3xl border border-gray-200">
            {focusedOrderId ? (
              <>
                <p className="text-gray-600 mb-4">That trade-in order could not be found.</p>
                <Link to="/my-sell-orders" className="text-emerald-600 hover:text-emerald-700 font-semibold">
                  View all sell orders →
                </Link>
              </>
            ) : (
              <>
                <p className="text-gray-600 mb-4">You haven't placed any sell orders yet.</p>
                <a href="/sell" className="text-emerald-600 hover:text-emerald-700 font-semibold">
                  Start selling your device →
                </a>
              </>
            )}
          </div>
        ) : (
          <>
            {/* ID Verification Status Banner */}
            {!idVerification.isUploaded && orders.length > 0 && (
              <div className="bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-orange-300 rounded-3xl shadow-lg p-8 mb-8">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-3">
                      <span className="text-3xl">📄</span>
                      <h3 className="text-2xl font-bold text-gray-900">ID Verification Required</h3>
                    </div>
                    <p className="text-gray-700 text-lg mb-2">
                      To complete your order processing, please upload your Aadhar Card or any government-issued ID.
                    </p>
                    <p className="text-gray-600 text-sm">
                      <span className="font-semibold">Why we need this:</span> For security and payment verification purposes.
                      Your data is 100% secure. 🔒
                    </p>
                  </div>
                  <button
                    onClick={() => setShowIdUploadModal(true)}
                    className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold py-4 px-8 rounded-2xl transition-all shadow-lg hover:shadow-xl text-lg whitespace-nowrap"
                  >
                    📤 Upload ID Now
                  </button>
                </div>
              </div>
            )}

            {idVerification.isUploaded && (
              <div className="bg-gradient-to-r from-emerald-50 to-green-50 border-2 border-emerald-300 rounded-3xl shadow-lg p-6 mb-8">
                <div className="flex items-center gap-4">
                  <span className="text-3xl">✅</span>
                  <div className="flex-1">
                    <h3 className="text-xl font-bold text-emerald-900 mb-1">{getIdVerificationLabel(idVerification)}</h3>
                    <p className="text-emerald-700">
                      Your ID document has been uploaded successfully. 
                      {idVerification.verifiedByAdmin ? (
                        <span className="font-semibold"> ✓ Verified by admin</span>
                      ) : (
                        <span> Pending admin verification...</span>
                      )}
                    </p>
                    {idVerification.uploadedAt && (
                      <p className="text-sm text-emerald-600 mt-1">
                        Uploaded on {new Date(idVerification.uploadedAt).toLocaleDateString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-6">{orders.map((order) => {
              const dateExceeded = isDateExceeded(order.tradeInDetails.pickupSlot?.date);
              const cancellationRequest = order.tradeInDetails.cancellationRequest;
              const cancellationStatus = cancellationRequest?.status || 'none';
              const cancellationPending = cancellationStatus === 'requested';
              const showExceededWarning = dateExceeded && ['pending', 'assigned'].includes(order.status) && !cancellationPending;
              const pickupDate = order.tradeInDetails.pickupSlot?.date;
              const isTodaySlot =
                pickupDate &&
                isSameDay(pickupDate, new Date()) &&
                ['pending', 'assigned'].includes(order.status) &&
                !cancellationPending;
              
              return (
              <div key={order._id} className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
                {/* Date Exceeded Banner */}
                {showExceededWarning && (
                  <div className="bg-gradient-to-r from-red-500 to-orange-500 px-8 py-3">
                    <div className="flex items-center justify-between text-white">
                      <div className="flex items-center gap-3">
                        <span className="text-2xl">⚠️</span>
                        <div>
                          <p className="font-bold text-sm">ACTION REQUIRED: Pickup Date Exceeded</p>
                          <p className="text-xs opacity-90">
                            Your scheduled pickup was {getDaysOverdue(order.tradeInDetails.pickupSlot.date)} days ago. Please extend or cancel.
                          </p>
                        </div>
                      </div>
                      <span className="hidden md:block text-xs font-semibold bg-white/20 px-3 py-1 rounded-full">
                        Urgent
                      </span>
                    </div>
                  </div>
                )}
                
                {/* Order Header */}
                <div className={`bg-gradient-to-r ${showExceededWarning ? 'from-red-50 to-orange-50' : 'from-emerald-50 to-teal-50'} border-b border-gray-200 px-8 py-6`}>
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <PhoneCatalogImage
                        model={order.tradeInDetails.deviceId?.model || order.tradeInDetails.model}
                        coverImage={order.tradeInDetails.deviceId?.coverImage}
                        label={order.tradeInDetails.deviceId?.displayName || order.tradeInDetails.model}
                        width={240}
                        className="h-20 w-20 shrink-0 rounded-lg bg-white object-contain"
                      />
                      <div>
                        <p className="text-sm text-gray-600 mb-1">Order #{order._id.toString().slice(-8).toUpperCase()}</p>
                        <h3 className="text-2xl font-bold text-gray-900">
                          {order.tradeInDetails.model} ({order.tradeInDetails.storage})
                        </h3>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-gray-600 mb-1">{getTradeInPrices(order).label}</p>
                      <p className="text-3xl font-black text-emerald-600">{formatTradeInMoney(getTradeInPrices(order).amount)}</p>
                    </div>
                  </div>
                </div>

                {/* Order Content */}
                <div className="px-8 py-8">
                  <div className="grid md:grid-cols-2 gap-8 mb-8">
                    {/* Left Column - Basic Info */}
                    <div className="space-y-6">
                      <div>
                        <p className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">Status</p>
                        <span className={`inline-block px-4 py-2 rounded-full text-sm font-semibold ${getStatusBadgeColor(order.status)}`}>
                          {order.status.replaceAll('-', ' ').toUpperCase()}
                        </span>
                      </div>

                      <div>
                        <p className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">Pickup Address</p>
                        <p className="text-gray-900">{order.tradeInDetails.pickupAddress}</p>
                      </div>

                      <div>
                        <p className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">Contact Email</p>
                        <p className="text-gray-900">{order.tradeInDetails.contactEmail || 'Not provided'}</p>
                      </div>

                      <div>
                        <p className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">Order Placed</p>
                        <p className="text-gray-900">{formatDate(order.createdAt)}</p>
                      </div>
                    </div>

                    {/* Right Column - Pickup Slot */}
                    <div className="bg-blue-50 border border-blue-200 rounded-2xl p-6">
                      <p className="text-sm font-semibold text-blue-800 uppercase tracking-wide mb-4">📅 Pickup Schedule</p>
                      {order.tradeInDetails.pickupSlot?.date ? (
                        <>
                          <p className="text-lg font-bold text-gray-900 mb-2">
                            {new Date(order.tradeInDetails.pickupSlot.date).toLocaleDateString('en-IN', {
                              weekday: 'long',
                              month: 'long',
                              day: 'numeric'
                            })}
                          </p>
                          <p className="text-lg font-bold text-emerald-600 mb-4">
                            {order.tradeInDetails.pickupSlot.timeSlot}
                          </p>

                          {/* TODAY SLOT: show 3-hour clock + extend/cancel with feedback */}
                          {isTodaySlot && (
                            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-4 mb-4">
                              <div className="flex items-start gap-2 mb-3">
                                <span className="text-xl">⏰</span>
                                <div className="flex-1">
                                  <p className="text-sm font-bold text-emerald-800 mb-1">
                                    Today is your assigned pickup day
                                  </p>
                                  <p className="text-xs text-emerald-700">
                                    Executive will reach your doorstep within <span className="font-semibold">3 hours</span>.
                                  </p>
                                  <p className="text-xs text-emerald-700 mt-1">
                                    Countdown: <span className="font-mono font-semibold">{getThreeHourCountdown()}</span>
                                  </p>
                                </div>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => {
                                    setSelectedOrderId(order._id);
                                    setShowSlotModal(true);
                                  }}
                                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 px-3 rounded-lg transition-colors text-sm"
                                >
                                  📅 Extend Slot
                                </button>
                                <button
                                  onClick={() => {
                                    setSelectedOrderId(order._id);
                                    setCancellationMode('cancelled-by-customer');
                                    setCancellationReason('');
                                    setShowCancellationModal(true);
                                  }}
                                  className="flex-1 bg-red-500 hover:bg-red-600 text-white font-semibold py-2 px-3 rounded-lg transition-colors text-sm"
                                >
                                  ❌ Cancel & Feedback
                                </button>
                              </div>
                            </div>
                          )}
                          
                          {/* Check if date has exceeded 2-day window */}
                          {isDateExceeded(order.tradeInDetails.pickupSlot.date) && ['pending', 'assigned'].includes(order.status) && !cancellationPending && (
                            <div className="bg-red-100 border-2 border-red-300 rounded-xl p-4 mb-4">
                              <div className="flex items-start gap-2 mb-3">
                                <span className="text-xl">⚠️</span>
                                <div className="flex-1">
                                  <p className="text-sm font-bold text-red-800 mb-1">
                                    Date Window Exceeded
                                  </p>
                                  <p className="text-xs text-red-700">
                                    This pickup date was {getDaysOverdue(order.tradeInDetails.pickupSlot.date)} days ago. 
                                    Request a new window or cancellation review. The order stays active until a cancellation request is approved.
                                  </p>
                                </div>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => {
                                    setSelectedOrderId(order._id);
                                    setShowSlotModal(true);
                                  }}
                                  className="flex-1 bg-orange-500 hover:bg-orange-600 text-white font-semibold py-2 px-3 rounded-lg transition-colors text-sm"
                                >
                                  📅 Extend Window
                                </button>
                                <button
                                  onClick={() => {
                                    setSelectedOrderId(order._id);
                                    setCancellationMode('request');
                                    setCancellationReason('Pickup date exceeded 2-day window');
                                    setShowCancellationModal(true);
                                  }}
                                  className="flex-1 bg-red-500 hover:bg-red-600 text-white font-semibold py-2 px-3 rounded-lg transition-colors text-sm"
                                >
                                  ❌ Request Cancellation
                                </button>
                              </div>
                            </div>
                          )}
                          
                          {order.tradeInDetails.pickupSlot.executiveConfirmedAt && (
                            <p className="text-sm text-blue-700 mb-4">
                              ✓ Executive confirmed on {formatDate(order.tradeInDetails.pickupSlot.executiveConfirmedAt)}
                            </p>
                          )}
                          
                          {['pending', 'assigned'].includes(order.status) && !isDateExceeded(order.tradeInDetails.pickupSlot.date) && !cancellationPending && (
                            <button
                              onClick={() => {
                                setSelectedOrderId(order._id);
                                setCancellationMode('request');
                                setShowSlotModal(true);
                              }}
                              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 px-4 rounded-lg transition-colors"
                            >
                              Update Slot
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <p className="text-gray-600 mb-4">No pickup slot scheduled yet</p>
                          {['pending', 'assigned'].includes(order.status) && (
                            <button
                              onClick={() => {
                                setSelectedOrderId(order._id);
                                setShowSlotModal(true);
                              }}
                              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 px-4 rounded-lg transition-colors"
                            >
                              Schedule Pickup
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <section className="mb-8 rounded-2xl border border-gray-200 bg-white p-5"><h4 className="mb-3 font-semibold text-gray-900">Trade-in value and progress</h4><TradeInPriceSummary order={order} /></section>

                  {(() => {
                    const negotiation = order.tradeInDetails.negotiation;
                    const released = ['offer-sent', 'customer-agreed', 'approved'].includes(order.tradeInDetails.priceApproval?.approvalStatus);
                    const candidate = negotiation?.history?.[negotiation.history.length - 1];
                    const currentMatches = candidate && order.valuation?.currentOffer === candidate.amount
                      && order.valuation?.currentOfferedBy === candidate.offeredBy;
                    const latestOffer = released && (order.status !== 'awaiting-customer-approval' || currentMatches) ? candidate : undefined;
                    const isAdminOffer = canRespondToTradeInOffer(order);
                    const isWaitingOnAdmin = order.status === 'awaiting-customer-approval' && negotiation?.isActive
                      && order.tradeInDetails.priceApproval?.approvalStatus === 'offer-sent'
                      && negotiation.status === 'admin-reviewing' && latestOffer?.offeredBy === 'customer'
                      && latestOffer.response === 'pending' && order.tradeInDetails?.cancellationRequest?.status !== 'requested';
                    return (
                      <div className="bg-white border border-emerald-200 rounded-2xl p-6 mb-8">
                        <p className="text-sm font-semibold text-emerald-800 uppercase tracking-wide mb-3">Trade-in offer and negotiation</p>
                        {order.status === 'completed' ? (
                          <p className="mb-4 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800">The deal is complete. The original admin offer, member-agreed amount, and final approved amount are shown above.</p>
                        ) : latestOffer ? (
                          <div className="mb-4 rounded-xl bg-emerald-50 p-4">
                            <p className="font-semibold text-gray-900">
                              {latestOffer.offeredBy === 'admin' ? 'Phoneify offer' : 'Your counter offer'}: ₹{Number(latestOffer.amount).toLocaleString('en-IN')}
                            </p>
                            {latestOffer.notes && <p className="mt-1 text-sm text-gray-600">{latestOffer.notes}</p>}
                            {isAdminOffer && (
                              <p className="mt-1 text-sm text-gray-600">Accept this amount or send a counter offer. Admin final approval is still required after agreement.</p>
                            )}
                          </div>
                        ) : (
                          <p className="text-sm text-gray-600 mb-3">{['completed', 'cancelled', 'cancelled-by-customer', 'delivered'].includes(order.status) ? `Request closed: ${getTradeInProgress(order)}.` : 'The executive inspection and admin review happen before an offer is shown here.'}</p>
                        )}

                        {isAdminOffer && (
                          <div className="space-y-3">
                            <button
                              type="button"
                              disabled={negotiatingOrderId === order._id}
                              onClick={() => handleAcceptTradeInOffer(order._id)}
                              className="rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
                            >
                              {negotiatingOrderId === order._id ? 'Sending…' : 'Accept Phoneify offer'}
                            </button>
                            <div className="grid gap-3 md:grid-cols-[180px_1fr_auto]">
                              <input
                                type="number"
                                min="500"
                                step="1"
                                value={offerDrafts[order._id]?.amount || ''}
                                onChange={(event) => setOfferDrafts((prev) => ({
                                  ...prev,
                                  [order._id]: { ...prev[order._id], amount: event.target.value },
                                }))}
                                placeholder="Your amount (₹)"
                                className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-gray-900"
                              />
                              <input
                                type="text"
                                maxLength={1000}
                                value={offerDrafts[order._id]?.notes || ''}
                                onChange={(event) => setOfferDrafts((prev) => ({
                                  ...prev,
                                  [order._id]: { ...prev[order._id], notes: event.target.value },
                                }))}
                                placeholder="Optional note for the admin"
                                className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-gray-900"
                              />
                              <button
                                type="button"
                                disabled={negotiatingOrderId === order._id}
                                onClick={() => handleCounterTradeInOffer(order._id)}
                                className="rounded-xl border border-emerald-600 px-5 py-3 font-semibold text-emerald-700 disabled:opacity-50"
                              >
                                Send counter
                              </button>
                            </div>
                          </div>
                        )}
                        {isWaitingOnAdmin && <p className="text-sm font-medium text-amber-700">Your counter offer is with the admin. You’ll see their response here.</p>}
                        {order.status === 'awaiting-final-approval' && <p className="text-sm font-medium text-indigo-700">You and Phoneify agreed on the amount. The admin is completing final approval.</p>}
                        {order.status === 'completed' && canGenerateTradeInBill(order) && (
                          <div className="rounded-xl border border-emerald-200 p-4">
                            <p className="text-sm text-gray-700">Download a printable final bill. In the print window, choose <strong>Save as PDF</strong>.</p>
                            <button
                              type="button"
                              onClick={() => {
                                const opened = openTradeInBill(order, window);
                                setBillWindowBlockedOrderId(opened ? null : order._id);
                              }}
                              className="mt-3 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                            >
                              Download final bill (PDF)
                            </button>
                            {billWindowBlockedOrderId === order._id && <p role="alert" className="mt-2 text-sm text-red-700">The bill window was blocked. Allow pop-ups for this site, then try again.</p>}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Slot Updates History */}
                  {order.tradeInDetails.slotUpdates && order.tradeInDetails.slotUpdates.length > 0 && (
                    <div className="bg-gray-50 border border-gray-200 rounded-2xl p-6 mb-8">
                      <p className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-4">📋 Slot Updates</p>
                      <div className="space-y-3">
                        {order.tradeInDetails.slotUpdates.map((update, idx) => (
                          <div key={idx} className="border-l-4 border-blue-400 pl-4 py-2">
                            <p className="text-sm text-gray-700">
                              <span className="font-semibold capitalize">{update.updatedBy}</span> updated to{' '}
                              <span className="font-semibold">
                                {new Date(update.newDate).toLocaleDateString('en-IN')}
                              </span>
                            </p>
                            {update.reason && <p className="text-xs text-gray-600 mt-1">Reason: {update.reason}</p>}
                            <p className="text-xs text-gray-500 mt-1">{formatDate(update.updatedAt)}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Cancellation Section */}
                  {cancellationStatus !== 'none' && (
                    <div className="bg-red-50 border border-red-200 rounded-2xl p-6 mb-8">
                      <p className="text-sm font-semibold text-red-800 uppercase tracking-wide mb-4">⚠️ Cancellation Request</p>
                      <p className="text-sm text-gray-700 mb-2">
                        <span>Request status:</span>{' '}
                        <span className={`font-semibold ${getCancellationStatusBadge(cancellationStatus)}`}>
                          {cancellationStatus.toUpperCase()}
                        </span>
                      </p>
                      {cancellationPending && (
                        <p className="text-sm text-gray-700 mb-2">
                          Your order remains {order.status.replaceAll('-', ' ').toUpperCase()} until an admin reviews this request. It will be marked cancelled if approved.
                        </p>
                      )}
                      <p className="text-sm text-gray-700 mb-2">
                        Reason: {cancellationRequest.reason}
                      </p>
                      {cancellationRequest.rejectionNotes && (
                        <p className="text-sm text-red-700 mt-2">
                          Admin Notes: {cancellationRequest.rejectionNotes}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-wrap gap-3">
                    {['pending', 'assigned'].includes(order.status) &&
                      cancellationStatus !== 'requested' && (
                        <button
                          onClick={() => {
                            setSelectedOrderId(order._id);
                            setCancellationMode('request');
                            setShowCancellationModal(true);
                          }}
                          className="px-6 py-2 rounded-lg border-2 border-red-300 bg-red-50 text-red-700 hover:bg-red-100 font-semibold transition-colors"
                        >
                          Request Cancellation
                        </button>
                      )}
                  </div>
                </div>
              </div>
            );
            })}
          </div>
          </>
        )}
      </div>

      {/* Update Slot Modal */}
      {showSlotModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-gradient-to-r from-blue-50 to-cyan-50 border-b border-gray-200 px-8 py-6">
              <h2 className="text-2xl font-bold text-gray-900">Update Pickup Slot</h2>
              <p className="text-gray-600 mt-1">Choose a new date and time for your pickup</p>
            </div>

            <div className="p-8 space-y-6">
              {/* Date Selection */}
              <div>
                <label className="block text-lg font-semibold text-gray-900 mb-4">📅 Select New Date</label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {availableDates.map((dateOption) => (
                    <button
                      key={dateOption.date}
                      type="button"
                      onClick={() => setNewDate(dateOption.date)}
                      className={`rounded-xl border-2 p-4 text-left transition-all duration-200 ${
                        newDate === dateOption.date
                          ? 'border-blue-500 bg-blue-50 shadow-md'
                          : 'border-gray-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      <p className="font-semibold text-gray-900">{dateOption.dayName}</p>
                      <p className="text-sm text-gray-600 mt-1">{dateOption.date}</p>
                      {newDate === dateOption.date && (
                        <p className="text-blue-600 text-sm font-semibold mt-2">Selected ✓</p>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reason for Update */}
              <div>
                <label className="block text-lg font-semibold text-gray-900 mb-2">
                  Reason for Update (optional)
                </label>
                <textarea
                  value={updateReason}
                  onChange={(e) => setUpdateReason(e.target.value)}
                  placeholder="e.g., Previous date didn't work, schedule conflict..."
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-black focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  rows={3}
                />
              </div>

              {/* Action Buttons */}
              <div className="flex gap-4 pt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowSlotModal(false);
                    setNewDate('');
                    setUpdateReason('');
                  }}
                  className="flex-1 rounded-2xl border-2 border-gray-200 bg-white px-6 py-3 font-semibold text-gray-900 transition-all hover:border-gray-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!newDate || submitting}
                  onClick={handleUpdateSlot}
                  className={`flex-1 rounded-2xl px-6 py-3 font-semibold transition-all ${
                    newDate && !submitting
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  {submitting ? 'Updating...' : 'Update Date'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancellation Request Modal */}
      {showCancellationModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full">
            <div className="bg-gradient-to-r from-red-50 to-pink-50 border-b border-gray-200 px-8 py-6">
              <h2 className="text-2xl font-bold text-gray-900">
                {cancellationMode === 'cancelled-by-customer' ? 'Cancel Order (with Feedback)' : 'Request Cancellation'}
              </h2>
              <p className="text-gray-600 mt-1">
                {cancellationMode === 'cancelled-by-customer'
                  ? 'Your order will be cancelled immediately and your feedback will be shared with admin.'
                  : 'This request will be reviewed by our admin team'}
              </p>
            </div>

            <div className="p-8 space-y-6">
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
                <p className="text-red-800 font-semibold">⚠️ Important</p>
                <p className="text-sm text-red-700 mt-2">
                  {cancellationMode === 'cancelled-by-customer'
                    ? 'Cancelling today will stop the pickup. Please share feedback so we can improve.'
                    : 'Once you request cancellation, your order will be marked as pending review. An admin will process your request within 24 hours.'}
                </p>
              </div>

              {/* Reason for Cancellation */}
              <div>
                <label className="block text-lg font-semibold text-gray-900 mb-2">
                  {cancellationMode === 'cancelled-by-customer' ? 'Feedback (required)' : 'Reason for Cancellation'}
                </label>
                <textarea
                  value={cancellationReason}
                  onChange={(e) => setCancellationReason(e.target.value)}
                  placeholder={cancellationMode === 'cancelled-by-customer'
                    ? "Please share why you're cancelling today (feedback will be sent to admin)..."
                    : "Please tell us why you want to cancel this order..."}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-black focus:ring-2 focus:ring-red-500 focus:outline-none"
                  rows={4}
                />
              </div>

              {/* Action Buttons */}
              <div className="flex gap-4 pt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowCancellationModal(false);
                    setCancellationReason('');
                  }}
                  className="flex-1 rounded-2xl border-2 border-gray-200 bg-white px-6 py-3 font-semibold text-gray-900 transition-all hover:border-gray-300"
                >
                  Keep Order
                </button>
                <button
                  type="button"
                  disabled={!cancellationReason.trim() || submitting}
                  onClick={handleRequestCancellation}
                  className={`flex-1 rounded-2xl px-6 py-3 font-semibold transition-all ${
                    cancellationReason.trim() && !submitting
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  {submitting
                    ? 'Submitting...'
                    : (cancellationMode === 'cancelled-by-customer' ? 'Cancel Now' : 'Submit Cancellation Request')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ID Upload Modal */}
      {showIdUploadModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" role="dialog" aria-modal="true" aria-label="Upload ID Document">
            <div className="bg-gradient-to-r from-orange-50 to-amber-50 border-b border-gray-200 px-8 py-6">
              <h2 className="text-2xl font-bold text-gray-900">📄 Upload ID Document</h2>
              <p className="text-gray-600 mt-1">Upload your Aadhar Card or any government-issued ID</p>
            </div>

            <div className="p-8 space-y-6">
              {/* Information Box */}
              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4">
                <p className="text-blue-800 font-semibold mb-2">📋 Requirements:</p>
                <ul className="text-sm text-blue-700 space-y-1 list-disc list-inside">
                  <li>Clear photo or scan of your Aadhar Card (front side)</li>
                  <li>File formats: JPEG, PNG, or PDF</li>
                  <li>Maximum file size: 5MB</li>
                  <li>12-digit Aadhar number required</li>
                </ul>
              </div>

              {/* Aadhar Number Input */}
              <div>
                <label className="block text-lg font-semibold text-gray-900 mb-2">
                  Aadhar Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={idNumber}
                  onChange={(e) => {
                    const value = e.target.value.replace(/\D/g, '').slice(0, 12);
                    setIdNumber(value);
                  }}
                  placeholder="Enter 12-digit Aadhar number"
                  maxLength={12}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-orange-500 focus:outline-none text-lg tracking-wide"
                />
                {idNumber && idNumber.length < 12 && (
                  <p className="text-sm text-red-600 mt-1">Please enter all 12 digits</p>
                )}
              </div>

              {/* File Upload */}
              <div>
                <label htmlFor="id-file-input" className="block text-lg font-semibold text-gray-900 mb-2">
                  Upload Document <span className="text-red-500">*</span>
                </label>
                <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:border-orange-400 transition-colors">
                  <input
                    type="file"
                    ref={idFileInput}
                    onChange={handleIdFileChange}
                    accept=".jpg,.jpeg,.png,.pdf"
                    className="peer sr-only"
                    id="id-file-input"
                  />
                  <div className="peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-orange-500">
                    {idFile ? (
                      <div className="space-y-2">
                        <p className="text-lg font-semibold text-emerald-600">✓ File Selected</p>
                        <p className="text-sm text-gray-700">{idFile.name}</p>
                        <p className="text-xs text-gray-500">{(idFile.size / 1024).toFixed(2)} KB</p>
                        <label htmlFor="id-file-input" className="block cursor-pointer text-sm font-semibold text-emerald-700 underline">Choose another file</label>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setIdFile(null);
                            if (idFileInput.current) idFileInput.current.value = '';
                          }}
                          className="text-red-600 text-sm font-semibold hover:underline"
                        >
                          Remove file
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="text-5xl">📁</div>
                        <label htmlFor="id-file-input" className="block cursor-pointer text-lg font-semibold text-gray-700">Click to choose file</label>
                        <p className="text-xs text-gray-400">JPEG, PNG, PDF (max 5MB)</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <IdDocumentPreview file={idFile} />

              {/* Security Notice */}
              <div className="bg-green-50 border border-green-200 rounded-2xl p-4">
                <div className="flex items-start gap-3">
                  <span className="text-2xl">🔒</span>
                  <div>
                    <p className="text-green-800 font-semibold mb-1">Your data is secure</p>
                    <p className="text-sm text-green-700">
                      We follow strict privacy guidelines. Your ID is used only for verification and will not be shared with third parties.
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-4 pt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowIdUploadModal(false);
                    setIdFile(null);
                    setIdNumber('');
                  }}
                  disabled={idUploading}
                  className="flex-1 rounded-2xl border-2 border-gray-200 bg-white px-6 py-3 font-semibold text-gray-900 transition-all hover:border-gray-300 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!idFile || !idNumber || idNumber.length < 12 || idUploading}
                  onClick={handleUploadId}
                  className={`flex-1 rounded-2xl px-6 py-3 font-semibold transition-all ${
                    idFile && idNumber && idNumber.length === 12 && !idUploading
                      ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white hover:from-orange-600 hover:to-amber-600 shadow-lg'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  {idUploading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-solid border-white border-r-transparent"></span>
                      Uploading...
                    </span>
                  ) : (
                    '📤 Upload ID'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MySellOrdersPage;
