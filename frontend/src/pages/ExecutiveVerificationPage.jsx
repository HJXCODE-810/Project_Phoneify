import { notify, promptDialog } from '../utils/dialogs';
import { useState } from 'react';
import { pollingInterval } from '../utils/apiRateLimit';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Button from '../components/Button';
import DelayedLoadingSpinner from '../components/DelayedLoadingSpinner';
import NotesCard from '../components/NotesCard';
import { getExecutiveTasks, updateTaskStatus, reportUnavailableToday, submitVerification } from '../api/executive';
import { getUser } from '../api/client';
import PhoneCatalogImage from '../components/PhoneCatalogImage';
import ExecutiveDeclaredAnswers from '../components/ExecutiveDeclaredAnswers';
import TradeInPriceSummary from '../components/TradeInPriceSummary';
import { groupExecutiveOrdersByStatus, getExecutiveTaskDisplayStatus } from '../utils/executiveOrderBoard';
import { getQueryUserId, queryKeys } from '../utils/queryKeys';
import { validateSellAnswers, toggleSellAnswer, computeConditionAdjustedLocalQuote } from '../utils/sellPricing';

const buildPickupSlotCopy = (slot) => {
  if (!slot?.date) return null;
  const displayDate = new Date(slot.date).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const context = slot.executiveConfirmedAt
    ? `Executive confirmed on ${new Date(slot.executiveConfirmedAt).toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
      })}`
    : 'Arrival time to be confirmed (8 AM–8 PM IST)';
  return { displayDate, context };
};

