import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../components/Button';
import DelayedLoadingSpinner from '../components/DelayedLoadingSpinner';
import NotesCard from '../components/NotesCard';
import { getExecutiveTasks, updateTaskStatus, getVerificationOrders, submitVerification, updateAfterVisitPrice } from '../api/executive';
import { getOptimizedCloudinaryUrl } from '../utils/cloudinaryUrl';

const buildPickupSlotCopy = (slot) => {
  if (!slot?.date) return null;
  const displayDate = new Date(slot.date).toLocaleDateString('en-IN', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const context = slot.executiveConfirmedAt
    ? `Executive confirmed on ${new Date(slot.executiveConfirmedAt).toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
      })}`
    : 'Customer-selected within 2-day window';
  return { displayDate, context };
};

const ExecutiveVerificationPage = () => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [updatingTaskId, setUpdatingTaskId] = useState(null);
  const [taskError, setTaskError] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [verificationForm, setVerificationForm] = useState({
    imeiNumber: '',
    conditionMatches: 'yes',
    bodyCondition: 'no-change',
    screenCondition: 'no-change',
    batteryCondition: 'no-change',
    functionalIssues: 'no-issues',
    additionalNotes: '',
    revisedPrice: '',
    afterVisitPrice: '',  // NEW: Negotiated price after inspection
    priceApprovalNotes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Prevent the ₹1 rounding bug by forcing every rupee input to stay an integer before it hits the API
  const normalizeRupeeValue = (value) => {
    if (value === '' || value === null || value === undefined) return null;
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) return null;
    return Math.round(numericValue);
  };

  const handleAfterVisitPriceChange = (rawValue) => {
    if (rawValue === '' || rawValue === null || rawValue === undefined) {
      setVerificationForm((prev) => ({ ...prev, afterVisitPrice: '' }));
      return;
    }
    const normalized = normalizeRupeeValue(rawValue);
    setVerificationForm((prev) => ({
      ...prev,
      afterVisitPrice: normalized ?? prev.afterVisitPrice,
    }));
  };

  useEffect(() => {
    loadOrders();
    loadTasks();
  }, []);

  const loadTasks = async () => {
    try {
      setTaskError('');
      const data = await getExecutiveTasks();
      setTasks(data.tasks || []);
    } catch (err) {
      setTaskError(err.response?.data?.message || 'Failed to load pickup and delivery tasks');
    } finally {
      setTasksLoading(false);
    }
  };

  const handleTaskStatus = async (task, status) => {
    setUpdatingTaskId(task._id);
    setTaskError('');
    try {
      await updateTaskStatus({ taskId: task._id, status });
      await Promise.all([loadTasks(), loadOrders()]);
    } catch (err) {
      setTaskError(err.response?.data?.message || 'Failed to update task');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const loadOrders = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getVerificationOrders();
      setOrders(data.orders || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = (order) => {
    setSelectedOrder(order);
    const originalPrice = order.tradeInDetails?.calculatedPrice || order.tradeInDetails?.approxPrice || 0;
    setVerificationForm({
      imeiNumber: '',
      conditionMatches: 'yes',
      bodyCondition: 'no-change',
      screenCondition: 'no-change',
      batteryCondition: 'no-change',
      functionalIssues: 'no-issues',
      additionalNotes: '',
      revisedPrice: originalPrice,
      afterVisitPrice: '',
      priceApprovalNotes: '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Calculate revised price based on condition selections
  const calculateRevisedPrice = () => {
    if (!selectedOrder) return 0;
    
    const originalPrice = selectedOrder.tradeInDetails?.calculatedPrice || selectedOrder.tradeInDetails?.approxPrice || 0;
    
    // If condition matches, no deduction
    if (verificationForm.conditionMatches === 'yes') {
      return originalPrice;
    }
    
    let deductions = 0;
    
    // Body condition deductions
    if (verificationForm.bodyCondition === 'minor-scratches') deductions += originalPrice * 0.05; // 5%
    if (verificationForm.bodyCondition === 'major-scratches') deductions += originalPrice * 0.10; // 10%
    if (verificationForm.bodyCondition === 'dents') deductions += originalPrice * 0.15; // 15%
    if (verificationForm.bodyCondition === 'cracked') deductions += originalPrice * 0.25; // 25%
    
    // Screen condition deductions
    if (verificationForm.screenCondition === 'minor-scratches') deductions += originalPrice * 0.05; // 5%
    if (verificationForm.screenCondition === 'visible-scratches') deductions += originalPrice * 0.10; // 10%
    if (verificationForm.screenCondition === 'cracked') deductions += originalPrice * 0.30; // 30%
    if (verificationForm.screenCondition === 'display-issue') deductions += originalPrice * 0.40; // 40%
    
    // Battery condition deductions
    if (verificationForm.batteryCondition === 'degraded-80') deductions += originalPrice * 0.05; // 5%
    if (verificationForm.batteryCondition === 'degraded-60') deductions += originalPrice * 0.10; // 10%
    if (verificationForm.batteryCondition === 'degraded-below-60') deductions += originalPrice * 0.20; // 20%
    
    // Functional issues deductions
    if (verificationForm.functionalIssues === 'camera-issue') deductions += originalPrice * 0.10; // 10%
    if (verificationForm.functionalIssues === 'speaker-mic-issue') deductions += originalPrice * 0.08; // 8%
    if (verificationForm.functionalIssues === 'button-issue') deductions += originalPrice * 0.05; // 5%
    if (verificationForm.functionalIssues === 'multiple-issues') deductions += originalPrice * 0.25; // 25%
    
    const revisedPrice = Math.max(originalPrice - deductions, 500); // Minimum ₹500
    return Math.round(revisedPrice);
  };

  // Update revised price when conditions change
  useEffect(() => {
    if (selectedOrder) {
      const newPrice = calculateRevisedPrice();
      setVerificationForm(prev => ({ ...prev, revisedPrice: newPrice }));
    }
  }, [
    verificationForm.conditionMatches,
    verificationForm.bodyCondition,
    verificationForm.screenCondition,
    verificationForm.batteryCondition,
    verificationForm.functionalIssues,
    selectedOrder
  ]);

  const handleSubmitVerification = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;

    try {
      setSubmitting(true);
      setError('');

      // Build condition notes from selections
      const conditionNotes = [];
      if (verificationForm.conditionMatches === 'no') {
        if (verificationForm.bodyCondition !== 'no-change') {
          conditionNotes.push(`Body: ${verificationForm.bodyCondition.replace('-', ' ')}`);
        }
        if (verificationForm.screenCondition !== 'no-change') {
          conditionNotes.push(`Screen: ${verificationForm.screenCondition.replace('-', ' ')}`);
        }
        if (verificationForm.batteryCondition !== 'no-change') {
          conditionNotes.push(`Battery: ${verificationForm.batteryCondition.replace('-', ' ')}`);
        }
        if (verificationForm.functionalIssues !== 'no-issues') {
          conditionNotes.push(`Functional: ${verificationForm.functionalIssues.replace('-', ' ')}`);
        }
      }
      
      if (verificationForm.additionalNotes) {
        conditionNotes.push(verificationForm.additionalNotes);
      }

      await submitVerification({
        orderId: selectedOrder._id,
        imeiNumber: verificationForm.imeiNumber,
        actualConditionNotes: conditionNotes.join('; '),
        additionalDamages: conditionNotes,
        revisedPrice: Number(verificationForm.revisedPrice),
      });

      const hasNegotiatedValue = verificationForm.afterVisitPrice !== '' && verificationForm.afterVisitPrice !== null && verificationForm.afterVisitPrice !== undefined;
      const shouldSendNegotiatedPrice = Boolean(
        hasNegotiatedValue || verificationForm.priceApprovalNotes?.trim()
      );

      if (shouldSendNegotiatedPrice) {
        const priceSource = hasNegotiatedValue ? verificationForm.afterVisitPrice : verificationForm.revisedPrice;
        const negotiatedAmount = normalizeRupeeValue(priceSource) ?? verificationForm.revisedPrice;
        await updateAfterVisitPrice({
          orderId: selectedOrder._id,
          afterVisitPrice: negotiatedAmount,
          notes: verificationForm.priceApprovalNotes?.trim(),
        });
      }

      alert('Verification submitted successfully! Admin has been notified.');
      setSelectedOrder(null);
      setVerificationForm({
        imeiNumber: '',
        conditionMatches: 'yes',
        bodyCondition: 'no-change',
        screenCondition: 'no-change',
        batteryCondition: 'no-change',
        functionalIssues: 'no-issues',
        additionalNotes: '',
        revisedPrice: '',
        afterVisitPrice: '',
        priceApprovalNotes: '',
      });
      loadOrders();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit verification');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (status) => {
    const badges = {
      'assigned': 'bg-blue-100 text-blue-700',
      'picked-up': 'bg-purple-100 text-purple-700',
      'in-verification': 'bg-yellow-100 text-yellow-700',
      'awaiting-customer-approval': 'bg-orange-100 text-orange-700',
      'completed': 'bg-green-100 text-green-700',
      'cancelled': 'bg-red-100 text-red-700',
    };
    return badges[status] || 'bg-gray-100 text-gray-700';
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <DelayedLoadingSpinner />
        <p className="mt-4 text-gray-600">Loading verification orders...</p>
      </div>
    );
  }

  const selectedPickupSlotInfo = selectedOrder?.tradeInDetails
    ? buildPickupSlotCopy(selectedOrder.tradeInDetails.pickupSlot)
    : null;

  // Helper: render customer pickup instructions when present and executive assigned
  const CustomerPickupInstructions = ({ order }) => {
    const note = order?.tradeInDetails?.notes;
    if (!note) return null;
    // Only show when executive assigned
    if (!order?.executiveId) return null;
    return (
      <div className="mb-4">
        <NotesCard
          title="Customer Pickup Instructions"
          subtitle="(Provided by customer)"
          note={note}
          icon="📦"
          containerClassName="bg-indigo-50 border border-indigo-100"
          source="Customer"
        />
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">Executive Worklist</h1>
          <p className="text-gray-600 mt-2">Manage assigned pickups and deliveries, then verify trade-in devices.</p>
        </div>

        <section className="bg-white rounded-2xl shadow-lg border border-gray-200 p-6 mb-8">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-xl font-bold text-gray-900">Pickup and Delivery Tasks</h2>
              <p className="text-sm text-gray-600 mt-1">Only tasks assigned to your account appear here.</p>
            </div>
            <button onClick={loadTasks} disabled={tasksLoading} className="text-sm font-semibold text-emerald-700 hover:text-emerald-800 disabled:opacity-50">
              Refresh
            </button>
          </div>
          {taskError && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{taskError}</div>}
          {tasksLoading ? (
            <p className="text-sm text-gray-600">Loading tasks…</p>
          ) : tasks.length === 0 ? (
            <p className="rounded-xl bg-gray-50 p-5 text-sm text-gray-600">No pickup or delivery tasks are assigned to you.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {tasks.map((task) => {
                const order = task.orderId;
                const tradeIn = Boolean(order?.isTradeIn);
                const address = tradeIn ? order?.tradeInDetails?.pickupAddress : order?.deliveryAddress;
                const device = tradeIn
                  ? order?.tradeInDetails?.model || order?.tradeInDetails?.deviceId?.displayName
                  : order?.phoneId?.model;
                const closed = ['completed', 'cancelled'].includes(task.status);
                return (
                  <article key={task._id} className="rounded-xl border border-gray-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-gray-900">{task.taskType === 'pickup' ? 'Pickup' : 'Delivery'} · {device || 'Device'}</p>
                        <p className="mt-1 text-sm text-gray-600">Order #{order?._id?.slice(-8).toUpperCase() || 'Unavailable'}</p>
                      </div>
                      <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold capitalize text-gray-700">{task.status.replace('-', ' ')}</span>
                    </div>
                    {order && <p className="mt-3 text-sm text-gray-700">Customer: {order.customerId?.name || order.tradeInDetails?.customerName || 'Customer'}{order.customerId?.phoneNumber ? ` · ${order.customerId.phoneNumber}` : ''}</p>}
                    {address && <p className="mt-2 text-sm text-gray-700">Address: {address}</p>}
                    {order?.tradeInDetails?.pickupSlot?.date && <p className="mt-2 text-sm text-gray-600">Pickup: {new Date(order.tradeInDetails.pickupSlot.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
                    {!order && <p className="mt-3 text-sm text-red-700">The linked order is unavailable. Contact an admin before proceeding.</p>}
                    {order && !closed && (
                      <div className="mt-4 flex gap-2">
                        {task.status === 'pending' && <button onClick={() => handleTaskStatus(task, 'in-progress')} disabled={updatingTaskId === task._id} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Start task</button>}
                        <button onClick={() => handleTaskStatus(task, 'completed')} disabled={updatingTaskId === task._id} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{updatingTaskId === task._id ? 'Saving…' : 'Mark complete'}</button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {error && (
          <div className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 text-red-700">
            {error}
          </div>
        )}

        {/* Verification Form */}
        {selectedOrder && (
          <div className="bg-white rounded-2xl shadow-lg border border-gray-200 p-8 mb-8">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-gray-900">Verify Device</h2>
              <button
                onClick={() => setSelectedOrder(null)}
                className="text-gray-500 hover:text-gray-700"
              >
                ✕ Close
              </button>
            </div>

            <div className="bg-gray-50 rounded-xl p-6 mb-6">
              <h3 className="font-semibold text-gray-900 mb-4">Order Details</h3>
              
              {/* Order Status Progress */}
              <div className="mb-6 bg-white rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-gray-700">Order Status:</span>
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusBadge(selectedOrder.status)}`}>
                    {selectedOrder.status.replace('-', ' ').toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <div className={`flex-1 h-2 rounded-full ${['assigned', 'picked-up', 'in-verification', 'awaiting-customer-approval', 'completed'].includes(selectedOrder.status) ? 'bg-emerald-500' : 'bg-gray-300'}`}></div>
                  <div className={`flex-1 h-2 rounded-full ${['picked-up', 'in-verification', 'awaiting-customer-approval', 'completed'].includes(selectedOrder.status) ? 'bg-emerald-500' : 'bg-gray-300'}`}></div>
                  <div className={`flex-1 h-2 rounded-full ${['in-verification', 'awaiting-customer-approval', 'completed'].includes(selectedOrder.status) ? 'bg-emerald-500' : 'bg-gray-300'}`}></div>
                  <div className={`flex-1 h-2 rounded-full ${['completed'].includes(selectedOrder.status) ? 'bg-emerald-500' : 'bg-gray-300'}`}></div>
                </div>
                <div className="flex items-center justify-between mt-2 text-xs text-gray-600">
                  <span>Assigned</span>
                  <span>Picked Up</span>
                  <span>In Review</span>
                  <span>Completed</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-gray-600">Order ID:</span>
                  <p className="font-medium text-gray-900">#{selectedOrder._id.toString().slice(-8).toUpperCase()}</p>
                </div>
                <div>
                  <span className="text-gray-600">Customer:</span>
                  <p className="font-medium text-gray-900">{selectedOrder.tradeInDetails?.customerName}</p>
                </div>
                <div>
                  <span className="text-gray-600">Contact:</span>
                  <p className="font-medium text-gray-900">{selectedOrder.customerId?.phoneNumber}</p>
                </div>
                <div>
                  <span className="text-gray-600">Email:</span>
                  <p className="font-medium text-gray-900 text-xs">{selectedOrder.tradeInDetails?.contactEmail || selectedOrder.customerId?.email || 'N/A'}</p>
                </div>
                <div className="col-span-2 flex items-center gap-3">
                  {selectedOrder.tradeInDetails?.deviceId?.coverImage && (
                    <img
                      src={getOptimizedCloudinaryUrl(selectedOrder.tradeInDetails.deviceId.coverImage, 240)}
                      alt={selectedOrder.tradeInDetails.deviceId.displayName || selectedOrder.tradeInDetails.model || 'Trade-in iPhone'}
                      className="h-16 w-16 shrink-0 rounded-lg bg-white object-cover"
                    />
                  )}
                  <div>
                    <span className="text-gray-600">Device:</span>
                    <p className="font-medium text-gray-900">
                      {selectedOrder.tradeInDetails?.model} ({selectedOrder.tradeInDetails?.storage})
                    </p>
                  </div>
                </div>
                <div>
                  <span className="text-gray-600">Original Quote:</span>
                  <p className="font-medium text-emerald-600 text-lg">
                    ₹{(selectedOrder.tradeInDetails?.calculatedPrice || 0).toLocaleString()}
                  </p>
                </div>
                <div className="col-span-2">
                  <span className="text-gray-600">Pickup Address:</span>
                  <p className="font-medium text-gray-900">{selectedOrder.tradeInDetails?.pickupAddress}</p>
                </div>
                {selectedOrder && (
                  <div className="col-span-2">
                    <CustomerPickupInstructions order={selectedOrder} />
                  </div>
                )}
                {selectedOrder.tradeInDetails?.payoutMethod && (
                  <div>
                    <span className="text-gray-600">Payout Method:</span>
                    <p className="font-medium text-gray-900">{selectedOrder.tradeInDetails.payoutMethod}</p>
                  </div>
                )}
                <div>
                  <span className="text-gray-600">Pickup Slot:</span>
                  {selectedPickupSlotInfo ? (
                    <>
                      <p className="font-medium text-gray-900">{selectedPickupSlotInfo.displayDate}</p>
                      <p className="text-xs text-gray-600">{selectedPickupSlotInfo.context}</p>
                    </>
                  ) : (
                    <p className="font-medium text-gray-900">
                      {selectedOrder.tradeInDetails?.preferredSlot || 'Flexible window'}
                    </p>
                  )}
                </div>
                {selectedOrder.tradeInDetails?.accessories && selectedOrder.tradeInDetails.accessories.length > 0 && (
                  <div className="col-span-2">
                    <span className="text-gray-600">Accessories:</span>
                    <div className="flex flex-wrap gap-2 mt-1">
                      {selectedOrder.tradeInDetails.accessories.map((acc, idx) => (
                        <span key={idx} className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded-md text-xs font-medium">
                          {acc}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {selectedOrder.tradeInDetails?.notes && (
                  <div className="col-span-2">
                    <span className="text-gray-600">Customer Notes:</span>
                    <p className="font-medium text-gray-900">{selectedOrder.tradeInDetails.notes}</p>
                  </div>
                )}
                <div className="col-span-2 pt-2 border-t border-gray-200">
                  <span className="text-gray-600">Order Created:</span>
                  <p className="font-medium text-gray-900">
                    {new Date(selectedOrder.createdAt).toLocaleString('en-US', {
                      dateStyle: 'medium',
                      timeStyle: 'short'
                    })}
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmitVerification} className="space-y-6">
              {/* IMEI Number */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  IMEI Number *
                </label>
                <input
                  type="text"
                  value={verificationForm.imeiNumber}
                  onChange={(e) => setVerificationForm({ ...verificationForm, imeiNumber: e.target.value })}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="Enter 15-digit IMEI number"
                  pattern="[0-9]{15}"
                  required
                />
              </div>

              {/* Condition Match Question */}
              <div className="bg-blue-50 rounded-xl p-6 border border-blue-200">
                <label className="block text-base font-semibold text-gray-900 mb-4">
                  Does device condition match customer's reported condition? *
                </label>
                <div className="space-y-3">
                  <label className="flex items-center p-4 bg-white rounded-lg border-2 border-gray-300 cursor-pointer hover:border-emerald-500 transition-colors">
                    <input
                      type="radio"
                      name="conditionMatches"
                      value="yes"
                      checked={verificationForm.conditionMatches === 'yes'}
                      onChange={(e) => setVerificationForm({ ...verificationForm, conditionMatches: e.target.value })}
                      className="w-5 h-5 text-emerald-500"
                    />
                    <span className="ml-3 text-gray-900 font-medium">✓ Yes - Condition matches perfectly</span>
                  </label>
                  <label className="flex items-center p-4 bg-white rounded-lg border-2 border-gray-300 cursor-pointer hover:border-red-500 transition-colors">
                    <input
                      type="radio"
                      name="conditionMatches"
                      value="no"
                      checked={verificationForm.conditionMatches === 'no'}
                      onChange={(e) => setVerificationForm({ ...verificationForm, conditionMatches: e.target.value })}
                      className="w-5 h-5 text-red-500"
                    />
                    <span className="ml-3 text-gray-900 font-medium">✗ No - Device has additional issues</span>
                  </label>
                </div>
              </div>

              {/* Detailed Condition Assessment - Only show if condition doesn't match */}
              {verificationForm.conditionMatches === 'no' && (
                <div className="bg-yellow-50 rounded-xl p-6 border border-yellow-200 space-y-6">
                  <h3 className="text-lg font-bold text-gray-900 mb-4">Detailed Condition Assessment</h3>
                  
                  {/* Body Condition */}
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Body Condition
                    </label>
                    <select
                      value={verificationForm.bodyCondition}
                      onChange={(e) => setVerificationForm({ ...verificationForm, bodyCondition: e.target.value })}
                      className="w-full border border-gray-300 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none bg-white"
                    >
                      <option value="no-change">No Additional Issues</option>
                      <option value="minor-scratches">Minor Scratches</option>
                      <option value="major-scratches">Major Scratches</option>
                      <option value="dents">Dents/Bends</option>
                      <option value="cracked">Cracked Back Panel</option>
                    </select>
                  </div>

                  {/* Screen Condition */}
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Screen Condition
                    </label>
                    <select
                      value={verificationForm.screenCondition}
                      onChange={(e) => setVerificationForm({ ...verificationForm, screenCondition: e.target.value })}
                      className="w-full border border-gray-300 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none bg-white"
                    >
                      <option value="no-change">No Additional Issues</option>
                      <option value="minor-scratches">Minor Scratches</option>
                      <option value="visible-scratches">Visible Scratches</option>
                      <option value="cracked">Screen Cracked</option>
                      <option value="display-issue">Display Issues</option>
                    </select>
                  </div>

                  {/* Battery Condition */}
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Battery Health
                    </label>
                    <select
                      value={verificationForm.batteryCondition}
                      onChange={(e) => setVerificationForm({ ...verificationForm, batteryCondition: e.target.value })}
                      className="w-full border border-gray-300 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none bg-white"
                    >
                      <option value="no-change">Good (80-100%)</option>
                      <option value="degraded-80">Fair (70-79%)</option>
                      <option value="degraded-60">Poor (60-69%)</option>
                      <option value="degraded-below-60">Very Poor (&lt;60%)</option>
                    </select>
                  </div>

                  {/* Functional Issues */}
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Functional Issues
                    </label>
                    <select
                      value={verificationForm.functionalIssues}
                      onChange={(e) => setVerificationForm({ ...verificationForm, functionalIssues: e.target.value })}
                      className="w-full border border-gray-300 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none bg-white"
                    >
                      <option value="no-issues">No Functional Issues</option>
                      <option value="camera-issue">Camera Issues</option>
                      <option value="speaker-mic-issue">Speaker/Mic Issues</option>
                      <option value="button-issue">Button Not Working</option>
                      <option value="multiple-issues">Multiple Issues</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Additional Notes */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Additional Notes (Optional)
                </label>
                <textarea
                  rows={3}
                  value={verificationForm.additionalNotes}
                  onChange={(e) => setVerificationForm({ ...verificationForm, additionalNotes: e.target.value })}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="Any other observations..."
                />
              </div>

              {/* Revised Price Display */}
              <div className="bg-gradient-to-r from-emerald-50 to-blue-50 rounded-xl p-6 border-2 border-emerald-300">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">
                      System Calculated Price (After-Visit Offer)
                    </label>
                    <p className="text-3xl font-bold text-emerald-600">
                      ₹{verificationForm.revisedPrice.toLocaleString()}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      Original: ₹{(selectedOrder.tradeInDetails?.calculatedPrice || 0).toLocaleString()}
                      {verificationForm.conditionMatches === 'no' && verificationForm.revisedPrice < (selectedOrder.tradeInDetails?.calculatedPrice || 0) && (
                        <span className="ml-2 text-red-600 font-medium">
                          (-₹{((selectedOrder.tradeInDetails?.calculatedPrice || 0) - verificationForm.revisedPrice).toLocaleString()})
                        </span>
                      )}
                    </p>
                    {(selectedOrder.tradeInDetails?.calculatedPrice || 0) > verificationForm.revisedPrice && (
                      <p className="text-xs text-red-500 font-semibold">
                        Deduction Applied: ₹{((selectedOrder.tradeInDetails?.calculatedPrice || 0) - verificationForm.revisedPrice).toLocaleString()}
                      </p>
                    )}
                  </div>
                  {verificationForm.conditionMatches === 'yes' ? (
                    <span className="px-4 py-2 bg-green-100 text-green-700 rounded-full text-sm font-semibold">
                      ✓ No Deduction
                    </span>
                  ) : (
                    <span className="px-4 py-2 bg-yellow-100 text-yellow-700 rounded-full text-sm font-semibold">
                      ⚠ Price Adjusted
                    </span>
                  )}
                </div>
              </div>

              {/* After-Visit Price Negotiation Field */}
              <div className="bg-purple-50 rounded-xl p-6 border-2 border-purple-300">
                <label className="block text-sm font-semibold text-gray-900 mb-3">
                  📋 After-Visit Negotiated Price (Optional)
                </label>
                <p className="text-xs text-gray-600 mb-3">
                  If customer negotiated a different price during inspection, enter it here. This will be sent to admin for final approval before customer sees it.
                </p>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <div className="relative">
                      <span className="absolute left-4 top-3 text-2xl font-bold text-purple-600">₹</span>
                      <input
                        type="number"
                        value={verificationForm.afterVisitPrice === '' ? '' : verificationForm.afterVisitPrice}
                        onChange={(e) => handleAfterVisitPriceChange(e.target.value)}
                        className="w-full border border-gray-300 rounded-xl pl-12 pr-4 py-3 text-gray-900 focus:ring-2 focus:ring-purple-500 focus:outline-none"
                        placeholder={`Leave blank to use system price (₹${verificationForm.revisedPrice.toLocaleString()})`}
                        min="500"
                        step="1"
                      />
                    </div>
                  </div>
                </div>
                {verificationForm.afterVisitPrice && verificationForm.afterVisitPrice !== verificationForm.revisedPrice && (
                  <p className={`text-xs mt-2 ${verificationForm.afterVisitPrice > verificationForm.revisedPrice ? 'text-green-600' : 'text-orange-600'}`}>
                    {verificationForm.afterVisitPrice > verificationForm.revisedPrice 
                      ? `✓ Increased by ₹${(verificationForm.afterVisitPrice - verificationForm.revisedPrice).toLocaleString()}`
                      : `⚠ Reduced by ₹${(verificationForm.revisedPrice - verificationForm.afterVisitPrice).toLocaleString()}`
                    }
                  </p>
                )}

                <div className="mt-4">
                  <label className="block text-sm font-semibold text-gray-900 mb-2">
                    Executive Notes to Admin
                  </label>
                  <textarea
                    value={verificationForm.priceApprovalNotes}
                    onChange={(e) => setVerificationForm({ ...verificationForm, priceApprovalNotes: e.target.value })}
                    rows={3}
                    className="w-full border border-purple-200 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-purple-500 focus:outline-none bg-white"
                    placeholder="Share negotiation context, device observations, or customer promises for admin review"
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex gap-4">
                <Button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600"
                >
                  {submitting ? 'Submitting...' : '✓ Submit Verification & Send to Admin'}
                </Button>
                <Button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="bg-gray-200 text-gray-900 hover:bg-gray-300"
                >
                  Cancel
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Orders List */}
        <div className="bg-white rounded-2xl shadow-lg border border-gray-200 overflow-hidden">
          <div className="p-6 border-b border-gray-200">
            <h2 className="text-xl font-bold text-gray-900">Assigned Orders</h2>
            <p className="text-sm text-gray-600 mt-1">{orders.length} order(s) to verify</p>
          </div>

          {loading ? (
            <div className="p-12 text-center">
              <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-emerald-500 border-r-transparent"></div>
              <p className="mt-4 text-gray-600">Loading orders...</p>
            </div>
          ) : orders.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-gray-500">No orders to verify at the moment</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-200">
              {orders.map((order) => {
                const priceApproval = order.tradeInDetails?.priceApproval;
                const beforeVisitPrice = priceApproval?.beforeVisitPrice ?? order.tradeInDetails?.calculatedPrice ?? order.tradeInDetails?.approxPrice ?? 0;
                const proposedPrice = priceApproval?.afterVisitPrice;
                const priceDelta = proposedPrice ? proposedPrice - beforeVisitPrice : 0;
                const approvalStatus = priceApproval?.approvalStatus;
                const isDeclined = approvalStatus === 'rejected' || approvalStatus === 'declined';
                const pickupSlotInfo = buildPickupSlotCopy(order.tradeInDetails?.pickupSlot);

                return (
                <div key={order._id} className="p-6 hover:bg-gray-50 transition-colors">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="font-semibold text-gray-900 text-lg">
                          {order.tradeInDetails?.model}
                        </h3>
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusBadge(order.status)}`}>
                          {order.status.replace('-', ' ').toUpperCase()}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-gray-600">
                        <span>Order #{order._id.toString().slice(-8).toUpperCase()}</span>
                        <span>•</span>
                        <span>{new Date(order.createdAt).toLocaleDateString('en-US', { 
                          month: 'short', 
                          day: 'numeric',
                          year: 'numeric'
                        })}</span>
                      </div>
                    </div>
                  </div>

                  {/* Order Information Grid */}
                  <div className="bg-gray-50 rounded-lg p-4 mb-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                      <div>
                        <span className="text-gray-600 text-xs">Customer</span>
                        <p className="font-medium text-gray-900">{order.tradeInDetails?.customerName}</p>
                        <p className="text-xs text-gray-600">{order.customerId?.phoneNumber}</p>
                      </div>
                      <div>
                        <span className="text-gray-600 text-xs">Device Details</span>
                        <p className="font-medium text-gray-900">{order.tradeInDetails?.storage}</p>
                        <p className="text-xs text-gray-600">
                          {order.tradeInDetails?.batteryReplaced ? '🔋 Battery Replaced' : '🔋 Original Battery'}
                        </p>
                      </div>
                      <div>
                        <span className="text-gray-600 text-xs">Quote Amount</span>
                        <p className="font-medium text-emerald-600 text-lg">
                          ₹{(order.tradeInDetails?.calculatedPrice || 0).toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <span className="text-gray-600 text-xs">Pickup Slot</span>
                        {pickupSlotInfo ? (
                          <>
                            <p className="font-medium text-gray-900">{pickupSlotInfo.displayDate}</p>
                            <p className="text-xs text-gray-600">{pickupSlotInfo.context}</p>
                          </>
                        ) : (
                          <p className="font-medium text-gray-900">{order.tradeInDetails?.preferredSlot || 'Flexible window'}</p>
                        )}
                      </div>
                    </div>
                    
                    {/* Address */}
                    <div className="mt-3 pt-3 border-t border-gray-200">
                      <span className="text-gray-600 text-xs">Pickup Address</span>
                      <p className="font-medium text-gray-900 text-sm">{order.tradeInDetails?.pickupAddress}</p>
                    </div>

                    {/* Customer pickup instructions (visible after executive assigned) */}
                    {order.tradeInDetails?.notes && order.executiveId && (
                      <div className="mt-3">
                        <NotesCard
                          title="Customer Pickup Instructions"
                          subtitle="(Provided by customer)"
                          note={order.tradeInDetails.notes}
                          icon="📦"
                          containerClassName="bg-indigo-50 border border-indigo-100"
                          source="Customer"
                        />
                      </div>
                    )}

                    {/* Device Condition Summary */}
                    {(order.tradeInDetails?.screenDamage || order.tradeInDetails?.bodyDamage) && (
                      <div className="mt-3 pt-3 border-t border-gray-200">
                        <span className="text-gray-600 text-xs">Reported Issues</span>
                        <div className="flex gap-2 mt-1">
                          {order.tradeInDetails?.screenDamage && (
                            <span className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs">Screen Damage</span>
                          )}
                          {order.tradeInDetails?.bodyDamage && (
                            <span className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs">Body Damage</span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {order.tradeInDetails?.verification?.imeiNumber && (
                    <div className="bg-blue-50 rounded-lg p-4 mb-4">
                      <h4 className="font-semibold text-blue-900 text-sm mb-3 flex items-center gap-2">
                        <span>✓</span> Verification Completed
                      </h4>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                        <div>
                          <span className="text-blue-600 text-xs">IMEI Number</span>
                          <p className="font-mono font-medium text-blue-900">{order.tradeInDetails.verification.imeiNumber}</p>
                        </div>
                        <div>
                          <span className="text-blue-600 text-xs">Revised Price</span>
                          <p className="font-medium text-blue-900 text-lg">
                            ₹{order.tradeInDetails.verification.revisedPrice?.toLocaleString()}
                          </p>
                        </div>
                        <div>
                          <span className="text-blue-600 text-xs">Verified At</span>
                          <p className="font-medium text-blue-900">
                            {new Date(order.tradeInDetails.verification.verifiedAt).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </p>
                        </div>
                        {order.tradeInDetails.verification.actualConditionNotes && (
                          <div className="col-span-2 md:col-span-3">
                            <NotesCard
                              title="Executive Inspection Notes"
                              note={order.tradeInDetails.verification.actualConditionNotes}
                              timestamp={order.tradeInDetails.verification.verifiedAt}
                            />
                          </div>
                        )}
                        {order.tradeInDetails.verification.additionalDamages && order.tradeInDetails.verification.additionalDamages.length > 0 && (
                          <div className="col-span-2 md:col-span-3">
                            <NotesCard
                              title="Additional Damages Found"
                              note={order.tradeInDetails.verification.additionalDamages.join('\n')}
                            />
                          </div>
                        )}
                        {proposedPrice && (
                          <div className="col-span-2 md:col-span-3 bg-white border border-orange-200 rounded-xl p-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <span className="text-xs text-orange-600 font-semibold uppercase tracking-wide">Executive Proposed Price</span>
                                <p className="text-lg font-semibold text-gray-900">
                                  ₹{proposedPrice.toLocaleString()}
                                </p>
                                <p className="text-xs text-gray-600">
                                  Original ₹{beforeVisitPrice.toLocaleString()} · {priceDelta >= 0 ? `+₹${priceDelta.toLocaleString()} (Increase)` : `-₹${Math.abs(priceDelta).toLocaleString()} (Deduction)`}
                                </p>
                              </div>
                              <span
                                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                                  approvalStatus === 'approved'
                                    ? 'bg-green-100 text-green-700'
                                    : isDeclined
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-yellow-100 text-yellow-700'
                                }`}
                              >
                                {approvalStatus === 'approved'
                                  ? 'Admin Approved'
                                  : isDeclined
                                  ? 'Declined by Admin'
                                  : 'Pending Admin Approval'}
                              </span>
                            </div>
                            {priceApproval?.executiveNotes && (
                              <NotesCard
                                title="Executive Inspection Notes"
                                note={priceApproval.executiveNotes}
                              />
                            )}
                            {approvalStatus === 'approved' && priceApproval?.finalApprovedPrice && (
                              <p className="text-xs text-green-700 font-semibold mt-2">
                                Final Approved Price: ₹{priceApproval.finalApprovedPrice.toLocaleString()}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex gap-3">
                    {order.status === 'completed' ? (
                      <div className="flex-1 text-center py-2 bg-green-100 text-green-700 rounded-xl font-semibold">
                        ✓ Deal Completed
                      </div>
                    ) : approvalStatus === 'approved' ? (
                      <div className="flex-1 text-center py-2 bg-emerald-100 text-emerald-700 rounded-xl font-semibold">
                        Admin approved final price
                      </div>
                    ) : isDeclined ? (
                      <div className="flex-1 text-center py-2 bg-red-50 text-red-600 rounded-xl font-semibold">
                        Admin declined price · Await next steps
                      </div>
                    ) : order.status === 'awaiting-customer-approval' ? (
                      <div className="flex-1 text-center py-2 bg-yellow-50 text-yellow-700 rounded-xl font-semibold">
                        Awaiting admin review · Customer will be notified automatically
                      </div>
                    ) : (
                      <Button
                        onClick={() => handleVerify(order)}
                        className="flex-1 bg-emerald-500 hover:bg-emerald-600"
                        disabled={selectedOrder?._id === order._id}
                      >
                        Verify Device
                      </Button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ExecutiveVerificationPage;
