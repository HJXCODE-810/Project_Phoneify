import { notify, promptDialog } from '../utils/dialogs';
import { useState } from 'react';
import { pollingInterval } from '../utils/apiRateLimit';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Button from '../components/Button';
import DelayedLoadingSpinner from '../components/DelayedLoadingSpinner';
import NotesCard from '../components/NotesCard';
import { getExecutiveTasks, updateTaskStatus, reportUnavailableToday, schedulePurchaseDelivery, submitVerification } from '../api/executive';
import { getUser } from '../api/client';
import PhoneCatalogImage from '../components/PhoneCatalogImage';
import ExecutiveDeclaredAnswers from '../components/ExecutiveDeclaredAnswers';
import ExecutiveWorklistCard from '../components/ExecutiveWorklistCard';
import { buildExecutiveWorklist } from '../utils/executiveOrderBoard';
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
  const executiveId = getQueryUserId(getUser());
  const worklistQueryKey = queryKeys.executiveWorklist(executiveId);
  const worklistQuery = useQuery({
    queryKey: worklistQueryKey,
    queryFn: async () => {
      const taskData = await getExecutiveTasks();
      return { tasks: taskData.tasks || [] };
    },
    staleTime: 60_000,
    refetchInterval: query => pollingInterval(60_000, query),
    refetchIntervalInBackground: false,
  });
  const tasks = worklistQuery.data?.tasks || [];
  const loading = worklistQuery.isLoading;
  const worklistError = worklistQuery.error?.response?.data?.message || 'Failed to refresh the executive worklist';
  const refreshWorklist = () => worklistQuery.refetch();
  const [updatingTaskId, setUpdatingTaskId] = useState(null);
  const [taskError, setTaskError] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderView, setOrderView] = useState('active');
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

  const handleDeliverySchedule = async (task, dateKey, tentativeTime) => {
    setUpdatingTaskId(task._id);
    setTaskError('');
    try {
      const result = await schedulePurchaseDelivery(task._id, dateKey, tentativeTime);
      await queryClient.invalidateQueries({ queryKey: worklistQueryKey });
      if (result.notified === false) notify('Delivery schedule saved. Email could not be sent; coordinate with the customer.');
      return true;
    } catch (err) {
      setTaskError(err.response?.data?.message || 'Could not schedule delivery.');
      return false;
    } finally { setUpdatingTaskId(null); }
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
      imeiNumber: '', // Independently read the physical IMEI, never copy the member declaration.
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
  const workItems = buildExecutiveWorklist(tasks, executiveId);
  const activeItems = workItems.filter(item => !item.history);
  const historyItems = workItems.filter(item => item.history);
  const visibleItems = orderView === 'history' ? historyItems : activeItems;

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
      <div className="max-w-5xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">Executive Worklist</h1>
          <p className="text-gray-600 mt-2">Manage pickups, deliveries and device inspections.</p>
        </div>

        {(taskError || error || (worklistQuery.isError && worklistError)) && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {taskError || error || worklistError}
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
                <p className="mt-4 text-sm"><span className="font-semibold">Declared IMEI:</span> <span className="font-mono">{selectedOrder.tradeInDetails?.declaredImeiNumber || 'Not provided — executive verification required'}</span></p>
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

        <section aria-label="Assigned orders" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="Order view" className="flex rounded-xl border border-gray-200 bg-white p-1">
              {[['active', `Active (${activeItems.length})`], ['history', `History (${historyItems.length})`]].map(([key, label]) => (
                <button type="button" key={key} aria-pressed={orderView === key} onClick={() => setOrderView(key)}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold ${orderView === key ? 'bg-emerald-700 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>{label}</button>
              ))}
            </div>
            <button type="button" onClick={refreshWorklist} disabled={worklistQuery.isFetching} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">{worklistQuery.isFetching ? 'Refreshing...' : 'Refresh'}</button>
          </div>
          {visibleItems.length === 0 ? <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-600">{orderView === 'history' ? 'No past orders.' : 'No active orders assigned to you.'}</p> : (
            <div className="grid items-start gap-3 md:grid-cols-2">
              {visibleItems.map(item => <ExecutiveWorklistCard key={item.key} item={item}
                busy={updatingTaskId === item.task?._id} selected={selectedOrder?._id === item.order?._id}
                onTaskStatus={handleTaskStatus} onUnavailable={handleUnavailableToday} onSchedule={handleDeliverySchedule} onInspect={handleVerify} />)}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default ExecutiveVerificationPage;