const ExecutiveVerificationPage = () => {
  const queryClient = useQueryClient();
  const worklistQueryKey = queryKeys.executiveWorklist(getQueryUserId(getUser()));
  const worklistQuery = useQuery({
    queryKey: worklistQueryKey,
    queryFn: async () => {
      const taskData = await getExecutiveTasks();
      const tasks = taskData.tasks || [];
      const ordersById = new Map();
      tasks.forEach((task) => {
        const order = task.orderId;
        if (task.taskType === 'pickup' && order?.isTradeIn && order._id) {
          ordersById.set(String(order._id), order);
        }
      });
      return {
        tasks,
        orders: Array.from(ordersById.values()),
      };
    },
    staleTime: 60_000,
    refetchInterval: query => pollingInterval(60_000, query),
    refetchIntervalInBackground: false,
  });
  const tasks = worklistQuery.data?.tasks || [];
  const orders = worklistQuery.data?.orders || [];
  const loading = worklistQuery.isLoading;
  const tasksLoading = worklistQuery.isLoading;
  const worklistError = worklistQuery.error?.response?.data?.message || 'Failed to refresh the executive worklist';
  const refreshWorklist = () => worklistQuery.refetch();
  const [updatingTaskId, setUpdatingTaskId] = useState(null);
  const [taskError, setTaskError] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderView, setOrderView] = useState('list');
  const [verificationForm, setVerificationForm] = useState({
    imeiNumber: '',
    actualAnswers: {},
    additionalNotes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleTaskStatus = async (task, status) => {
    setUpdatingTaskId(task._id);
    setTaskError('');
    try {
      await updateTaskStatus({ taskId: task._id, status });
      await queryClient.invalidateQueries({ queryKey: worklistQueryKey });
    } catch (err) {
      setTaskError(err.response?.data?.message || 'Failed to update task');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleUnavailableToday = async (task) => {
    const reason = await promptDialog('Why can you not cover this pickup day? Admin will be notified.');
    if (!reason?.trim()) return;
    setUpdatingTaskId(task._id);
    setTaskError('');
    try {
      await reportUnavailableToday(task._id, reason.trim());
      await queryClient.invalidateQueries({ queryKey: worklistQueryKey });
    } catch (err) {
      setTaskError(err.response?.data?.message || 'Could not report unavailability.');
    } finally { setUpdatingTaskId(null); }
  };

  const handleVerify = (order) => {
    setSelectedOrder(order);
    const declaredAnswers = order.tradeInDetails?.rawAnswers || {};
    const previousAnswers = order.tradeInDetails?.verification?.actualAnswers || declaredAnswers;
    setVerificationForm({
      imeiNumber: order.tradeInDetails?.verification?.imeiNumber || order.tradeInDetails?.declaredImeiNumber || '',
      actualAnswers: Object.fromEntries(Object.entries(previousAnswers).map(([key, value]) => [
        key,
        Array.isArray(value) ? [...value] : value,
      ])),
      additionalNotes: '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const inspectionQuestions = selectedOrder?.tradeInDetails?.conditionRuleSnapshot || [];
  const declaredAnswers = selectedOrder?.tradeInDetails?.rawAnswers || {};
  const inspectionQuote = selectedOrder ? computeConditionAdjustedLocalQuote({
    basePrice: selectedOrder.tradeInDetails?.basePrice ?? selectedOrder.tradeInDetails?.approxPrice,
    originalPrice: selectedOrder.tradeInDetails?.calculatedPrice ?? selectedOrder.tradeInDetails?.approxPrice,
    questions: inspectionQuestions,
    declaredAnswers,
    actualAnswers: verificationForm.actualAnswers,
  }) : null;
  const inspectionIssues = validateSellAnswers(verificationForm.actualAnswers, inspectionQuestions);
  const hasCompleteInspectionAnswers = inspectionQuestions.length > 0 && inspectionIssues.length === 0;
  const inspectionNeedsNotes = inspectionQuote?.conditionMatches === false
    || Boolean(selectedOrder?.tradeInDetails?.declaredImeiNumber && verificationForm.imeiNumber !== selectedOrder.tradeInDetails.declaredImeiNumber);

  const handleSubmitVerification = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    if (!hasCompleteInspectionAnswers) { setError(inspectionIssues[0]?.message || 'Saved inspection questions are unavailable. Ask admin to review this order.'); return; }

    try {
      setSubmitting(true);
      setError('');

      await submitVerification({
        orderId: selectedOrder._id,
        imeiNumber: verificationForm.imeiNumber,
        actualAnswers: verificationForm.actualAnswers,
        actualConditionNotes: verificationForm.additionalNotes.trim(),
        additionalDamages: [],
      });

      notify('Inspection submitted. Admin will review the IMEI and condition based offer.');
      setSelectedOrder(null);
      setVerificationForm({
        imeiNumber: '',
        actualAnswers: {},
        additionalNotes: '',
      });
      await queryClient.invalidateQueries({ queryKey: worklistQueryKey });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit verification');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (status) => {
    const badges = {
      'pending': 'bg-gray-100 text-gray-700',
      'assigned': 'bg-blue-100 text-blue-700',
      'picked-up': 'bg-purple-100 text-purple-700',
      'in-verification': 'bg-yellow-100 text-yellow-700',
      'awaiting-customer-approval': 'bg-orange-100 text-orange-700',
      'awaiting-final-approval': 'bg-indigo-100 text-indigo-700',
      'completed': 'bg-green-100 text-green-700',
      'delivered': 'bg-green-100 text-green-700',
      'cancelled': 'bg-red-100 text-red-700',
      'cancelled-by-customer': 'bg-red-100 text-red-700',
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
  const groupedOrders = groupExecutiveOrdersByStatus(orders);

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
              <p className="text-sm text-gray-600 mt-1">Task completion is tracked separately from trade-in order status.</p>
            </div>
          </div>
          {(taskError || (worklistQuery.isError && worklistError)) && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{taskError || worklistError}</div>}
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
                const taskStatus = getExecutiveTaskDisplayStatus(task, order);
                const closed = ['completed', 'cancelled'].includes(taskStatus);
                return (
                  <article key={task._id} className="rounded-xl border border-gray-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {order && <PhoneCatalogImage model={device} coverImage={tradeIn ? order.tradeInDetails?.deviceId?.coverImage : order.phoneId?.images?.[0]} label={device || 'Device'} width={240} className="h-16 w-16 shrink-0 rounded-lg bg-gray-50 object-contain p-1" />}
                        <div>
                          <p className="font-semibold text-gray-900">{task.taskType === 'pickup' ? 'Pickup' : 'Delivery'} · {device || 'Device'}</p>
                          <p className="mt-1 text-sm text-gray-600">Order #{order?._id?.slice(-8).toUpperCase() || 'Unavailable'}</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold capitalize text-gray-700">Task · {taskStatus.replaceAll('-', ' ')}</span>
                        {order?.status && <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${getStatusBadge(order.status)}`}>Order · {order.status.replaceAll('-', ' ')}</span>}
                      </div>
                    </div>
                    {order && <p className="mt-3 text-sm text-gray-700">Customer: {order.customerId?.name || order.tradeInDetails?.customerName || 'Customer'}{order.customerId?.phoneNumber ? ` · ${order.customerId.phoneNumber}` : ''}</p>}
                    {address && <p className="mt-2 text-sm text-gray-700">Address: {address}</p>}
                    {order?.tradeInDetails?.pickupSlot?.date && <p className="mt-2 text-sm text-gray-600">Pickup day: {new Date(order.tradeInDetails.pickupSlot.date).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}</p>}
                    {!order && <p className="mt-3 text-sm text-red-700">The linked order is unavailable. Contact an admin before proceeding.</p>}
                    {order && !closed && (
                      <div className="mt-4 flex gap-2">
                        {task.status === 'pending' && <button onClick={() => handleTaskStatus(task, 'in-progress')} disabled={updatingTaskId === task._id} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Start task</button>}
                        {tradeIn && task.status === 'pending' && task.reservationState === 'held' && <button onClick={() => handleUnavailableToday(task)} disabled={updatingTaskId === task._id} className="rounded-lg border border-amber-500 px-3 py-2 text-sm font-semibold text-amber-800 disabled:opacity-50">Unavailable on this day</button>}
                        <button onClick={() => handleTaskStatus(task, 'completed')} disabled={updatingTaskId === task._id} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{updatingTaskId === task._id ? 'Saving…' : 'Mark complete'}</button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {(error || (worklistQuery.isError && worklistError)) && (
          <div className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 text-red-700">
            {error || worklistError}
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
                    {selectedOrder.status.replaceAll('-', ' ').toUpperCase()}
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
                  <PhoneCatalogImage
                    model={selectedOrder.tradeInDetails?.deviceId?.model || selectedOrder.tradeInDetails?.model}
                    coverImage={selectedOrder.tradeInDetails?.deviceId?.coverImage}
                    label={selectedOrder.tradeInDetails?.deviceId?.displayName || selectedOrder.tradeInDetails?.model || 'Trade-in phone'}
                    width={240}
                    className="h-16 w-16 shrink-0 rounded-lg bg-white object-contain text-gray-300"
                  />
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
              <section className="rounded-2xl border border-blue-200 bg-blue-50 p-6">
                <h3 className="font-bold text-gray-900">Member submission</h3>
                <p className="mt-1 text-sm text-gray-600">Compare the member’s information with the device at pickup.</p>
                <p className="mt-4 text-sm"><span className="font-semibold">Declared IMEI:</span> <span className="font-mono">{selectedOrder.tradeInDetails?.declaredImeiNumber || 'Not provided on this legacy order'}</span></p>
                <ExecutiveDeclaredAnswers questions={inspectionQuestions} answers={declaredAnswers} />
              </section>

              <div>
                <label htmlFor="verified-imei" className="mb-2 block text-sm font-semibold text-gray-900">Inspected device IMEI *</label>
                <input
                  id="verified-imei"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={15}
                  pattern="[0-9]{15}"
                  required
                  value={verificationForm.imeiNumber}
                  onChange={(event) => setVerificationForm((prev) => ({ ...prev, imeiNumber: event.target.value.replace(/[^0-9]/g, '').slice(0, 15) }))}
                  className="w-full rounded-xl border border-gray-300 px-4 py-3 font-mono text-gray-900"
                  placeholder="Enter the 15-digit IMEI shown on the device"
                />
                {selectedOrder.tradeInDetails?.declaredImeiNumber && verificationForm.imeiNumber.length === 15 && verificationForm.imeiNumber !== selectedOrder.tradeInDetails.declaredImeiNumber && (
                  <p className="mt-2 text-sm font-medium text-amber-700">This IMEI differs from the member’s declaration. Admin review will be required.</p>
                )}
              </div>

              <section className="space-y-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Record actual condition</h3>
                  <p className="text-sm text-gray-600">Use the saved admin questionnaire. The server calculates any price change from these answers.</p>
                </div>
                {inspectionQuestions.map((question) => (
                  <fieldset key={question.key} className="rounded-2xl border border-gray-200 p-5">
                    <legend className="px-1 font-semibold text-gray-900">{question.title}</legend>
                    {question.description && <p className="mb-3 text-sm text-gray-600">{question.description}</p>}
                    <div className="space-y-2">
                      {question.options.map((option) => {
                        const current = verificationForm.actualAnswers[question.key];
                        const checked = question.multiSelect ? Array.isArray(current) && current.includes(option.key) : current === option.key;
                        return (
                          <label key={option.key} className="flex cursor-pointer items-start gap-3 rounded-xl bg-gray-50 p-3">
                            <input
                              type={question.multiSelect ? 'checkbox' : 'radio'}
                              name={'actual-' + question.key}
                              checked={checked}
                              onChange={(event) => setVerificationForm((prev) => {
                                const nextValue = toggleSellAnswer(question, prev.actualAnswers[question.key], option.key);
                                return { ...prev, actualAnswers: { ...prev.actualAnswers, [question.key]: nextValue } };
                              })}
                              className="mt-1 accent-emerald-600"
                            />
                            <span>
                              <span className="block font-medium text-gray-900">{option.label}</span>
                              {option.description && <span className="mt-1 block text-xs text-gray-600">{option.description}</span>}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </section>

              <div>
                <label htmlFor="inspection-notes" className="mb-2 block text-sm font-semibold text-gray-900">Inspection notes {inspectionNeedsNotes ? '(required: explain differences)' : '(optional)'}</label>
                <textarea
                  id="inspection-notes"
                  required={inspectionNeedsNotes}
                  rows={3}
                  maxLength={2000}
                  value={verificationForm.additionalNotes}
                  onChange={(event) => setVerificationForm((prev) => ({ ...prev, additionalNotes: event.target.value }))}
                  className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900"
                  placeholder="Add observations for admin review"
                />
              </div>

              {inspectionQuote && (
                <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-6">
                  <p className="text-sm font-semibold text-gray-700">Calculated inspection value</p>
                  <p className="text-3xl font-bold text-emerald-700">₹{inspectionQuote.finalPrice.toLocaleString('en-IN')}</p>
                  <p className="mt-1 text-sm text-gray-600">Estimated offer: ₹{Number(selectedOrder.tradeInDetails?.calculatedPrice || 0).toLocaleString('en-IN')}</p>
                  <p className="text-sm text-gray-600">Condition adjustment: {inspectionQuote.adjustment > 0 ? '+' : ''}₹{inspectionQuote.adjustment.toLocaleString('en-IN')}</p>
                  <p className="mt-2 text-xs text-gray-600">This is submitted to admin for review. Executives cannot set the offer amount.</p>
                </div>
              )}
              <p className="text-sm text-gray-600">Submit findings to admin. The customer accepts or counters the admin offer in their account; final admin approval completes the deal.</p>
              {inspectionIssues.length > 0 && <p role="alert" className="text-sm text-amber-800">{inspectionIssues[0].message}</p>}
              {/* Submit Buttons */}
              <div className="flex gap-4">
                <Button
                  type="submit"
                  disabled={submitting || !verificationForm.imeiNumber || !hasCompleteInspectionAnswers}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600"
                >
                  {submitting ? 'Submitting...' : 'Submit inspection for admin review'}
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
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 p-6">
            <div>
              <h2 className="text-xl font-bold text-gray-900">My Trade-in Orders</h2>
              <p className="text-sm text-gray-600 mt-1">{orders.length} order(s) · progress follows the order status</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={refreshWorklist} disabled={worklistQuery.isFetching} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60">
                {worklistQuery.isFetching ? 'Refreshing…' : 'Refresh'}
              </button>
              <div role="group" aria-label="Trade-in order view" className="flex rounded-xl border border-gray-200 bg-gray-50 p-1">
                <button type="button" aria-pressed={orderView === 'list'} onClick={() => setOrderView('list')} className={`rounded-lg px-4 py-2 text-sm font-semibold ${orderView === 'list' ? 'bg-white text-emerald-800 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>List</button>
                <button type="button" aria-pressed={orderView === 'kanban'} onClick={() => setOrderView('kanban')} className={`rounded-lg px-4 py-2 text-sm font-semibold ${orderView === 'kanban' ? 'bg-white text-emerald-800 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>Kanban board</button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-12 text-center">
              <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-emerald-500 border-r-transparent"></div>
              <p className="mt-4 text-gray-600">Loading orders...</p>
            </div>
          ) : orders.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-gray-500">No trade-in orders are assigned to your account.</p>
            </div>
          ) : orderView === 'kanban' ? (
            <div className="overflow-x-auto p-5">
              <div className="grid min-w-[1840px] grid-cols-8 gap-3">
                {groupedOrders.map((column) => (
                  <section key={column.key} aria-label={`${column.title} orders`} className="min-h-72 rounded-xl bg-gray-50 p-3">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-gray-800">{column.title}</h3>
                      <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-gray-600">{column.orders.length}</span>
                    </div>
                    <div className="space-y-3">
                      {column.orders.map((order) => {
                        const tradeIn = order.tradeInDetails || {};
                        const catalogDevice = tradeIn.deviceId || {};
                        const model = tradeIn.model || catalogDevice.displayName || catalogDevice.model || 'Trade-in device';
                        const pickupSlot = tradeIn.pickupSlot;
                        const pickupDate = pickupSlot?.date
                          ? new Date(pickupSlot.date).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })
                          : tradeIn.preferredSlot || 'Pickup time not recorded';
                        const isClosed = ['completed', 'delivered', 'cancelled', 'cancelled-by-customer'].includes(order.status);
                        return (
                          <article key={order._id} aria-label={`${model}, ${order.status.replaceAll('-', ' ')}${isClosed ? ', read-only' : ''}`} className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
                            <div className="flex items-start gap-3">
                              <PhoneCatalogImage
                                model={catalogDevice.model || model}
                                coverImage={catalogDevice.coverImage}
                                label={model}
                                className="h-16 w-14 shrink-0 rounded-lg bg-gray-50 object-contain p-1"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-gray-900">{model}</p>
                                <p className="mt-1 text-xs text-gray-600">#{order._id.toString().slice(-8).toUpperCase()} · {tradeIn.storage || 'Storage not recorded'}</p>
                                <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-[10px] font-bold capitalize ${getStatusBadge(order.status)}`}>{order.status.replaceAll('-', ' ')}</span>
                              </div>
                            </div>
                            <p className="mt-3 text-xs font-medium text-gray-800">{tradeIn.customerName || order.customerId?.name || 'Customer'}{order.customerId?.phoneNumber ? ` · ${order.customerId.phoneNumber}` : ''}</p>
                            <p className="mt-2 text-xs text-gray-600"><span className="font-semibold text-gray-700">Pickup:</span> {pickupDate}</p>
                            {tradeIn.pickupAddress && <p className="mt-1 break-words text-xs text-gray-600"><span className="font-semibold text-gray-700">Address:</span> {tradeIn.pickupAddress}</p>}
                            <div className="mt-3"><TradeInPriceSummary order={order} compact /></div>
                            {['assigned', 'picked-up', 'in-verification'].includes(order.status) && <button type="button" onClick={() => handleVerify(order)} disabled={selectedOrder?._id === order._id} className="mt-3 w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">Open inspection</button>}
                            {isClosed && <p className="mt-3 text-center text-xs font-medium text-gray-500">Read-only · order is closed</p>}
                          </article>
                        );
                      })}
                      {column.orders.length === 0 && <p className="rounded-lg border border-dashed border-gray-300 bg-white p-3 text-center text-xs text-gray-500">No orders</p>}
                    </div>
                  </section>
                ))}
              </div>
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
                          {order.status.replaceAll('-', ' ').toUpperCase()}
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

                  <div className="mb-4"><TradeInPriceSummary order={order} compact /></div>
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
                        <span>✓</span> Inspection submitted
                      </h4>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                        <div>
                          <span className="text-blue-600 text-xs">IMEI Number</span>
                          <p className="font-mono font-medium text-blue-900">{order.tradeInDetails.verification.imeiNumber}</p>
                        </div>
                        <div>
                          <span className="text-blue-600 text-xs">Inspection value</span>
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
                                <span className="text-xs text-orange-600 font-semibold uppercase tracking-wide">Calculated inspection value</span>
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
                    {['cancelled', 'cancelled-by-customer'].includes(order.status) ? (
                      <div className="flex-1 rounded-xl bg-red-50 py-2 text-center font-semibold text-red-700">
                        Order cancelled
                      </div>
                    ) : ['completed', 'delivered'].includes(order.status) ? (
                      <div className="flex-1 text-center py-2 bg-green-100 text-green-700 rounded-xl font-semibold">
                        ✓ Order completed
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
                        Customer is reviewing or negotiating the admin offer
                      </div>
                    ) : order.status === 'awaiting-final-approval' ? (
                      <div className="flex-1 text-center py-2 bg-indigo-50 text-indigo-700 rounded-xl font-semibold">
                        Both sides agreed · Awaiting final admin approval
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
