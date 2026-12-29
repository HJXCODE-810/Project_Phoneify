import { confirmDialog, notify } from '../utils/dialogs';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getUser } from '../api/client';
import { getMyOrders, cancelOrder, cancelByCustomer, updatePickupSlot, uploadIdDocument, getIdVerificationStatus, deleteIdDocument } from '../api/orders';
import { fetchAvailableSlots } from '../api/sell';
import TradeInPriceSummary from '../components/TradeInPriceSummary';
import { getIdVerificationLabel } from '../utils/tradeInPresentation';
import LoadingSpinner from '../components/LoadingSpinner';
import PhoneCatalogImage from '../components/PhoneCatalogImage';
import IdDocumentPreview from '../components/IdDocumentPreview';
import UploadedIdPreview from '../components/UploadedIdPreview';

const DashboardPage = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState('');
  const [cancellingOrderId, setCancellingOrderId] = useState(null);
  const [idVerification, setIdVerification] = useState({});
  const [showIdModal, setShowIdModal] = useState(false);
  const [idFile, setIdFile] = useState(null);
  const idFileInput = useRef(null);
  const [idNumber, setIdNumber] = useState('');
  const [idUploading, setIdUploading] = useState(false);
  const [idDeleting, setIdDeleting] = useState(false);

  // Today-slot actions (extend/cancel with feedback)
  const [selectedSellOrderId, setSelectedSellOrderId] = useState(null);
  const [showTodayActionsModal, setShowTodayActionsModal] = useState(false);
  const [todayActionMode, setTodayActionMode] = useState('extend'); // 'extend' | 'cancel'
  const [availableDates, setAvailableDates] = useState([]);
  const [newDate, setNewDate] = useState('');
  const [updateReason, setUpdateReason] = useState('');
  const [customerFeedback, setCustomerFeedback] = useState('');
  const [submittingTodayAction, setSubmittingTodayAction] = useState(false);

  useEffect(() => {
    const currentUser = getUser();
    if (!currentUser) {
      navigate('/login');
    } else {
      setUser(currentUser);
      fetchOrders();
      loadIdVerificationStatus();
    }
  }, [navigate]);

  const loadAvailableSlots = async () => {
    try {
      const { dates } = await fetchAvailableSlots();
      setAvailableDates(dates || []);
    } catch (e) {
      console.error('Failed to load available slots', e);
      setAvailableDates([]);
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

  const openTodayActions = async (orderId, mode) => {
    setSelectedSellOrderId(orderId);
    setTodayActionMode(mode);
    setShowTodayActionsModal(true);
    setNewDate('');
    setUpdateReason('');
    setCustomerFeedback('');
    if (mode === 'extend') {
      await loadAvailableSlots();
    }
  };

  const submitTodayAction = async () => {
    if (!selectedSellOrderId) return;

    try {
      setSubmittingTodayAction(true);

      if (todayActionMode === 'extend') {
        if (!newDate) {
          notify('Please select a new date');
          return;
        }
        if (!updateReason.trim()) { notify('Please enter a reason for changing the day'); return; }
        await updatePickupSlot(selectedSellOrderId, newDate, updateReason);
        notify('✅ Slot updated successfully');
      } else {
        if (!customerFeedback.trim()) {
          notify('Please enter feedback');
          return;
        }
        await cancelByCustomer(selectedSellOrderId, customerFeedback);
        notify('✅ Order cancelled. Thank you for your feedback.');
      }

      setShowTodayActionsModal(false);
      setSelectedSellOrderId(null);
      await fetchOrders();
    } catch (e) {
      notify(e.response?.data?.message || '❌ Action failed');
    } finally {
      setSubmittingTodayAction(false);
    }
  };

  const fetchOrders = async () => {
    try {
      setLoadingOrders(true);
      const data = await getMyOrders();
      setOrders(data.orders || []);
      setOrdersError('');
    } catch (error) {
      const errorMessage = error.code === 'ECONNABORTED'
        ? 'Server is waking up. Please wait...'
        : 'Failed to fetch orders';
      console.error(errorMessage, error);
      setOrdersError(error.response?.status === 429 ? 'Too many requests. Please wait before refreshing your orders.' : errorMessage);
      // Show user-friendly error but don't crash the page
      if (error.code !== 'ECONNABORTED') {
        notify(`⚠️ ${errorMessage}`);
      }
    } finally {
      setLoadingOrders(false);
    }
  };

  const loadIdVerificationStatus = async () => {
    try {
      const data = await getIdVerificationStatus();
      setIdVerification(data.idVerification || {});
    } catch (error) {
      console.error('Failed to load ID verification status', error);
    }
  };

  const handleIdFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setIdFile(null);
      e.target.value = '';
      notify('File size must be less than 5MB');
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowedTypes.includes(file.type)) {
      setIdFile(null);
      e.target.value = '';
      notify('Only JPEG, PNG, and PDF files are allowed');
      return;
    }

    setIdFile(file);
  };

  const handleUploadId = async () => {
    if (!idFile || !idNumber) return notify('Please provide both ID file and number');

    setIdUploading(true);
    const formData = new FormData();
    formData.append('idDocument', idFile); // Changed from 'idFile' to 'idDocument' to match backend
    formData.append('idNumber', idNumber);

    try {
      const result = await uploadIdDocument(formData);
      notify(result.replaced ? '✅ ID replaced successfully' : '✅ ID uploaded successfully');
      setIdFile(null);
      setIdNumber('');
      setShowIdModal(false);
      // Reload ID verification status
      loadIdVerificationStatus();
    } catch (error) {
      notify(error.response?.data?.message || '❌ Failed to upload ID');
    } finally {
      setIdUploading(false);
    }
  };

  const handleDeleteId = async () => {
    if (!await confirmDialog('Are you sure you want to delete your uploaded ID? You will need to upload it again if required.')) {
      return;
    }

    setIdDeleting(true);
    try {
      await deleteIdDocument();
      notify('✅ ID deleted successfully');
      // Reload ID verification status
      loadIdVerificationStatus();
    } catch (error) {
      console.error('Error deleting ID:', error);
      notify(error.response?.data?.message || '❌ Failed to delete ID');
    } finally {
      setIdDeleting(false);
    }
  };

  const handleCancelOrder = async (orderId) => {
    if (!await confirmDialog('Are you sure you want to cancel this order?')) {
      return;
    }

    try {
      setCancellingOrderId(orderId);
      await cancelOrder(orderId);
      notify('✅ Order cancelled successfully!');
      // Refresh orders list
      fetchOrders();
    } catch (error) {
      notify(error.response?.data?.message || '❌ Failed to cancel order');
    } finally {
      setCancellingOrderId(null);
    }
  };

  const getStatusBadge = (status) => {
    const statusStyles = {
      pending: 'bg-yellow-100 text-yellow-800',
      assigned: 'bg-blue-100 text-blue-800',
      'picked-up': 'bg-purple-100 text-purple-800',
      delivered: 'bg-green-100 text-green-800',
      cancelled: 'bg-red-100 text-red-800',
      'cancelled-by-customer': 'bg-red-100 text-red-800',
    };
    return (
      <span className={`px-3 py-1 rounded-full text-xs font-medium ${statusStyles[status] || 'bg-gray-100 text-gray-800'}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  if (!user) return null;

  const hasTradeInOrders = orders.some(order => order.isTradeIn);

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white">
      {/* Hero Section with Greeting */}
      <section className="py-20 px-6">
        <div className="container mx-auto text-center">
          <div className="mb-8">
            <div className="inline-flex items-center justify-center w-20 h-20 bg-emerald-100 rounded-full mb-4">
              <svg className="w-10 h-10 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <h1 className="text-5xl font-bold text-gray-900 mb-4">
              Welcome back, <span className="text-emerald-500">{user.name || 'User'}</span>!
            </h1>
            <p className="text-xl text-gray-600 mb-8">
              Ready to explore premium refurbished iPhones or sell your old device?
            </p>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto mt-12">
            {/* Buy Card */}
            <Link to="/buy" className="group">
              <div className="bg-white p-8 rounded-2xl shadow-lg border-2 border-gray-200 hover:border-emerald-500 transition-all duration-300 hover:shadow-xl h-full flex flex-col">
                <div className="bg-emerald-100 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 group-hover:bg-emerald-500 transition-colors">
                  <svg className="w-8 h-8 text-emerald-600 group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h3 className="text-2xl font-bold text-gray-900 mb-2">Shop Phones</h3>
                <p className="text-gray-600 mb-4 flex-grow">Browse pre-owned iPhones and review the details provided for each listing.</p>
                <div className="text-emerald-500 font-medium group-hover:text-emerald-600 flex items-center justify-center">
                  Browse Collection
                  <svg className="w-5 h-5 ml-2 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </div>
              </div>
            </Link>

            {/* Sell Card */}
            <Link to="/sell" className="group">
              <div className="bg-white p-8 rounded-2xl shadow-lg border-2 border-gray-200 hover:border-emerald-500 transition-all duration-300 hover:shadow-xl h-full flex flex-col">
                <div className="bg-emerald-100 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 group-hover:bg-emerald-500 transition-colors">
                  <svg className="w-8 h-8 text-emerald-600 group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                  </svg>
                </div>
                <h3 className="text-2xl font-bold text-gray-900 mb-2">Sell Phone</h3>
                <p className="text-gray-600 mb-4 flex-grow">Get an estimated trade-in offer, book an inspection, and review the final offer with Phoneify.</p>
                <div className="text-emerald-500 font-medium group-hover:text-emerald-600 flex items-center justify-center">
                  Sell Your Phone
                  <svg className="w-5 h-5 ml-2 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </div>
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* Orders Section */}
      <section className="py-12 px-6">
        <div className="container mx-auto max-w-6xl">
          <h2 className="text-3xl font-bold text-gray-900 mb-8">Your Orders</h2>

          {hasTradeInOrders && !idVerification.isUploaded && (
            <div className="mb-8 bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-orange-200 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <p className="text-sm text-orange-800 font-semibold mb-1">ID verification needed</p>
                  <p className="text-lg font-bold text-gray-900">Upload your government ID to speed up payout.</p>
                  <p className="text-sm text-gray-700 mt-1">We require a clear Aadhar/PAN/Driving License copy for sell orders. Your data stays encrypted and secure.</p>
                </div>
                <button
                  onClick={() => setShowIdModal(true)}
                  className="px-5 py-3 bg-gradient-to-r from-orange-500 to-amber-500 text-white font-semibold rounded-xl shadow hover:shadow-md transition"
                >
                  📤 Upload ID
                </button>
              </div>
            </div>
          )}

          {hasTradeInOrders && idVerification.isUploaded && (
            <div className="mb-8 bg-gradient-to-r from-emerald-50 to-green-50 border-2 border-emerald-200 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">✅</span>
                  <div>
                    <p className="text-lg font-bold text-emerald-900">{getIdVerificationLabel(idVerification)}</p>
                    <p className="text-sm text-emerald-700">
                      {idVerification.verifiedByAdmin ? 'Verified by admin. Thanks!' : 'Pending admin verification. We will notify you once approved.'}
                    </p>
                    {idVerification.uploadedAt && (
                      <p className="text-xs text-emerald-600 mt-1">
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
                <div className="flex flex-wrap gap-3">
                  <UploadedIdPreview />
                  <button
                    onClick={() => setShowIdModal(true)}
                    className="px-4 py-2 bg-blue-500 text-white font-semibold rounded-lg hover:bg-blue-600 transition"
                  >
                    🔄 Reupload
                  </button>
                  <button
                    onClick={handleDeleteId}
                    disabled={idDeleting}
                    className="px-4 py-2 bg-red-500 text-white font-semibold rounded-lg hover:bg-red-600 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {idDeleting ? 'Deleting...' : '🗑️ Delete'}
                  </button>
                </div>
              </div>
            </div>
          )}
          {loadingOrders ? (
            <div className="flex justify-center py-12">
              <LoadingSpinner />
            </div>
          ) : ordersError ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-800"><p>{ordersError}</p><button onClick={fetchOrders} className="mt-3 rounded-lg border border-red-300 px-3 py-2 font-semibold">Retry loading orders</button></div>
          ) : orders.length === 0 ? (
            <div className="bg-white rounded-2xl shadow-lg p-12 border border-gray-200 text-center">
              <svg className="w-16 h-16 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
              </svg>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">No orders yet</h3>
              <p className="text-gray-600 mb-6">Start shopping to see your orders here</p>
              <Link to="/buy" className="inline-block px-6 py-3 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600">
                Browse Phones
              </Link>
            </div>
          ) : (
            <>
              {/* Purchase Orders */}
              {orders.filter(order => !order.isTradeIn).length > 0 && (
                <div className="mb-12">
                  <h3 className="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-2">
                    <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                    </svg>
                    Purchase Orders
                  </h3>
                  <div className="space-y-4">
                    {orders.filter(order => !order.isTradeIn).map((order) => (
                      <div key={order._id} className="bg-white rounded-xl shadow-lg border border-blue-200 p-6 hover:shadow-xl transition-shadow">
                        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                          <div className="flex-1 flex items-start gap-4">
                            <PhoneCatalogImage
                              model={order.phoneId?.model}
                              coverImage={order.phoneId?.images?.[0]}
                              label={order.phoneId?.model || 'Ordered iPhone'}
                              width={240}
                              className="h-20 w-20 shrink-0 rounded-lg bg-gray-100 object-contain"
                            />
                            <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-3 mb-2">
                              {getStatusBadge(order.status)}
                              <span className="text-xs font-medium bg-blue-100 text-blue-800 px-3 py-1 rounded-full">
                                Purchase
                              </span>
                            </div>
                            
                            <h3 className="text-lg font-semibold text-gray-900 mb-1">
                              {`${order.phoneId?.model || 'iPhone'} - ${order.phoneId?.storage || ''}`}
                            </h3>
                            
                            <div className="space-y-1">
                              <p className="text-sm text-gray-900">
                                <span className="font-medium">Price:</span> ₹{order.buyPriceAtOrder ?? order.phoneId?.price ?? 0}
                              </p>
                              <p className="text-sm text-gray-900">
                                <span className="font-medium">Delivery:</span> {order.deliveryAddress || 'Not provided'}
                              </p>
                              {order.deliverySchedule?.dueDateKey && !['cancelled', 'delivered'].includes(order.status) && <div className="mt-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
                                {order.deliverySchedule.startedAt ? 'Out for delivery' : order.deliverySchedule.dateKey ? `Tentative delivery: ${order.deliverySchedule.dateKey} at ${order.deliverySchedule.tentativeTime} IST` : `Delivery due by ${order.deliverySchedule.dueDateKey} (IST) — executive will confirm a day and time.`}
                              </div>}
                              <Link to={`/support/order/${encodeURIComponent(order._id)}`} state={{ deviceName: [order.phoneId?.model, order.phoneId?.storage].filter(Boolean).join(' · ') }} className="inline-block text-sm font-semibold text-emerald-800 underline">Contact Support</Link>
                            </div>
                            </div>
                          </div>
                          
                          <div className="text-right">
                            <p className="text-xs text-gray-900 mb-2">
                              {new Date(order.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric'
                              })}
                            </p>
                            {order.executiveId ? (
                              <div className="text-xs bg-gray-50 rounded-lg p-2 text-gray-900">
                                <p className="font-medium">Executive Assigned</p>
                                <p>{order.executiveId.name}</p>
                              </div>
                            ) : null}
                            {(order.status === 'pending' || (order.status === 'assigned' && order.deliverySchedule?.dueDateKey && !order.deliverySchedule.startedAt)) && (
                              <button
                                onClick={() => handleCancelOrder(order._id)}
                                disabled={cancellingOrderId === order._id}
                                className="mt-2 px-4 py-2 bg-red-500 text-white text-sm rounded-lg hover:bg-red-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                              >
                                {cancellingOrderId === order._id ? 'Cancelling...' : 'Cancel Order'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Trade-In Orders */}
              {orders.filter(order => order.isTradeIn).length > 0 && (
                <div>
                  <h3 className="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-2">
                    <svg className="w-6 h-6 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                    </svg>
                    Sell Phone Orders
                  </h3>
                  <Link to="/my-sell-orders" className="mb-4 inline-block font-semibold text-emerald-800 underline">View all sell orders</Link>
                  <div className="space-y-4">
                    {orders.filter(order => order.isTradeIn).map((order) => (
                      <div key={order._id} className="bg-white rounded-xl shadow-lg border border-emerald-200 p-6 hover:shadow-xl transition-shadow">
                        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                              {getStatusBadge(order.status)}
                              <span className="text-xs font-medium bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full">
                                Sell
                              </span>
                            </div>
                            
                            <h3 className="text-lg font-semibold text-gray-900 mb-1">
                              {`${order.tradeInDetails?.model || 'Device'} - ${order.tradeInDetails?.storage || ''}`}
                            </h3>
                            
                            <div className="space-y-1">
                              <TradeInPriceSummary order={order} compact />
                              <Link to={`/my-sell-orders?orderId=${encodeURIComponent(order._id)}`} className="inline-block text-sm font-semibold text-emerald-800 underline">View trade-in details and offers</Link>
                              <Link to={`/support/order/${encodeURIComponent(order._id)}`} state={{ deviceName: [order.tradeInDetails?.model, order.tradeInDetails?.storage].filter(Boolean).join(' · ') }} className="ml-3 inline-block text-sm font-semibold text-emerald-800 underline">Contact Support</Link>
                              <p className="text-sm text-gray-900">
                                <span className="font-medium">Pickup:</span> {order.tradeInDetails?.pickupAddress || 'Not provided'}
                              </p>
                              {order.tradeInDetails?.pickupSlot?.date && (
                                <p className="text-sm text-gray-900">
                                  <span className="font-medium">Slot:</span>{' '}
                                  {new Date(order.tradeInDetails.pickupSlot.date).toLocaleDateString('en-IN', {
                                    timeZone: 'Asia/Kolkata',
                                    weekday: 'short',
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                  })}
                                  {order.tradeInDetails.pickupSlot.timeSlot ? ` • ${order.tradeInDetails.pickupSlot.timeSlot}` : ''}
                                </p>
                              )}
                            </div>

                            {(() => {
                              const slotDate = order.tradeInDetails?.pickupSlot?.date;
                              const isTodaySlot =
                                slotDate &&
                                isSameDay(slotDate, new Date()) &&
                                ['pending', 'assigned'].includes(order.status);

                              if (!isTodaySlot) return null;

                              return (
                                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                                  <p className="text-sm font-semibold text-emerald-900">⏰ Pickup day update</p>
                                  <p className="text-xs text-emerald-800 mt-1">
                                    {order.tradeInDetails?.schedule?.state === 'assigned' ? 'Executive assigned. Arrival time to be confirmed within 8 AM–8 PM IST.' : 'Phoneify will confirm your pickup day and executive.'}
                                  </p>
                                  <div className="mt-3 flex gap-2">
                                    <button
                                      onClick={() => openTodayActions(order._id, 'extend')}
                                      className="flex-1 px-3 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 transition-colors"
                                    >
                                      Extend Slot
                                    </button>
                                    <button
                                      onClick={() => openTodayActions(order._id, 'cancel')}
                                      className="flex-1 px-3 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 transition-colors"
                                    >
                                      Cancel & Feedback
                                    </button>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                          
                          <div className="text-right">
                            <p className="text-xs text-gray-900 mb-2">
                              {new Date(order.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric'
                              })}
                            </p>
                            {order.executiveId ? (
                              <div className="text-xs bg-gray-50 rounded-lg p-2 text-gray-900">
                                <p className="font-medium">Executive Assigned</p>
                                <p>{order.executiveId.name}</p>
                              </div>
                            ) : order.status === 'pending' ? (
                              <button
                                onClick={() => handleCancelOrder(order._id)}
                                disabled={cancellingOrderId === order._id}
                                className="mt-2 px-4 py-2 bg-red-500 text-white text-sm rounded-lg hover:bg-red-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                              >
                                {cancellingOrderId === order._id ? 'Cancelling...' : 'Cancel Order'}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Today Actions Modal (extend slot / cancel with feedback) */}
      {showTodayActionsModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-bold text-gray-900">
                {todayActionMode === 'extend' ? 'Extend Pickup Slot' : 'Cancel Order (Feedback)'}
              </h3>
              <p className="text-sm text-gray-600 mt-1">
                {todayActionMode === 'extend'
                  ? 'Choose a new pickup day.'
                  : 'Please share feedback to help us improve our service.'}
              </p>
            </div>

            <div className="p-6 space-y-4">
              {todayActionMode === 'extend' ? (
                <>
                  <div>
                    <p className="text-sm font-semibold text-gray-700 mb-2">Select new date</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {availableDates.map((d) => (
                        <button
                          key={d.date}
                          type="button"
                          onClick={() => setNewDate(d.date)}
                          className={`border rounded-lg p-3 text-left transition-colors ${
                            newDate === d.date ? 'border-blue-600 bg-blue-50' : 'border-gray-200 hover:border-blue-300'
                          }`}
                        >
                          <p className="font-semibold text-gray-900">{d.dayName}</p>
                          <p className="text-xs text-gray-600">{d.date}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                  <p className="text-sm font-semibold text-gray-700 mb-2">Reason (required)</p>
                    <textarea
                      value={updateReason}
                      onChange={(e) => setUpdateReason(e.target.value)}
                      className="w-full border border-gray-200 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-blue-500 text-black"
                      rows={3}
                      placeholder="Reason for extending slot..."
                    />
                  </div>
                </>
              ) : (
                <div>
                  <p className="text-sm font-semibold text-gray-700 mb-2">Feedback (required)</p>
                  <textarea
                    value={customerFeedback}
                    onChange={(e) => setCustomerFeedback(e.target.value)}
                    className="w-full border border-gray-200 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-red-500 text-black"
                    rows={4}
                    placeholder="Why are you cancelling today?"
                  />
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTodayActionsModal(false)}
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-900 hover:bg-gray-50"
                  disabled={submittingTodayAction}
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={submitTodayAction}
                  className={`flex-1 px-4 py-2 rounded-lg text-white ${
                    todayActionMode === 'extend'
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                  disabled={submittingTodayAction}
                >
                  {submittingTodayAction ? 'Submitting...' : (todayActionMode === 'extend' ? 'Update Slot' : 'Cancel Now')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* User Info Section */}
      <section className="py-12 px-6 bg-gray-50">
        <div className="container mx-auto max-w-4xl">
          <h2 className="text-3xl font-bold text-gray-900 mb-8 text-center">Your Profile</h2>
          <div className="bg-white rounded-2xl shadow-lg p-8 border border-gray-200">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {user.name && (
                <div className="flex items-start space-x-3">
                  <svg className="w-6 h-6 text-emerald-500 mt-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  <div>
                    <p className="text-sm text-gray-500">Name</p>
                    <p className="text-lg font-medium text-gray-900">{user.name}</p>
                  </div>
                </div>
              )}
              {user.email && (
                <div className="flex items-start space-x-3">
                  <svg className="w-6 h-6 text-emerald-500 mt-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  <div>
                    <p className="text-sm text-gray-500">Email</p>
                    <p className="text-lg font-medium text-gray-900">{user.email}</p>
                  </div>
                </div>
              )}
              {user.phoneNumber && (
                <div className="flex items-start space-x-3">
                  <svg className="w-6 h-6 text-emerald-500 mt-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                  <div>
                    <p className="text-sm text-gray-500">Phone</p>
                    <p className="text-lg font-medium text-gray-900">{user.phoneNumber}</p>
                  </div>
                </div>
              )}
              <div className="flex items-start space-x-3">
                <svg className="w-6 h-6 text-emerald-500 mt-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                <div>
                  <p className="text-sm text-gray-500">Account Status</p>
                  <p className="text-lg font-medium text-emerald-600">Active</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-16 px-6">
        <div className="container mx-auto max-w-6xl">
          <h2 className="text-3xl font-bold text-gray-900 mb-12 text-center">Why Choose Phoneify?</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="text-center">
              <div className="bg-emerald-100 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">Certified Quality</h3>
              <p className="text-gray-600">Every phone undergoes rigorous testing and certification</p>
            </div>
            <div className="text-center">
              <div className="bg-emerald-100 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">Best Prices</h3>
              <p className="text-gray-600">Competitive pricing with transparent trade-in valuations</p>
            </div>
            <div className="text-center">
              <div className="bg-emerald-100 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">Fast Service</h3>
              <p className="text-gray-600">Quick processing and free doorstep pickup & delivery</p>
            </div>
          </div>
        </div>
      </section>

      {/* ID Upload Modal */}
      {showIdModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" role="dialog" aria-modal="true" aria-label="Upload ID Document">
            <div className="bg-gradient-to-r from-orange-50 to-amber-50 border-b border-gray-200 px-8 py-6">
              <h2 className="text-2xl font-bold text-gray-900">📄 Upload ID Document</h2>
              <p className="text-gray-600 mt-1">Upload your Aadhar Card or any government-issued ID</p>
            </div>

            <div className="p-8 space-y-6">
              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4">
                <p className="text-blue-800 font-semibold mb-2">📋 Requirements:</p>
                <ul className="text-sm text-blue-700 space-y-1 list-disc list-inside">
                  <li>Clear photo or scan of your ID (front side)</li>
                  <li>File formats: JPEG, PNG, or PDF</li>
                  <li>Maximum file size: 5MB</li>
                  <li>12-digit Aadhar number required</li>
                </ul>
              </div>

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

              <div>
                <label htmlFor="dashboard-id-file-input" className="block text-lg font-semibold text-gray-900 mb-2">
                  Upload Document <span className="text-red-500">*</span>
                </label>
                <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:border-orange-400 transition-colors">
                  <input
                    type="file"
                    ref={idFileInput}
                    onChange={handleIdFileChange}
                    accept=".jpg,.jpeg,.png,.pdf"
                    className="peer sr-only"
                    id="dashboard-id-file-input"
                  />
                  <div className="peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-orange-500">
                    {idFile ? (
                      <div className="space-y-2">
                        <p className="text-lg font-semibold text-emerald-600">✓ File Selected</p>
                        <p className="text-sm text-gray-700">{idFile.name}</p>
                        <p className="text-xs text-gray-500">{(idFile.size / 1024).toFixed(2)} KB</p>
                        <label htmlFor="dashboard-id-file-input" className="block cursor-pointer text-sm font-semibold text-emerald-700 underline">Choose another file</label>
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
                        <label htmlFor="dashboard-id-file-input" className="block cursor-pointer text-lg font-semibold text-gray-700">Click to choose file</label>
                        <p className="text-xs text-gray-400">JPEG, PNG, PDF (max 5MB)</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <IdDocumentPreview file={idFile} />

              <div className="bg-green-50 border border-green-200 rounded-2xl p-4">
                <div className="flex items-start gap-3">
                  <span className="text-2xl">🔒</span>
                  <div>
                    <p className="text-green-800 font-semibold mb-1">Your data is secure</p>
                    <p className="text-sm text-green-700">
                      We use this document only for verification and payout compliance.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex gap-4 pt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowIdModal(false);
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

export default DashboardPage;
