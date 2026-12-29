import { confirmDialog, notify, promptDialog } from '../utils/dialogs';
import React, { useState, useEffect } from 'react';
import { isRateLimitError, pollingInterval } from '../utils/apiRateLimit';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api, { getUser } from '../api/client';
import { 
  getAllOrders, 
  getAllExecutives, 
  updateOrderStatus, 
  addExecutive, 
  updateExecutive, 
  deleteExecutive, 
  assignTask,
  getAssignmentDates,
  getAdminSettings,
  toggleDailySummary,
  sendTestSummary,
  approveFinalPrice,
  respondToNegotiation,
  finalizeTradeInDeal,
  approveCancellationRequest,
  rejectCancellationRequest,
  getIdDocumentDownloadUrl,
  getIdDocumentByUserId,
  markIdDocumentVerified,
} from '../api/admin';
import { 
  getAllSellDevices,
  addSellDevice,
  updateSellDevice,
  deleteSellDevice,
  addSellVariant,
  updateSellVariant,
  deleteSellVariant,
  uploadDeviceImage,
} from '../api/sellAdmin';
import OrderStatusAction, { ADMIN_ORDER_STATUS_OPTIONS, getOrderStatusLockReason } from '../components/OrderStatusAction';
import TradeInPriceSummary from '../components/TradeInPriceSummary';
import { expectedTradeInOffer, formatTradeInMoney, getTradeInPrices } from '../utils/tradeInPresentation';
import { getQueryUserId, queryKeys } from '../utils/queryKeys';
import TradeInManagement from '../components/TradeInManagement';
import Button from '../components/Button';
import DelayedLoadingSpinner from '../components/DelayedLoadingSpinner';
import NotesCard from '../components/NotesCard';
import AdminPhoneInventory from '../components/AdminPhoneInventory';
import AdminPhoneLifecycle from '../components/AdminPhoneLifecycle';
import AdminSupportInbox from '../components/AdminSupportInbox';
import AdminPickupSchedule from '../components/AdminPickupSchedule';
import ExecutiveOrdersDialog from '../components/ExecutiveOrdersDialog';
import { getExecutiveActiveOrders } from '../utils/executiveOrders';
import AdminAriaEvaluation from '../components/AdminAriaEvaluation';
import AdminActionQueue from '../components/AdminActionQueue';
import { buildAdminActionQueue } from '../utils/adminActionQueue';
import PhoneCatalogImage from '../components/PhoneCatalogImage';

function isOrderTerminal(order) {
  return ['completed', 'delivered', 'cancelled', 'cancelled-by-customer'].includes(order?.status);
}

function hasReviewableCancellationRequest(order) {
  return order?.tradeInDetails?.cancellationRequest?.status === 'requested' && !isOrderTerminal(order);
}

function slugifySellModel(model) {
  return String(model || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildSellDisplayName(brand, model) {
  const cleanModel = String(model || '').trim().replace(/\s+/g, ' ');
  if (!cleanModel || brand === 'Android') return cleanModel;

  const withoutApplePrefix = cleanModel.replace(/^apple\s+/i, '');
  const formattedModel = withoutApplePrefix.replace(/^iphone\b/i, 'iPhone');
  return `Apple ${formattedModel}`;
}

function createSellDeviceForm(device = {}) {
  const brand = device.brand === 'Android' ? 'Android' : 'Apple';
  const model = typeof device.model === 'string' ? device.model : '';
  return {
    brand,
    model,
    displayName: buildSellDisplayName(brand, model),
    slug: slugifySellModel(model),
    tagline: device.tagline || '',
    sortOrder: device.sortOrder ?? 0,
    coverImage: device.coverImage || '',
  };
}

function SellDeviceIdentityFields({ form, setForm }) {
  const updateIdentity = (field, value) => {
    setForm((current) => createSellDeviceForm({ ...current, [field]: value }));
  };

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-2">Platform *</label>
          <select
            value={form.brand}
            onChange={(event) => updateIdentity('brand', event.target.value)}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
          >
            <option value="Apple">Apple (iOS)</option>
            <option value="Android">Android</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-2">Model name *</label>
          <input
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
            value={form.model}
            onChange={(event) => updateIdentity('model', event.target.value)}
            placeholder={form.brand === 'Apple' ? 'e.g., iPhone 15' : 'e.g., Samsung Galaxy S25'}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-2">Display name (automatic)</label>
          <input
            className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-700"
            value={form.displayName}
            readOnly
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-2">Slug (automatic)</label>
          <input
            className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-700"
            value={form.slug}
            readOnly
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-2">Sort Order</label>
          <input
            type="number"
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
            value={form.sortOrder}
            onChange={(event) => setForm((current) => ({ ...current, sortOrder: parseInt(event.target.value, 10) || 0 }))}
          />
        </div>
      </div>
    </>
  );
}

const AdminPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const adminOrdersQueryKey = queryKeys.adminOrders(getQueryUserId(user));
  const adminOrdersQuery = useQuery({
    queryKey: adminOrdersQueryKey,
    queryFn: async () => {
      const ordersData = await getAllOrders();
      return ordersData.orders || [];
    },
    enabled: user?.role === 'admin',
    staleTime: 30_000,
    refetchInterval: query => pollingInterval(30_000, query),
    refetchIntervalInBackground: false,
  });
  const adminOverviewQueryKey = queryKeys.adminOverview(getQueryUserId(user));
  const adminOverviewQuery = useQuery({
    queryKey: adminOverviewQueryKey,
    queryFn: async () => {
      const [executivesData, sellDevicesData, settingsData] = await Promise.all([
        getAllExecutives(),
        getAllSellDevices(),
        getAdminSettings(),
      ]);
      return {
        executives: executivesData.executives || [],
        sellDevices: sellDevicesData.devices || [],
        emailSettings: settingsData.settings?.emailNotifications || {
          dailySummary: false,
          lastSummaryDate: null,
        },
      };
    },
    enabled: user?.role === 'admin',
    staleTime: 120_000,
    refetchInterval: query => pollingInterval(false, query),
    refetchIntervalInBackground: false,
  });
  const orders = adminOrdersQuery.data || [];
  const executives = adminOverviewQuery.data?.executives || [];
  const sellDevices = adminOverviewQuery.data?.sellDevices || [];
  const emailSettings = adminOverviewQuery.data?.emailSettings || { dailySummary: false, lastSummaryDate: null };
  const loading = !user || adminOrdersQuery.isLoading || adminOverviewQuery.isLoading;
  const queryError = adminOrdersQuery.error?.response?.data?.message
    || adminOrdersQuery.error?.message
    || adminOverviewQuery.error?.response?.data?.message
    || adminOverviewQuery.error?.message;
  const [activeTab, setActiveTab] = useState('orders'); // 'orders', 'executives', or 'sell-devices'
  const [supportFocus, setSupportFocus] = useState(null);
  const [inventorySource, setInventorySource] = useState(null);
  const [error, setError] = useState('');
  const pageError = error || queryError;
  const throttled = isRateLimitError(adminOrdersQuery.error) || isRateLimitError(adminOverviewQuery.error);
  const [loadTimeout, setLoadTimeout] = useState(false);
  const [searchOrderId, setSearchOrderId] = useState('');
  const [ordersView, setOrdersView] = useState('all');
  const [orderType, setOrderType] = useState('purchase');
  
  // Email notification state
  const [sendingTest, setSendingTest] = useState(false);
  
  // Add Executive Modal State
  const [showAddExecutive, setShowAddExecutive] = useState(false);
  const [newExecName, setNewExecName] = useState('');
  const [newExecPhone, setNewExecPhone] = useState('');
  const [newExecEmail, setNewExecEmail] = useState('');
  
  const [ordersExecutive, setOrdersExecutive] = useState(null);

  // Edit Executive Modal State
  const [showEditExecutive, setShowEditExecutive] = useState(false);
  const [editExec, setEditExec] = useState(null);
  const [editExecName, setEditExecName] = useState('');
  const [editExecPhone, setEditExecPhone] = useState('');
  const [editExecEmail, setEditExecEmail] = useState('');
  
  // Assign Executive Modal State
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [selectedExecutive, setSelectedExecutive] = useState('');
  const [assignmentDate, setAssignmentDate] = useState('');
  const [assignmentReason, setAssignmentReason] = useState('');
  const [assigningExecutive, setAssigningExecutive] = useState(false);
  const assignmentDatesQuery = useQuery({
    queryKey: ['admin', 'assignment-dates', getQueryUserId(user)],
    queryFn: getAssignmentDates,
    enabled: user?.role === 'admin' && showAssignModal && Boolean(selectedOrder?.isTradeIn),
    staleTime: 0,
  });
  const assignmentDates = assignmentDatesQuery.data?.pickupDates || [];
  const assignmentDateValid = !selectedOrder?.isTradeIn || assignmentDates.some((option) => option.date === assignmentDate);
  const assignmentDatesBusy = Boolean(selectedOrder?.isTradeIn && (assignmentDatesQuery.isFetching || assignmentDatesQuery.isError));
  
  // Price Deduction Modal State
  const [showPriceModal, setShowPriceModal] = useState(false);
  const [priceModalOrder, setPriceModalOrder] = useState(null);
  
  // ID Preview Modal State
  const [showIdModal, setShowIdModal] = useState(false);
  const [idModalData, setIdModalData] = useState(null);
  const [idDownloadUrl, setIdDownloadUrl] = useState(null);
  const [loadingIdUrl, setLoadingIdUrl] = useState(false);

  // Price Approval Modal State (NEW: Admin-approved negotiation flow)
  const [showPriceApprovalModal, setShowPriceApprovalModal] = useState(false);
  const [priceApprovalOrder, setPriceApprovalOrder] = useState(null);
  const [finalApprovedPrice, setFinalApprovedPrice] = useState('');
  const [rejectionNotes, setRejectionNotes] = useState('');
  const [approvingPrice, setApprovingPrice] = useState(false);

  // Cancellation Request Modal State (NEW: Customer cancellation management)
  const [showCancellationModal, setShowCancellationModal] = useState(false);
  const [cancellationOrder, setCancellationOrder] = useState(null);
  const [cancellationRejectionNotes, setCancellationRejectionNotes] = useState('');
  const [processingCancellation, setProcessingCancellation] = useState(false);

  // Customer-cancel feedback modal (when status = cancelled-by-customer)
  const [showCustomerCancelFeedbackModal, setShowCustomerCancelFeedbackModal] = useState(false);
  const [customerCancelFeedbackOrder, setCustomerCancelFeedbackOrder] = useState(null);

  // Sell Device Management State
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [showEditDevice, setShowEditDevice] = useState(false);
  const [editDevice, setEditDevice] = useState(null);
  const [deviceForm, setDeviceForm] = useState(createSellDeviceForm);
  const [variants, setVariants] = useState([]);
  const [selectedStorage, setSelectedStorage] = useState('');
  const [variantPrice, setVariantPrice] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  
  // Storage options for variants
  const storageOptions = ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB'];

  // Mirror executive-side ₹1 fix so admin inputs never lose a rupee over parsing/rounding
  const normalizeRupeeInputValue = (value) => {
    if (value === '' || value === null || value === undefined) return '';
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) return '';
    return Math.round(numericValue);
  };

  useEffect(() => {
    const currentUser = getUser();
    if (!currentUser || currentUser.role !== 'admin') {
      navigate('/dashboard');
      return;
    }
    setUser(currentUser);
  }, [navigate]);

  useEffect(() => {
    if (!loading) {
      setLoadTimeout(false);
      return undefined;
    }
    const timeoutId = setTimeout(() => setLoadTimeout(true), 15000);
    return () => clearTimeout(timeoutId);
  }, [loading]);


  const loadData = async () => {
    setError('');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: adminOrdersQueryKey }),
      queryClient.invalidateQueries({ queryKey: adminOverviewQueryKey }),
      queryClient.invalidateQueries({ queryKey: queryKeys.sellCatalogFlow }),
    ]);
  };

  const handleRefresh = () => {
    return loadData();
  };

  const refreshSellDevices = () => queryClient.invalidateQueries({ queryKey: adminOverviewQueryKey });

  useEffect(() => {
    if (activeTab !== 'sell-devices') return undefined;
    void refreshSellDevices();
  }, [activeTab]);

  // Calculate statistics
  const stats = {
    total: orders.length,
    pending: orders.filter(o => o.status === 'pending').length,
    assigned: orders.filter(o => o.status === 'assigned').length,
    pickedUp: orders.filter(o => o.status === 'picked-up').length,
    inVerification: orders.filter(o => o.status === 'in-verification').length,
    awaitingApproval: orders.filter(o => o.status === 'awaiting-customer-approval').length,
    awaitingFinalApproval: orders.filter(o => o.status === 'awaiting-final-approval').length,
    completed: orders.filter(o => o.status === 'completed').length,
    delivered: orders.filter(o => o.status === 'delivered').length,
    cancelled: orders.filter(o => ['cancelled', 'cancelled-by-customer'].includes(o.status)).length,
    sell: orders.filter(o => o.isTradeIn).length,
    purchase: orders.filter(o => !o.isTradeIn).length,
    unassigned: orders.filter(o => !o.executiveId).length
  };

  const purchaseOrders = orders.filter(order => !order.isTradeIn);
  const tradeInOrders = orders.filter(order => order.isTradeIn);
  const isTradeInView = orderType === 'trade-in';
  const scopedOrders = isTradeInView ? tradeInOrders : purchaseOrders;
  const search = searchOrderId.trim().toLowerCase();
  const filteredOrders = scopedOrders.filter(order => !search || order._id.toLowerCase().includes(search));
  const purchaseActions = buildAdminActionQueue(purchaseOrders).queue.length;
  const tradeInActions = buildAdminActionQueue(tradeInOrders).queue.length;
  const actionCount = isTradeInView ? tradeInActions : purchaseActions;
  const showFullOrder = (order) => {
    setOrderType(order.isTradeIn ? 'trade-in' : 'purchase');
    setSearchOrderId(order._id.slice(-8));
    setOrdersView('all');
  };
  const openAssignOrder = (order) => {
    setSelectedOrder(order);
    setAssignmentDate(order.tradeInDetails?.schedule?.dateKey || (order.tradeInDetails?.pickupSlot?.date ? new Date(order.tradeInDetails.pickupSlot.date).toISOString().slice(0, 10) : ''));
    setAssignmentReason('');
    setShowAssignModal(true);
  };
  const openInspectionReview = (order) => {
    setPriceApprovalOrder(order);
    setFinalApprovedPrice(normalizeRupeeInputValue(order.valuation?.inspected ?? ''));
    setShowPriceApprovalModal(true);
  };
  const openCancellationReview = (order) => {
    setCancellationOrder(order);
    setShowCancellationModal(true);
  };

  const handleStatusChange = async (orderId, newStatus) => {
    try {
      await updateOrderStatus(orderId, newStatus);
      await loadData();
      notify('✅ Order status updated successfully');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to update status');
    }
  };

  const handleAddExecutive = async (e) => {
    e.preventDefault();
    try {
      await addExecutive({ 
        name: newExecName,
        phoneNumber: newExecPhone, 
        email: newExecEmail 
      });
      setShowAddExecutive(false);
      setNewExecName('');
      setNewExecPhone('');
      setNewExecEmail('');
      await loadData();
      notify('✅ Executive added successfully');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to add executive');
    }
  };

  const handleAssignExecutive = async (e) => {
    e.preventDefault();
    if (assigningExecutive || assignmentDatesBusy) return;
    if (!assignmentDateValid || !selectedExecutive) {
      notify(selectedOrder?.isTradeIn ? 'Choose a currently available pickup day and an executive.' : 'Choose an executive.');
      return;
    }
    setAssigningExecutive(true);
    try {
      await assignTask({
        orderId: selectedOrder._id,
        executiveId: selectedExecutive,
        taskType: selectedOrder.isTradeIn ? 'pickup' : 'delivery',
        ...(selectedOrder.isTradeIn ? { serviceDate: assignmentDate } : {}),
        reason: assignmentReason,
      });
      setShowAssignModal(false);
      setSelectedOrder(null);
      setSelectedExecutive('');
      setAssignmentReason('');
      await loadData();
      notify('✅ Executive assigned successfully');
    } catch (err) {
      if (err.response?.status === 409 && selectedOrder?.isTradeIn) void assignmentDatesQuery.refetch();
      notify(err.response?.data?.message || 'Failed to assign executive');
    } finally {
      setAssigningExecutive(false);
    }
  };

  const handleEditExecutive = async (e) => {
    e.preventDefault();
    try {
      await updateExecutive({
        executiveId: editExec._id,
        name: editExecName,
        phoneNumber: editExecPhone,
        email: editExecEmail
      });
      setShowEditExecutive(false);
      setEditExec(null);
      setEditExecName('');
      setEditExecPhone('');
      setEditExecEmail('');
      await loadData();
      notify('✅ Executive updated successfully');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to update executive');
    }
  };

  const handleDeleteExecutive = async (executive) => {
    const confirmed = await confirmDialog(
      `Are you sure you want to delete ${executive.name || executive.phoneNumber}? This action cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await deleteExecutive(executive._id);
      await loadData();
      notify('✅ Executive deleted successfully');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to delete executive');
    }
  };

  const handleToggleDailySummary = async () => {
    try {
      const newValue = !emailSettings.dailySummary;
      const response = await toggleDailySummary(newValue);
      await loadData();
      notify(response.message);
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to update email settings');
    }
  };

  const handleSendTestSummary = async () => {
    setSendingTest(true);
    try {
      await sendTestSummary();
      notify('✅ Test email sent successfully! Check your inbox.');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to send test email');
    } finally {
      setSendingTest(false);
    }
  };

  // NEW: Handle price approval (admin approves/rejects final negotiated price)
  const handleApproveFinalPrice = async (approved) => {
    if (!priceApprovalOrder) return;

    const normalizedFinalPrice = approved ? normalizeRupeeInputValue(finalApprovedPrice) : '';

    if (approved && normalizedFinalPrice === '') {
      notify('Please enter the final approved price');
      return;
    }

    if (approved && normalizedFinalPrice < 500) {
      notify('Final price must be at least ₹500');
      return;
    }

    const confirmMessage = approved
      ? `Send Phoneify's ₹${normalizedFinalPrice.toLocaleString()} offer to the member? This does not complete the deal.`
      : 'Decline this proposed offer and keep the order in verification?';

    if (!await confirmDialog(confirmMessage)) return;
    const memberImei = priceApprovalOrder.tradeInDetails?.declaredImeiNumber;
    const inspectedImei = priceApprovalOrder.tradeInDetails?.verification?.imeiNumber;
    const hasImeiMismatch = priceApprovalOrder.tradeInDetails?.verification?.imeiMatchesDeclared === false || Boolean(memberImei && inspectedImei && memberImei !== inspectedImei);
    const needsImeiSkip = !priceApprovalOrder.tradeInDetails?.declaredImeiNumber || priceApprovalOrder.tradeInDetails?.declaredImeiSkipped;
    if (approved && needsImeiSkip && !await confirmDialog('The member did not declare an IMEI. Confirm you reviewed the physical IMEI recorded by the executive?')) return;
    if (approved && hasImeiMismatch && !await confirmDialog('The inspected IMEI differs from the member declaration. Confirm that you reviewed this mismatch and want to continue?')) return;

    try {
      setApprovingPrice(true);
      await approveFinalPrice({
        orderId: priceApprovalOrder._id,
        approved,
        finalApprovedPrice: approved ? normalizedFinalPrice : undefined,
        rejectionNotes: !approved ? rejectionNotes : undefined,
        confirmImeiMismatch: approved && hasImeiMismatch,
        confirmImeiSkip: Boolean(approved && needsImeiSkip),
      });

      notify(approved ? '✅ Offer sent. The member can accept or counter; final admin approval will still be required.' : '⚠️ Offer declined. Order remains under verification.');
      setShowPriceApprovalModal(false);
      setPriceApprovalOrder(null);
      setFinalApprovedPrice('');
      setRejectionNotes('');
      await loadData();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to process price approval');
    } finally {
      setApprovingPrice(false);
    }
  };

  const handleNegotiationResponse = async (order, action) => {
    const latestOffer = order.tradeInDetails?.negotiation?.history?.slice(-1)[0];
    if (!latestOffer || latestOffer.offeredBy !== 'customer') return;
    let counterAmount;
    let notes = '';
    if (action === 'counter') {
      const input = await promptDialog('Enter Phoneify counter offer in rupees (minimum ₹500):', String(order.valuation?.currentOffer ?? order.valuation?.inspected ?? ''));
      if (input === null) return;
      counterAmount = Number(input);
      if (!Number.isFinite(counterAmount) || counterAmount < 500) {
        notify('Enter a valid counter offer of at least ₹500.');
        return;
      }
      notes = await promptDialog('Optional note for the member:', '') || '';
    }
    const actionLabel = action === 'accept' ? 'accept the member’s amount' : action === 'counter' ? 'send this counter offer' : 'decline and close this trade-in request';
    if (!await confirmDialog(`Are you sure you want to ${actionLabel}?`)) return;
    try {
      await respondToNegotiation({ orderId: order._id, action, counterAmount, notes, expectedOffer: expectedTradeInOffer(order) });
      await loadData();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to respond to negotiation');
    }
  };

  const handleFinalizeTradeIn = async (order) => {
    const amount = Number(order.tradeInDetails?.negotiation?.finalAgreedAmount || 0);
    if (!await confirmDialog(`Give final admin approval for ₹${amount.toLocaleString('en-IN')} and complete this trade-in?`)) return;
    try {
      const needsImeiSkip = (order.tradeInDetails?.declaredImeiSkipped || !order.tradeInDetails?.declaredImeiNumber) && !order.tradeInDetails?.verification?.imeiSkipReviewedBy;
      if (needsImeiSkip && !await confirmDialog('Confirm that you reviewed the executive-only IMEI verification before final approval.')) return;
      await finalizeTradeInDeal(order._id, Boolean(needsImeiSkip));
      await loadData();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to complete the trade-in');
    }
  };

  // NEW: Handle cancellation request approval
  const handleApproveCancellation = async () => {
    if (!cancellationOrder) return;

    if (!hasReviewableCancellationRequest(cancellationOrder)) {
      notify('This order is already closed or the request is no longer pending. Refresh the order list.');
      await loadData();
      return;
    }

    if (!await confirmDialog('Approve this cancellation request? Order will be marked as cancelled.')) return;

    try {
      setProcessingCancellation(true);
      await approveCancellationRequest(cancellationOrder._id);
      notify('✅ Cancellation approved. Customer has been notified.');
      setShowCancellationModal(false);
      setCancellationOrder(null);
      setCancellationRejectionNotes('');
      await loadData();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to approve cancellation');
      if (err.response?.status === 409) {
        setShowCancellationModal(false);
        setCancellationOrder(null);
        await loadData();
      }
    } finally {
      setProcessingCancellation(false);
    }
  };

  // NEW: Handle cancellation request rejection
  const handleRejectCancellation = async () => {
    if (!cancellationOrder) return;

    if (!hasReviewableCancellationRequest(cancellationOrder)) {
      notify('This order is already closed or the request is no longer pending. Refresh the order list.');
      await loadData();
      return;
    }

    if (!cancellationRejectionNotes.trim()) {
      notify('Please provide a reason for rejection');
      return;
    }

    if (!await confirmDialog('Reject this cancellation request? Order will remain active.')) return;

    try {
      setProcessingCancellation(true);
      await rejectCancellationRequest(cancellationOrder._id, cancellationRejectionNotes);
      notify('✅ Cancellation rejected. Customer has been notified.');
      setShowCancellationModal(false);
      setCancellationOrder(null);
      setCancellationRejectionNotes('');
      await loadData();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to reject cancellation');
      if (err.response?.status === 409) {
        setShowCancellationModal(false);
        setCancellationOrder(null);
        await loadData();
      }
    } finally {
      setProcessingCancellation(false);
    }
  };

  const getStatusBadge = (status) => {
    const styles = {
      pending: 'bg-yellow-100 text-yellow-800',
      assigned: 'bg-blue-100 text-blue-800',
      'picked-up': 'bg-purple-100 text-purple-800',
      'in-verification': 'bg-indigo-100 text-indigo-800',
      'awaiting-customer-approval': 'bg-orange-100 text-orange-800',
      'awaiting-final-approval': 'bg-violet-100 text-violet-800',
      completed: 'bg-green-100 text-green-800',
      delivered: 'bg-green-100 text-green-800',
      cancelled: 'bg-red-100 text-red-800',
      'cancelled-by-customer': 'bg-red-100 text-red-800'
    };
    return (
      <span className={`inline-flex whitespace-nowrap items-center rounded-full px-3 py-1.5 text-xs font-semibold leading-4 ${styles[status] || 'bg-gray-100 text-gray-800'}`}>
        {ADMIN_ORDER_STATUS_OPTIONS.find(([value]) => value === status)?.[1] || status.replaceAll('-', ' ')}
      </span>
    );
  };

  const getAssignmentStatus = (order) => {
    if (order.executiveId) {
      return <span className="text-green-600 font-semibold">Assigned</span>;
    }
    return <span className="text-yellow-600 font-semibold">Unassigned</span>;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <DelayedLoadingSpinner />
        <p className="mt-4 text-gray-600">Loading admin dashboard...</p>
        {loadTimeout && (
          <div className="mt-6 max-w-md p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
            <p className="text-yellow-800 text-sm mb-2">⚠️ This is taking longer than expected.</p>
            <button
              onClick={() => Promise.all([adminOrdersQuery.refetch(), adminOverviewQuery.refetch()])}
              className="text-sm text-yellow-700 hover:text-yellow-900 font-semibold underline"
            >
              Retry loading dashboard
            </button>
          </div>
        )}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-gray-600">Verifying access...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen min-w-0 bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="container mx-auto px-6 py-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Admin Dashboard</h1>
              <p className="text-gray-600 mt-1">Manage orders, executives, and inventory</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-sm text-gray-500">Logged in as</p>
                <p className="font-semibold text-gray-900">{user?.name || user?.email}</p>
              </div>
              <div className="w-10 h-10 bg-emerald-500 rounded-full flex items-center justify-center text-white font-bold">
                {user?.name?.[0] || 'A'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {pageError && (
        <div className="container mx-auto px-6 mt-4">
          <div role="alert" className={`rounded-lg border p-4 ${throttled ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-red-50 border-red-200 text-red-700'}`}>
            {throttled ? 'Request limit reached. Previously loaded data is retained. Dashboard refresh will resume after the cooldown.' : pageError}
          </div>
        </div>
      )}

      {/* Email Notification Settings */}
      <div className="container mx-auto px-6 pt-8">
        <div className="bg-gradient-to-r from-purple-500 to-indigo-600 rounded-xl shadow-lg p-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <h3 className="text-xl font-bold">Daily Sales Summary</h3>
              </div>
              <p className="text-purple-100 text-sm mb-1">
                Receive a comprehensive daily email with order statistics, recent activity, and business insights.
              </p>
              {emailSettings.lastSummaryDate && (
                <p className="text-purple-200 text-xs">
                  Last sent: {new Date(emailSettings.lastSummaryDate).toLocaleDateString('en-US', { 
                    month: 'short', 
                    day: 'numeric', 
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </p>
              )}
            </div>
            <div className="flex items-center gap-4">
              <button
                onClick={handleSendTestSummary}
                disabled={sendingTest || !adminOverviewQuery.data}
                className="px-4 py-2 bg-white text-purple-600 rounded-lg font-semibold hover:bg-purple-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
              >
                {sendingTest ? 'Sending...' : '📧 Send Test Email'}
              </button>
              <button
                onClick={handleToggleDailySummary}
                disabled={!adminOverviewQuery.data}
                className={`relative inline-flex h-8 w-16 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-purple-300 focus:ring-offset-2 ${
                  emailSettings.dailySummary ? 'bg-white' : 'bg-purple-300'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 transform rounded-full bg-gradient-to-r from-purple-600 to-indigo-600 shadow-lg transition-transform ${
                    emailSettings.dailySummary ? 'translate-x-9' : 'translate-x-1'
                  }`}
                />
              </button>
              <span className="font-semibold text-sm min-w-[60px]">
                {!adminOverviewQuery.data ? 'UNAVAILABLE' : emailSettings.dailySummary ? 'ENABLED' : 'DISABLED'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="container mx-auto px-6 py-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200 hover:shadow-md transition-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500 mb-1">Total Orders</p>
                <p className="text-3xl font-bold text-gray-900">{adminOrdersQuery.data ? stats.total : '—'}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {adminOrdersQuery.data ? `${stats.sell} sell, ${stats.purchase} purchase` : 'Not loaded'}
                </p>
              </div>
              <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200 hover:shadow-md transition-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500 mb-1">Pending</p>
                <p className="text-3xl font-bold text-yellow-600">{adminOrdersQuery.data ? stats.pending : '—'}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {adminOrdersQuery.data ? `${stats.unassigned} unassigned` : 'Not loaded'}
                </p>
              </div>
              <div className="w-12 h-12 bg-yellow-100 rounded-lg flex items-center justify-center">
                <svg className="w-6 h-6 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200 hover:shadow-md transition-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500 mb-1">Completed</p>
                <p className="text-3xl font-bold text-green-600">{adminOrdersQuery.data ? stats.completed + stats.delivered : '—'}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {adminOrdersQuery.data ? `${stats.cancelled} cancelled` : 'Not loaded'}
                </p>
              </div>
              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200 hover:shadow-md transition-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500 mb-1">Executives</p>
                <p className="text-3xl font-bold text-purple-600">{adminOverviewQuery.data ? executives.length : '—'}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {adminOrdersQuery.data ? `${stats.assigned} assigned orders` : 'Orders not loaded'}
                </p>
              </div>
              <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center">
                <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* Visual Chart - Status Distribution */}
        {stats.total > 0 && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-8">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Order Status Distribution</h3>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-600">Pending</span>
                  <span className="font-semibold text-yellow-600">{stats.pending} ({Math.round((stats.pending / stats.total) * 100)}%)</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-3">
                  <div 
                    className="bg-yellow-500 h-3 rounded-full transition-all duration-500"
                    style={{ width: `${(stats.pending / stats.total) * 100}%` }}
                  ></div>
                </div>
              </div>
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-600">Assigned</span>
                  <span className="font-semibold text-blue-600">{stats.assigned} ({Math.round((stats.assigned / stats.total) * 100)}%)</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-3">
                  <div 
                    className="bg-blue-500 h-3 rounded-full transition-all duration-500"
                    style={{ width: `${(stats.assigned / stats.total) * 100}%` }}
                  ></div>
                </div>
              </div>
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-600">Picked Up</span>
                  <span className="font-semibold text-purple-600">{stats.pickedUp} ({Math.round((stats.pickedUp / stats.total) * 100)}%)</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-3">
                  <div 
                    className="bg-purple-500 h-3 rounded-full transition-all duration-500"
                    style={{ width: `${(stats.pickedUp / stats.total) * 100}%` }}
                  ></div>
                </div>
              </div>
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-600">Delivered</span>
                  <span className="font-semibold text-green-600">{stats.delivered} ({Math.round((stats.delivered / stats.total) * 100)}%)</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-3">
                  <div 
                    className="bg-green-500 h-3 rounded-full transition-all duration-500"
                    style={{ width: `${(stats.delivered / stats.total) * 100}%` }}
                  ></div>
                </div>
              </div>
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-600">Cancelled</span>
                  <span className="font-semibold text-red-600">{stats.cancelled} ({Math.round((stats.cancelled / stats.total) * 100)}%)</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-3">
                  <div 
                    className="bg-red-500 h-3 rounded-full transition-all duration-500"
                    style={{ width: `${(stats.cancelled / stats.total) * 100}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="mb-6 grid grid-cols-2 gap-2 lg:grid-cols-5">
          <button
            onClick={() => setActiveTab('orders')}
            className={`min-w-0 px-3 py-3 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === 'orders'
                ? 'bg-emerald-500 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100'
            }`}
          >
            Orders Management
          </button>
          <button
            onClick={() => setActiveTab('executives')}
            className={`min-w-0 px-3 py-3 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === 'executives'
                ? 'bg-emerald-500 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100'
            }`}
          >
            Executives Management
          </button>
          <button
            onClick={() => setActiveTab('sell-devices')}
            className={`min-w-0 px-3 py-3 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === 'sell-devices'
                ? 'bg-emerald-500 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100'
            }`}
          >
            Trade-in Management
          </button>
          <button
            onClick={() => { setInventorySource(null); setActiveTab('buy-inventory'); }}
            className={`min-w-0 px-3 py-3 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === 'buy-inventory'
                ? 'bg-emerald-500 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100'
            }`}
          >
            Buy Inventory
          </button>
          <button type="button" onClick={() => setActiveTab('phone-lifecycle')}
            className={`min-w-0 rounded-lg px-3 py-3 text-sm font-semibold ${activeTab === 'phone-lifecycle' ? 'bg-emerald-700 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}>
            Phone Lifecycle
          </button>
          <button type="button" onClick={() => setActiveTab('aria-evaluation')}
            className={`min-w-0 rounded-lg px-3 py-3 text-sm font-semibold ${activeTab === 'aria-evaluation' ? 'bg-emerald-700 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}>
            ARIA Evaluation
          </button>
          <button type="button" onClick={() => { setSupportFocus(null); setActiveTab('support'); }}
            className={`min-w-0 rounded-lg px-3 py-3 text-sm font-semibold ${activeTab === 'support' ? 'bg-emerald-700 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}>
            Support Inbox
          </button>
          <button type="button" onClick={() => setActiveTab('pickup-schedule')}
            className={`min-w-0 rounded-lg px-3 py-3 text-sm font-semibold ${activeTab === 'pickup-schedule' ? 'bg-emerald-700 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}>
            Pickup Schedule
          </button>
        </div>

        {activeTab === 'phone-lifecycle' && <AdminPhoneLifecycle onOpenInventory={(source) => { setInventorySource(source); setActiveTab('buy-inventory'); }} />}
        {activeTab === 'aria-evaluation' && <AdminAriaEvaluation />}
        {activeTab === 'support' && <AdminSupportInbox key={supportFocus?.orderId || 'all'} initialOrderId={supportFocus?.orderId} initialConversationId={supportFocus?.conversationId} onMutation={() => { void queryClient.invalidateQueries({ queryKey: adminOrdersQueryKey }); }} />}
        {activeTab === 'pickup-schedule' && <AdminPickupSchedule onChanged={loadData} />}

        {/* Orders Tab */}
        {activeTab === 'orders' && !adminOrdersQuery.data && <p className="rounded-xl border border-gray-200 bg-white p-4 text-gray-700">Orders have not loaded yet. <button className="font-semibold text-emerald-700 underline" onClick={handleRefresh}>Retry refresh</button></p>}
        {activeTab === 'orders' && adminOrdersQuery.data && (
          <>
            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Order type">
              {[
                { key: 'purchase', label: 'Buy (Purchase)', count: purchaseOrders.length, actions: purchaseActions },
                { key: 'trade-in', label: 'Sell (Trade-in)', count: tradeInOrders.length, actions: tradeInActions },
              ].map(({ key, label, count, actions }) => (
                <button key={key} type="button" aria-pressed={orderType === key}
                  onClick={() => { if (orderType !== key) { setOrderType(key); setSearchOrderId(''); } }}
                  className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600 ${orderType === key ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>
                  <span className="font-semibold">{label} ({count})</span>
                  {actions > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{actions} need action</span>}
                </button>
              ))}
            </div>
            <div className="mb-4 flex flex-wrap gap-2" aria-label="Orders view">
              <button type="button" aria-pressed={ordersView === 'all'} onClick={() => setOrdersView('all')}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600 ${ordersView === 'all' ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-gray-200 bg-white text-gray-700'}`}>All orders ({scopedOrders.length})</button>
              <button type="button" aria-pressed={ordersView === 'actions'} onClick={() => setOrdersView('actions')}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600 ${ordersView === 'actions' ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>Action required ({actionCount})</button>
            </div>
            {ordersView === 'actions' ? (
              <AdminActionQueue key={orderType} orders={scopedOrders} orderType={orderType} onAssign={openAssignOrder} onInspection={openInspectionReview}
                onCancellation={openCancellationReview} onCounter={handleNegotiationResponse} onFinalize={handleFinalizeTradeIn}
                onDetails={showFullOrder} />
            ) : scopedOrders.length === 0 ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12">
                <div className="text-center">
                  <div className="inline-flex items-center justify-center w-20 h-20 bg-gray-100 rounded-full mb-4">
                    <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-bold text-gray-900 mb-2">No {isTradeInView ? 'trade-in' : 'purchase'} orders yet</h3>
                  <p className="text-gray-600 mb-6">
                    Orders of this type will appear here once customers place them.
                  </p>
                  <div className="flex items-center justify-center gap-4">
                    <div className="flex items-center gap-2 text-sm text-gray-500">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      <span>Orders refresh automatically</span>
                    </div>
                    <button 
                      onClick={handleRefresh}
                      className="flex items-center gap-2 text-sm text-emerald-600 hover:text-emerald-700 font-medium"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                {/* Search Box */}
                <div className="border-b border-gray-200 px-6 py-4">
                  <div className="flex items-center gap-3">
                    <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <input
                      type="text"
                      placeholder="Search by Order ID..."
                      value={searchOrderId}
                      onChange={(e) => setSearchOrderId(e.target.value)}
                      aria-label="Search by Order ID"
                      className="min-w-0 flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900"
                    />
                    {searchOrderId && (
                      <button
                        onClick={() => setSearchOrderId('')}
                        className="px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {searchOrderId && filteredOrders.length > 0 && (
                    <p className="text-sm text-gray-600 mt-2">
                      Found {filteredOrders.length} order{filteredOrders.length !== 1 ? 's' : ''}
                    </p>
                  )}
                  {searchOrderId && filteredOrders.length === 0 && (
                    <p className="text-sm text-red-600 mt-2">
                      No orders found matching "{searchOrderId}"
                    </p>
                  )}
                </div>

                {filteredOrders.length === 0 && searchOrderId ? (
                  <div className="p-12 text-center">
                    <svg className="w-12 h-12 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <h3 className="text-lg font-medium text-gray-900 mb-1">No orders found</h3>
                    <p className="text-gray-500">Try searching with a different order ID</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table aria-label={isTradeInView ? 'Trade-in orders' : 'Purchase orders'} className={`w-full ${isTradeInView ? 'min-w-[1200px]' : 'min-w-[960px]'}`}>
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Order ID</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Customer</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Device</th>
                          {isTradeInView ? <>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">IMEI</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Estimated price</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Inspection value</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Trade-in offer</th>
                          </> : <>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Purchase price</th>
                            <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Delivery schedule</th>
                          </>}
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Executive</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">ID Uploaded</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Status</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Cancellation</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {filteredOrders.map((order) => (
                          <tr key={order._id} className="hover:bg-gray-50">
                            <td className="px-6 py-4 text-sm text-black font-mono">
                              {order._id.slice(-8)}
                              {order.supportChat && <button type="button" onClick={() => { setSupportFocus({ orderId: order._id, conversationId: order.supportChat.conversationId }); setActiveTab('support'); }}
                                aria-label={`Open support chat for order ${order._id.slice(-8)}${order.supportChat.pendingMessages > 0 ? `, ${order.supportChat.pendingMessages} customer messages awaiting reply` : ''}`}
                                title={order.supportChat.pendingMessages > 0 ? `${order.supportChat.pendingMessages} customer messages awaiting reply` : 'Open support chat'}
                                className={`mt-1 flex items-center gap-1 rounded-full px-2 py-1 font-sans text-xs font-semibold ${order.supportChat.pendingMessages > 0 ? 'bg-amber-100 text-amber-900 hover:bg-amber-200' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'}`}>
                                <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.7-3.4A7.5 7.5 0 1 1 20 11.5Z" /></svg>
                                {order.supportChat.pendingMessages > 0 ? `+${order.supportChat.pendingMessages}` : 'Chat'}
                              </button>}
                            </td>
                      <td className="px-6 py-4">
                        <div>
                          <p className="text-sm font-medium text-gray-900">
                            {order.customerId?.name || 'N/A'}
                          </p>
                          <p className="text-xs text-gray-500">
                            {order.customerId?.phoneNumber || order.customerId?.email}
                          </p>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <PhoneCatalogImage
                            model={order.isTradeIn ? order.tradeInDetails?.deviceId?.model || order.tradeInDetails?.model : order.phoneId?.model}
                            coverImage={order.isTradeIn ? order.tradeInDetails?.deviceId?.coverImage : order.phoneId?.images?.[0]}
                            label={order.isTradeIn ? order.tradeInDetails?.model || 'Trade-in phone' : order.phoneId?.model || 'Phone'}
                            width={160}
                            className="h-12 w-10 shrink-0 rounded bg-gray-50 object-contain"
                          />
                          <div className="text-sm">
                            <p className="font-medium text-gray-900">{(order.isTradeIn ? order.tradeInDetails?.model : order.phoneId?.model) || 'Phone'}</p>
                            <p className="text-xs text-gray-500">{order.isTradeIn ? order.tradeInDetails?.storage : order.phoneId?.storage}</p>
                          </div>
                        </div>
                      </td>
                      {isTradeInView ? <>
                      <td className="px-6 py-4">
                        {order.isTradeIn && order.tradeInDetails?.verification?.imeiNumber ? (
                          <div className="text-sm">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-gray-900">
                                {order.tradeInDetails.verification.imeiNumber}
                              </span>
                              {['cancelled', 'cancelled-by-customer'].includes(order.status) ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                                  ✗
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                                  ✓
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-gray-500">
                              {new Date(order.tradeInDetails.verification.verifiedAt).toLocaleDateString()}
                            </span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400 italic">
                            {order.isTradeIn ? (['cancelled', 'cancelled-by-customer'].includes(order.status) ? 'N/A' : 'Pending') : 'N/A'}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {order.isTradeIn && order.tradeInDetails ? (
                          <div className="text-sm">
                            <button
                              onClick={() => {
                                setPriceModalOrder(order);
                                setShowPriceModal(true);
                              }}
                              className="font-semibold text-blue-600 hover:text-blue-700 underline cursor-pointer"
                            >
                              {formatTradeInMoney(getTradeInPrices(order).estimate)}
                            </button>
                            <span className="text-xs text-gray-500 block">Before Visit</span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400 italic">N/A</span>
                        )}
                      </td>
                      {/* Deducted Price Column */}
                      <td className="px-6 py-4">
                        {order.isTradeIn && order.valuation?.inspected != null ? (
                          <div className="text-sm">
                            <p className="font-semibold text-gray-900">
                              {formatTradeInMoney(order.valuation.inspected)}
                            </p>
                            <p className="text-xs text-gray-500">Inspection value</p>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400 italic">
                            {order.isTradeIn ? 'Not recorded' : 'N/A'}
                          </span>
                        )}
                      </td>
                      
                      {/* Trade-in offer and approval actions */}
                      <td className="px-6 py-4">
                        {order.isTradeIn && order.tradeInDetails?.priceApproval?.afterVisitPrice != null ? (
                          <div className="text-sm">
                            <button
                              onClick={() => {
                                setPriceModalOrder(order);
                                setShowPriceModal(true);
                              }}
                              className="font-semibold text-emerald-600 hover:text-emerald-700 underline cursor-pointer"
                            >
                              {formatTradeInMoney(getTradeInPrices(order).amount)}
                            </button>
                            <p className="text-xs text-gray-500">{getTradeInPrices(order).label === 'Your counter offer' ? 'Member counter offer' : getTradeInPrices(order).label}</p>
                            
                            {/* Show price approval status and button */}
                            <div className="mt-2">
                                {['pending', 'declined'].includes(order.tradeInDetails.priceApproval.approvalStatus) && order.status === 'in-verification' ? (
                                getOrderStatusLockReason(order) ? (
                                  <span
                                    className="px-2 py-1 bg-gray-100 text-gray-600 rounded-md text-xs font-semibold"
                                    title={getOrderStatusLockReason(order)}
                                  >
                                    🔒 Price action locked
                                  </span>
                                ) : (
                                <button
                                  onClick={() => openInspectionReview(order)}
                                  className="px-3 py-1 bg-orange-500 text-white rounded-md text-xs font-semibold hover:bg-orange-600"
                                >
                                  ⚠️ Review & send offer
                                </button>
                                )
                              ) : order.tradeInDetails.priceApproval.approvalStatus === 'approved' ? (
                                <span className="px-2 py-1 bg-green-100 text-green-700 rounded-md text-xs font-semibold">
                                  ✓ Approved: ₹{order.tradeInDetails.priceApproval.finalApprovedPrice?.toLocaleString()}
                                </span>
                              ) : order.tradeInDetails.priceApproval.approvalStatus === 'offer-sent' ? (
                                <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-md text-xs font-semibold">
                                  Offer sent · waiting on member
                                </span>
                              ) : order.tradeInDetails.priceApproval.approvalStatus === 'customer-agreed' ? (
                                <span className="px-2 py-1 bg-indigo-100 text-indigo-700 rounded-md text-xs font-semibold">
                                  Both sides agreed · final approval needed
                                </span>
                              ) : (
                                <span className="px-2 py-1 bg-red-100 text-red-700 rounded-md text-xs font-semibold">
                                    {['rejected', 'declined'].includes(order.tradeInDetails.priceApproval.approvalStatus)
                                      ? '✗ Declined'
                                      : 'Status Unknown'}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400 italic">
                            {order.isTradeIn && order.tradeInDetails?.verification?.revisedPrice ? 'No Negotiation' : 'N/A'}
                          </span>
                        )}
                        {order.isTradeIn && order.status === 'awaiting-customer-approval' && (() => {
                          const negotiation = order.tradeInDetails?.negotiation;
                          const latestOffer = negotiation?.history?.slice(-1)[0];
                          if (!negotiation?.isActive || latestOffer?.offeredBy !== 'customer' || latestOffer.response !== 'pending' || hasReviewableCancellationRequest(order)) return null;
                          return (
                            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                              <p className="text-xs font-semibold text-amber-900">Member counter: ₹{Number(latestOffer.amount).toLocaleString('en-IN')}</p>
                              {latestOffer.notes && <p className="mt-1 text-xs text-gray-600">{latestOffer.notes}</p>}
                              <div className="mt-2 flex flex-wrap gap-2">
                                <button onClick={() => handleNegotiationResponse(order, 'accept')} className="rounded-md bg-emerald-600 px-2 py-1 text-xs font-semibold text-white">Accept</button>
                                <button onClick={() => handleNegotiationResponse(order, 'counter')} className="rounded-md border border-blue-600 px-2 py-1 text-xs font-semibold text-blue-700">Counter</button>
                                <button onClick={() => handleNegotiationResponse(order, 'reject')} className="rounded-md border border-red-300 px-2 py-1 text-xs font-semibold text-red-700">Decline request</button>
                              </div>
                            </div>
                          );
                        })()}
                        {order.isTradeIn && order.status === 'awaiting-final-approval' && !hasReviewableCancellationRequest(order) && (
                          <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3">
                            <p className="text-xs font-semibold text-indigo-900">Agreed amount: ₹{Number(order.tradeInDetails?.negotiation?.finalAgreedAmount || 0).toLocaleString('en-IN')}</p>
                            {order.tradeInDetails?.verification?.imeiMatchesDeclared === false && (
                              <p className="mt-1 text-xs font-semibold text-amber-800">IMEI mismatch reviewed by admin.</p>
                            )}
                            <button onClick={() => handleFinalizeTradeIn(order)} className="mt-2 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">Final approve & complete</button>
                          </div>
                        )}
                      </td>
                      </> : <>
                        <td className="px-6 py-4 text-sm">
                          <p className="font-semibold text-gray-900">{formatTradeInMoney(order.buyPriceAtOrder ?? order.phoneId?.price)}</p>
                          {order.buyPriceAtOrder == null && order.phoneId?.price != null && <p className="text-xs text-gray-500">Current listing price</p>}
                        </td>
                        <td className="px-6 py-4 text-sm">
                          {order.deliverySchedule?.dateKey ? <p className="font-medium text-gray-900">{order.deliverySchedule.dateKey}{order.deliverySchedule.tentativeTime ? ` · ${order.deliverySchedule.tentativeTime} IST` : ''}</p> : <p className="text-gray-500">{isOrderTerminal(order) ? 'Not recorded' : 'Not scheduled'}</p>}
                          {order.deliverySchedule?.dueDateKey && <p className="text-xs text-gray-500">Due by {order.deliverySchedule.dueDateKey} (IST)</p>}
                        </td>
                      </>}
                      <td className="px-6 py-4">
                        {order.executiveId ? (
                          <div>
                            <p className="text-sm font-medium text-gray-900">
                              {order.executiveId.name || 'Executive'}
                            </p>
                            <p className="text-xs text-gray-500">
                              {order.executiveId.phoneNumber}
                            </p>
                            {(getOrderStatusLockReason(order) || !['pending', 'assigned'].includes(order.status)) ? (
                              <span className="mt-1 block text-xs text-gray-500">Assignment locked</span>
                            ) : (
                              <button
                                onClick={() => openAssignOrder(order)}
                                className="text-xs text-blue-600 hover:text-blue-700 font-medium mt-1"
                              >
                                Change
                              </button>
                            )}
                          </div>
                        ) : (
                          (getOrderStatusLockReason(order) || !['pending', 'assigned'].includes(order.status)) ? (
                            <span className="text-xs text-gray-500">Assignment locked</span>
                          ) : (
                            <button
                              onClick={() => openAssignOrder(order)}
                              className="text-sm text-emerald-600 hover:text-emerald-700 font-medium"
                            >
                              + Assign Executive
                            </button>
                          )
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {order.customerId?.idVerification?.isUploaded ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
                              ✓ Yes
                            </span>
                            <button
                              onClick={async () => {
                                setIdModalData({
                                  customerName: order.customerId.name,
                                  idType: order.customerId.idVerification.idType,
                                  idNumber: order.customerId.idVerification.idNumber,
                                  verifiedByAdmin: order.customerId.idVerification.verifiedByAdmin,
                                  uploadedAt: order.customerId.idVerification.uploadedAt
                                });
                                setShowIdModal(true);
                                setLoadingIdUrl(true);
                                setIdDownloadUrl(null);
                                
                                try {
                                  const result = await getIdDocumentByUserId(order.customerId._id);
                                  setIdDownloadUrl(result.downloadUrl);
                                  setIdModalData((current) => ({
                                    ...current,
                                    documentId: result.document?.id,
                                    verifiedByAdmin: result.document?.verifiedByAdmin || current.verifiedByAdmin,
                                  }));
                                } catch (error) {
                                  console.error('Failed to load ID document:', error);
                                  notify('Failed to load ID document');
                                } finally {
                                  setLoadingIdUrl(false);
                                }
                              }}
                              className="text-xs text-blue-600 hover:text-blue-700 font-medium underline"
                            >
                              View
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                            ✗ No
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {getStatusBadge(order.status)}
                      </td>
                      <td className="px-6 py-4">
                        {/* NEW: Cancellation request status */}
                        {order.tradeInDetails?.cancellationRequest?.status === 'requested' && !isOrderTerminal(order) ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                              ⚠️ Cancellation Request
                            </span>
                            <button
                              onClick={() => openCancellationReview(order)}
                              className="text-xs text-yellow-600 hover:text-yellow-700 font-medium underline"
                            >
                              Review
                            </button>
                          </div>
                        ) : order.tradeInDetails?.cancellationRequest?.status === 'requested' ? (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-orange-100 text-orange-800" title="Refresh or reconcile this closed order before review">
                            ⚠️ Closed · request pending
                          </span>
                        ) : order.status === 'cancelled-by-customer' ? (
                          <div className="flex min-w-[12rem] flex-col items-start gap-2">
                            <span className="inline-flex whitespace-nowrap items-center rounded-full bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800">
                              Cancelled by customer
                            </span>
                            <button
                              onClick={() => {
                                setCustomerCancelFeedbackOrder(order);
                                setShowCustomerCancelFeedbackModal(true);
                              }}
                              className="whitespace-nowrap rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              View feedback
                            </button>
                          </div>
                        ) : order.tradeInDetails?.cancellationRequest?.status === 'approved' ? (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800">
                            ✓ Cancelled
                          </span>
                        ) : order.tradeInDetails?.cancellationRequest?.status === 'rejected' ? (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                            ↻ Cancellation Rejected
                          </span>
                        ) : (
                          <span className="text-sm text-gray-400 italic">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <OrderStatusAction order={order} onChange={handleStatusChange} />
                      </td>
                    </tr>
                  ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Executives Tab */}
        {activeTab === 'executives' && (
          <div>
            <div className="flex justify-end mb-4">
              <Button
                onClick={() => setShowAddExecutive(true)}
                className="bg-emerald-500 hover:bg-emerald-600"
              >
                + Add Executive
              </Button>
            </div>
            {executives.length === 0 ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12">
                <div className="text-center">
                  <div className="inline-flex items-center justify-center w-20 h-20 bg-purple-100 rounded-full mb-4">
                    <svg className="w-10 h-10 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-bold text-gray-900 mb-2">No Executives Added</h3>
                  <p className="text-gray-600 mb-6">
                    Add executives to your team to assign and manage order deliveries and pickups.
                  </p>
                  <Button
                    onClick={() => setShowAddExecutive(true)}
                    className="bg-emerald-500 hover:bg-emerald-600"
                  >
                    + Add Your First Executive
                  </Button>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1200px]">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Name</th>
                        <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Phone Number</th>
                        <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Email</th>
                        <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Active Orders</th>
                        <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {executives.map((exec) => {
                        const activeOrders = getExecutiveActiveOrders(orders, exec._id).length;
                        return (
                          <tr key={exec._id} className="hover:bg-gray-50">
                            <td className="px-6 py-4 text-sm font-medium text-gray-900">
                              <button type="button" onClick={() => setOrdersExecutive(exec)}
                                className="font-semibold text-emerald-700 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-500"
                                aria-label={`View active orders for ${exec.name || 'executive'}`} aria-haspopup="dialog">
                                {exec.name || 'N/A'}
                              </button>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                              {exec.phoneNumber || 'N/A'}
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                              {exec.email || 'N/A'}
                            </td>
                            <td className="px-6 py-4">
                              <button type="button" aria-haspopup="dialog" aria-label={`View ${activeOrders} active orders for ${exec.name || 'executive'}`}
                                onClick={() => setOrdersExecutive(exec)} className="px-3 py-1 bg-blue-100 hover:bg-blue-200 text-blue-800 rounded-full text-xs font-semibold focus-visible:ring-2 focus-visible:ring-blue-500">
                                {activeOrders} active
                              </button>
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex gap-2">
                                <button
                                  onClick={() => {
                                    setEditExec(exec);
                                    setEditExecName(exec.name || '');
                                    setEditExecPhone(exec.phoneNumber || '');
                                    setEditExecEmail(exec.email || '');
                                    setShowEditExecutive(true);
                                  }}
                                  className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => handleDeleteExecutive(exec)}
                                  className="text-red-600 hover:text-red-800 text-sm font-medium"
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {activeTab === 'sell-devices' && (
        <div className="container mx-auto px-6 py-6">
          <TradeInManagement
            devices={sellDevices}
            orders={orders}
            onRefresh={handleRefresh}
            onAdd={() => setShowAddDevice(true)}
            onEdit={(device) => {
              setEditDevice(device);
              setDeviceForm(createSellDeviceForm(device));
              setVariants(device.variants || []);
              setImagePreview(device.coverImage || '');
              setShowEditDevice(true);
            }}
            onRemove={async (device) => {
              if (!await confirmDialog(`Remove ${device.displayName || device.model} from trade-in eligibility?`)) return;
              try {
                await deleteSellDevice(device._id);
                await loadData();
              } catch (err) {
                setError(err.response?.data?.message || 'Could not remove trade-in model');
              }
            }}
          />
        </div>
      )}

      {activeTab === 'buy-inventory' && (
        <div className="container mx-auto px-6 py-6">
          <AdminPhoneInventory initialSource={inventorySource} onSourceConsumed={() => setInventorySource(null)} />
        </div>
      )}

      {ordersExecutive && <ExecutiveOrdersDialog
        executive={ordersExecutive}
        orders={getExecutiveActiveOrders(orders, ordersExecutive._id)}
        userId={getQueryUserId(user)}
        onClose={() => setOrdersExecutive(null)}
        onViewOrder={(order) => {
          setOrdersExecutive(null);
          showFullOrder(order);
          setActiveTab('orders');
        }}
      />}

      {/* Add Executive Modal */}
      {showAddExecutive && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
            <h3 className="text-2xl font-bold text-gray-900 mb-4">Add New Executive</h3>
            <form onSubmit={handleAddExecutive} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Name</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900"
                  value={newExecName}
                  onChange={(e) => setNewExecName(e.target.value)}
                  placeholder="Executive name"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Phone Number</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900"
                  value={newExecPhone}
                  onChange={(e) => setNewExecPhone(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[0-9]{10}"
                  title="Enter a 10-digit phone number"
                  required
                  placeholder="9876543210"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Email</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900"
                  type="email"
                  value={newExecEmail}
                  onChange={(e) => setNewExecEmail(e.target.value)}
                  required
                  placeholder="executive@phoneify.com"
                />
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddExecutive(false);
                    setNewExecName('');
                    setNewExecPhone('');
                    setNewExecEmail('');
                  }}
                  className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 font-medium"
                >
                  Cancel
                </button>
                <Button type="submit" className="flex-1 bg-emerald-500 hover:bg-emerald-600">
                  Add Executive
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Executive Modal */}
      {showEditExecutive && editExec && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
            <h3 className="text-2xl font-bold text-gray-900 mb-4">Edit Executive</h3>
            <form onSubmit={handleEditExecutive} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Name</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900"
                  value={editExecName}
                  onChange={(e) => setEditExecName(e.target.value)}
                  placeholder="Executive name"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Phone Number</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900"
                  value={editExecPhone}
                  onChange={(e) => setEditExecPhone(e.target.value)}
                  required
                  placeholder="1234567890"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Email</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900"
                  type="email"
                  value={editExecEmail}
                  onChange={(e) => setEditExecEmail(e.target.value)}
                  placeholder="executive@phoneify.com"
                />
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditExecutive(false);
                    setEditExec(null);
                    setEditExecName('');
                    setEditExecPhone('');
                    setEditExecEmail('');
                  }}
                  className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 font-medium"
                >
                  Cancel
                </button>
                <Button type="submit" className="flex-1 bg-blue-500 hover:bg-blue-600">
                  Update Executive
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Executive Modal */}
      {showAssignModal && selectedOrder && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
            <h3 className="text-2xl font-bold text-gray-900 mb-4">Assign Executive</h3>
            <div className="mb-4 p-3 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600">Order ID:</p>
              <p className="font-mono font-semibold text-black">{selectedOrder._id.slice(-8)}</p>
            </div>
            <form onSubmit={handleAssignExecutive} className="space-y-4">
              {selectedOrder.isTradeIn ? <>
              <label className="block text-sm font-semibold text-gray-900">Service day
                <select required value={assignmentDateValid ? assignmentDate : ''}
                  disabled={assignmentDatesQuery.isFetching || assignmentDatesQuery.isError || assigningExecutive}
                  onChange={(event) => setAssignmentDate(event.target.value)} className="mt-1 w-full rounded border p-2">
                  <option value="">{assignmentDatesQuery.isFetching ? 'Loading service days…' : 'Choose a service day'}</option>
                  {assignmentDates.map((option) => <option key={option.date} value={option.date}>{option.dayName}</option>)}
                </select>
              </label>
              {assignmentDatesQuery.isError && <p role="alert" className="text-sm text-red-700">
                Service days could not be loaded. <button type="button" className="underline" onClick={() => void assignmentDatesQuery.refetch()}>Retry</button>
              </p>}
              {!assignmentDatesQuery.isFetching && !assignmentDatesQuery.isError && assignmentDate && !assignmentDateValid && (
                <p role="status" className="text-sm text-amber-700">The requested day ({assignmentDate}) has closed or is outside the booking window. Choose a new service day.</p>
              )}
              <p className="text-xs text-gray-600">Service hours are 8 AM–8 PM IST. Active executives are on duty by default unless marked off duty. The daily task limit still applies.</p>
              </> : <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">The executive chooses a tentative delivery day and time within the purchase deadline{selectedOrder.deliverySchedule?.dueDateKey ? ` (${selectedOrder.deliverySchedule.dueDateKey})` : ''}. No service day is required for assignment.</p>}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Select Executive</label>
                <select
                  className="w-full px-4 py-2 text-gray-900 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  value={selectedExecutive}
                  onChange={(e) => setSelectedExecutive(e.target.value)}
                  required
                >
                  <option value="">Choose an executive</option>
                  {executives.filter(exec => exec.isActive !== false).map((exec) => (
                    <option key={exec._id} value={exec._id}>
                      {exec.name || exec.phoneNumber} - {exec.phoneNumber}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Task Type</label>
                <select
                  className="w-full px-4 py-2 text-gray-900 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  value={selectedOrder?.isTradeIn ? 'pickup' : 'delivery'}
                  disabled
                >
                  {selectedOrder?.isTradeIn ? <option value="pickup">Pickup & inspection</option> : (
                    <option value="delivery">Delivery</option>
                  )}
                </select>
              </div>
              <label className="block text-sm font-semibold text-gray-900">Reason for change (optional)
                <input value={assignmentReason} maxLength={300} onChange={(event) => setAssignmentReason(event.target.value)} className="mt-1 w-full rounded border p-2" />
              </label>
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowAssignModal(false);
                    setSelectedOrder(null);
                    setSelectedExecutive('');
                  }}
                  className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 font-medium"
                >
                  Cancel
                </button>
                <Button type="submit" disabled={assigningExecutive || assignmentDatesBusy || !assignmentDateValid || !selectedExecutive}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50">
                  {assigningExecutive ? 'Assigning…' : 'Assign'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Price Deduction Modal */}
      {showPriceModal && priceModalOrder && priceModalOrder.isTradeIn && priceModalOrder.tradeInDetails && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-2xl font-bold text-gray-900">Price Breakdown</h3>
              <button
                onClick={() => {
                  setShowPriceModal(false);
                  setPriceModalOrder(null);
                }}
                className="text-gray-500 hover:text-gray-700 text-2xl"
              >
                ×
              </button>
            </div>

            <div className="bg-gray-50 rounded-xl p-6 mb-6">
              <h4 className="font-semibold text-gray-900 mb-4">Order Details</h4>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-gray-600">Order ID:</span>
                  <p className="font-medium text-black">#{priceModalOrder._id.toString().slice(-8).toUpperCase()}</p>
                </div>
                <div>
                  <span className="text-gray-600">Customer:</span>
                  <p className="font-medium text-gray-900">{priceModalOrder.tradeInDetails?.customerName}</p>
                </div>
                <div>
                  <span className="text-gray-600">Device:</span>
                  <p className="font-medium text-gray-900">
                    {priceModalOrder.tradeInDetails?.model} ({priceModalOrder.tradeInDetails?.storage})
                  </p>
                </div>
                <div>
                  <span className="text-gray-600">IMEI:</span>
                  <p className="font-medium text-gray-900 font-mono">{priceModalOrder.tradeInDetails.verification?.imeiNumber || 'Not inspected'}</p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <TradeInPriceSummary order={priceModalOrder} admin />

              {/* Customer's Declared Conditions */}
              {priceModalOrder.tradeInDetails.questionAnswers && priceModalOrder.tradeInDetails.questionAnswers.length > 0 && (
                <div className="p-4 bg-indigo-50 rounded-lg border border-indigo-200">
                  <h5 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                    <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Customer's Declared Condition
                  </h5>
                  <p className="text-xs text-indigo-600 mb-3 italic">Conditions declared by customer before visit</p>
                  <div className="space-y-2">
                    {priceModalOrder.tradeInDetails.questionAnswers.map((qa, idx) => (
                      <div key={idx} className="flex items-start justify-between p-2 bg-white rounded border border-indigo-100">
                        <div className="flex-1">
                          <p className="text-sm font-medium text-gray-700">{qa.questionTitle || qa.questionKey}</p>
                          <p className="text-sm text-gray-900 mt-1">{qa.label}</p>
                        </div>
                        {qa.deduction > 0 && (
                          <div className="text-right ml-4">
                            <p className="text-sm font-semibold text-red-600">-₹{qa.deduction.toLocaleString()}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {priceModalOrder.tradeInDetails.notes && (
                    <div className="mt-3 p-3 bg-white rounded border border-indigo-100">
                      <p className="text-sm font-semibold text-gray-700 mb-1">Additional Notes:</p>
                      <p className="text-sm text-gray-600 italic">{priceModalOrder.tradeInDetails.notes}</p>
                    </div>
                  )}
                </div>
              )}

              <section className="rounded-lg border border-gray-200 p-4 space-y-3">
                <h5 className="font-semibold text-gray-900">Executive inspection record</h5>
                {priceModalOrder.tradeInDetails.verification?.actualConditionNotes && <NotesCard title="Executive inspection notes" note={priceModalOrder.tradeInDetails.verification.actualConditionNotes} />}
                {priceModalOrder.tradeInDetails.verification?.additionalDamages?.length > 0 && <NotesCard title="Additional issues" note={priceModalOrder.tradeInDetails.verification.additionalDamages.join('\n')} />}
                {priceModalOrder.valuation?.inspected == null && <p className="text-sm text-gray-600">Inspection value not reliably recorded.</p>}
              </section>

              {/* Verified By */}
              {priceModalOrder.tradeInDetails.verification?.verifiedAt && (
                <div className="text-center text-sm text-gray-500 pt-2">
                  Verified on {new Date(priceModalOrder.tradeInDetails.verification.verifiedAt).toLocaleString('en-US', {
                    dateStyle: 'medium',
                    timeStyle: 'short'
                  })}
                </div>
              )}
            </div>

            <div className="mt-6">
              <button
                onClick={() => {
                  setShowPriceModal(false);
                  setPriceModalOrder(null);
                }}
                className="w-full px-4 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ID Preview Modal */}
      {showIdModal && idModalData && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-2xl font-bold text-gray-900">Customer ID Document</h3>
              <button
                onClick={() => {
                  setShowIdModal(false);
                  setIdModalData(null);
                }}
                className="text-gray-500 hover:text-gray-700 text-2xl"
              >
                ×
              </button>
            </div>

            <div className="bg-gray-50 rounded-xl p-6 mb-6">
              <h4 className="font-semibold text-gray-900 mb-4">Customer Information</h4>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-gray-600">Name:</span>
                  <p className="font-medium text-gray-900">{idModalData.customerName}</p>
                </div>
                <div>
                  <span className="text-gray-600">ID Type:</span>
                  <p className="font-medium text-gray-900">{idModalData.idType || 'Aadhar Card'}</p>
                </div>
                {idModalData.idNumber && (
                  <div>
                    <span className="text-gray-600">ID Number:</span>
                    <p className="font-medium text-gray-900 font-mono">{idModalData.idNumber}</p>
                  </div>
                )}
                <div>
                  <span className="text-gray-600">Upload Date:</span>
                  <p className="font-medium text-gray-900">
                    {idModalData.uploadedAt ? new Date(idModalData.uploadedAt).toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    }) : 'N/A'}
                  </p>
                </div>
                <div>
                  <span className="text-gray-600">Verification Status:</span>
                  <p className={`font-medium ${idModalData.verifiedByAdmin ? 'text-green-600' : 'text-orange-600'}`}>
                    {idModalData.verifiedByAdmin ? '✓ Verified' : '⏳ Pending Verification'}
                  </p>
                </div>
              </div>
            </div>

            {/* ID Document Preview */}
            <div className="mb-6">
              <h4 className="font-semibold text-gray-900 mb-3">ID Document</h4>
              <div className="border-2 border-gray-200 rounded-xl overflow-hidden bg-gray-100">
                {loadingIdUrl ? (
                  <div className="flex items-center justify-center p-12">
                    <div className="text-center">
                      <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-emerald-500 border-r-transparent mb-4"></div>
                      <p className="text-gray-600">Loading document...</p>
                    </div>
                  </div>
                ) : idDownloadUrl ? (
                  <img 
                    src={idDownloadUrl} 
                    alt="ID Document" 
                    className="w-full h-auto"
                    onError={(e) => {
                      e.target.style.display = 'none';
                      e.target.nextSibling.style.display = 'flex';
                    }}
                  />
                ) : null}
                <div 
                  className="hidden items-center justify-center p-12 text-gray-500"
                  style={!loadingIdUrl && !idDownloadUrl ? { display: 'flex' } : {}}
                >
                  <div className="text-center">
                    <svg className="w-16 h-16 mx-auto mb-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    <p className="text-lg font-medium">No document available</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              {!idModalData.verifiedByAdmin && idModalData.documentId && (
                <button
                  onClick={async () => {
                    try {
                      await markIdDocumentVerified(idModalData.documentId);
                      setIdModalData((current) => ({ ...current, verifiedByAdmin: true }));
                      await loadData();
                    } catch (error) {
                      console.error('Failed to mark ID document verified');
                      notify('Failed to update ID verification status');
                    }
                  }}
                  className="flex-1 px-4 py-3 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 font-medium"
                >
                  Mark as verified
                </button>
              )}
              {idDownloadUrl && (
                <a
                  href={idDownloadUrl}
                  download={`${idModalData.customerName}_ID_Document`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 px-4 py-3 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 font-medium text-center flex items-center justify-center gap-2"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Download
                </a>
              )}
              <button
                onClick={() => {
                  setShowIdModal(false);
                  setIdModalData(null);
                  setIdDownloadUrl(null);
                  setLoadingIdUrl(false);
                }}
                className="flex-1 px-4 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Device Modal */}
      {showAddDevice && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full p-6 my-8 max-h-[90vh] overflow-y-auto">
            <h3 className="text-2xl font-bold text-gray-900 mb-6">Add New Device</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  let coverImageUrl = deviceForm.coverImage;

                  // Upload image if selected
                  if (imageFile) {
                    const formData = new FormData();
                    formData.append('image', imageFile);
                    
                    // Create device first, then upload image
                    const deviceData = {
                      ...deviceForm,
                      variants: variants
                    };
                    const response = await addSellDevice(deviceData);
                    const deviceId = response.device._id;

                    // Upload image
                    const imageResponse = await uploadDeviceImage(deviceId, formData);
                    coverImageUrl = imageResponse.device.coverImage;
                  } else {
                    // Create device without image
                    await addSellDevice({
                      ...deviceForm,
                      variants: variants
                    });
                  }

                  // Reset form
                  setShowAddDevice(false);
                  setDeviceForm(createSellDeviceForm());
                  setVariants([]);
                  setImageFile(null);
                  setImagePreview('');
                  await loadData();
                } catch (error) {
                  console.error('Failed to add device:', error);
                  notify('Failed to add device: ' + (error.response?.data?.error || error.message));
                }
              }}
              className="space-y-4"
            >
              <SellDeviceIdentityFields form={deviceForm} setForm={setDeviceForm} />

              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Tagline</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                  value={deviceForm.tagline}
                  onChange={(e) => setDeviceForm({ ...deviceForm, tagline: e.target.value })}
                  placeholder="e.g., Latest flagship"
                />
              </div>

              {/* Image Upload */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Device Image</label>
                <div className="flex items-start gap-4">
                  {imagePreview && (
                    <div className="relative w-24 h-32">
                      <PhoneCatalogImage
                        model={deviceForm.model}
                        coverImage={imagePreview}
                        label="Preview"
                        width={240}
                        className="w-full h-full object-contain rounded border border-gray-200"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setImageFile(null);
                          setImagePreview('');
                        }}
                        className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center hover:bg-red-600"
                      >
                        ×
                      </button>
                    </div>
                  )}
                  <div className="flex-1">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={(e) => {
                        const file = e.target.files[0];
                        if (file) {
                          if (file.size > 5 * 1024 * 1024) {
                            notify('File size must be less than 5MB');
                            return;
                          }
                          setImageFile(file);
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            setImagePreview(reader.result);
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    />
                    <p className="text-xs text-gray-500 mt-1">JPEG, PNG, WebP, AVIF (max 5MB)</p>
                  </div>
                </div>
              </div>

              {/* Variants Section */}
              <div className="border-t border-gray-200 pt-4 mt-4">
                <div className="mb-3">
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Storage Variants</label>
                  <div className="flex gap-2 mb-3">
                    <select
                      value={selectedStorage}
                      onChange={(e) => setSelectedStorage(e.target.value)}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm text-black"
                    >
                      <option value="">Select storage...</option>
                      {storageOptions.map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={variantPrice}
                      onChange={(e) => setVariantPrice(e.target.value)}
                      placeholder="Price (₹)"
                      className="w-32 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm text-black"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedStorage && variantPrice && !variants.find(v => v.storageLabel === selectedStorage)) {
                          setVariants([...variants, { 
                            storageLabel: selectedStorage, 
                            approxPrice: parseFloat(variantPrice),
                            isActive: true 
                          }]);
                          setSelectedStorage('');
                          setVariantPrice('');
                        }
                      }}
                      disabled={!selectedStorage || !variantPrice}
                      className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 text-sm disabled:bg-gray-300 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      + Add
                    </button>
                  </div>
                  {variants.length === 0 ? (
                    <p className="text-sm text-gray-500 italic">No variants added yet</p>
                  ) : (
                    <div className="space-y-2">
                      {variants.map((variant, index) => (
                        <div key={index} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-medium text-gray-900">{variant.storageLabel}</span>
                            <span className="text-sm text-emerald-600 font-semibold">₹{variant.approxPrice?.toLocaleString()}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setVariants(variants.filter((_, i) => i !== index));
                            }}
                            className="text-red-500 hover:text-red-700 text-sm"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-3 mt-6 pt-4 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddDevice(false);
                    setDeviceForm(createSellDeviceForm());
                    setVariants([]);
                    setImageFile(null);
                    setImagePreview('');
                  }}
                  className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 font-medium"
                >
                  Cancel
                </button>
                <Button type="submit" className="flex-1 bg-emerald-500 hover:bg-emerald-600">
                  Add Device
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Device Modal */}
      {showEditDevice && editDevice && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full p-6 my-8 max-h-[90vh] overflow-y-auto">
            <h3 className="text-2xl font-bold text-gray-900 mb-6">Edit Device</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  // Update device data
                  await updateSellDevice(editDevice._id, {
                    ...deviceForm,
                    variants: variants
                  });

                  // Upload new image if selected
                  if (imageFile) {
                    const formData = new FormData();
                    formData.append('image', imageFile);
                    await uploadDeviceImage(editDevice._id, formData);
                  }

                  // Reset form
                  setShowEditDevice(false);
                  setEditDevice(null);
                  setDeviceForm(createSellDeviceForm());
                  setVariants([]);
                  setImageFile(null);
                  setImagePreview('');
                  await loadData();
                } catch (error) {
                  console.error('Failed to update device:', error);
                  notify('Failed to update device: ' + (error.response?.data?.error || error.message));
                }
              }}
              className="space-y-4"
            >
              <SellDeviceIdentityFields form={deviceForm} setForm={setDeviceForm} />

              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Tagline</label>
                <input
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                  value={deviceForm.tagline}
                  onChange={(e) => setDeviceForm({ ...deviceForm, tagline: e.target.value })}
                />
              </div>

              {/* Image Upload */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Device Image</label>
                <div className="flex items-start gap-4">
                  {imagePreview && (
                    <div className="relative w-24 h-32">
                      <PhoneCatalogImage
                        model={deviceForm.model}
                        coverImage={imagePreview}
                        label="Preview"
                        width={240}
                        className="w-full h-full object-contain rounded border border-gray-200"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setImageFile(null);
                          setImagePreview('');
                        }}
                        className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center hover:bg-red-600"
                      >
                        ×
                      </button>
                    </div>
                  )}
                  <div className="flex-1">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={(e) => {
                        const file = e.target.files[0];
                        if (file) {
                          if (file.size > 5 * 1024 * 1024) {
                            notify('File size must be less than 5MB');
                            return;
                          }
                          setImageFile(file);
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            setImagePreview(reader.result);
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    />
                    <p className="text-xs text-gray-500 mt-1">Upload new image to replace current (max 5MB)</p>
                  </div>
                </div>
              </div>

              {/* Variants Section */}
              <div className="border-t border-gray-200 pt-4 mt-4">
                <div className="mb-3">
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Storage Variants</label>
                  <div className="flex gap-2 mb-3">
                    <select
                      value={selectedStorage}
                      onChange={(e) => setSelectedStorage(e.target.value)}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm text-black"
                    >
                      <option value="">Select storage...</option>
                      {storageOptions.map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={variantPrice}
                      onChange={(e) => setVariantPrice(e.target.value)}
                      placeholder="Price (₹)"
                      className="w-32 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm text-black"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedStorage && variantPrice && !variants.find(v => v.storageLabel === selectedStorage)) {
                          setVariants([...variants, { 
                            storageLabel: selectedStorage, 
                            approxPrice: parseFloat(variantPrice),
                            isActive: true 
                          }]);
                          setSelectedStorage('');
                          setVariantPrice('');
                        }
                      }}
                      disabled={!selectedStorage || !variantPrice}
                      className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 text-sm disabled:bg-gray-300 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      + Add
                    </button>
                  </div>
                  {variants.length === 0 ? (
                    <p className="text-sm text-gray-500 italic">No variants added yet</p>
                  ) : (
                    <div className="space-y-2">
                      {variants.map((variant, index) => (
                        <div key={index} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-medium text-gray-900">{variant.storageLabel}</span>
                            <span className="text-sm text-emerald-600 font-semibold">₹{variant.approxPrice?.toLocaleString()}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setVariants(variants.filter((_, i) => i !== index));
                            }}
                            className="text-red-500 hover:text-red-700 text-sm"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-3 mt-6 pt-4 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditDevice(false);
                    setEditDevice(null);
                    setDeviceForm(createSellDeviceForm());
                    setVariants([]);
                    setImageFile(null);
                    setImagePreview('');
                  }}
                  className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 font-medium"
                >
                  Cancel
                </button>
                <Button type="submit" className="flex-1 bg-blue-500 hover:bg-blue-600">
                  Update Device
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Price Approval Modal - NEW: Admin approves final negotiated price */}
      {showPriceApprovalModal && priceApprovalOrder && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-gradient-to-r from-purple-500 to-indigo-600 p-6 rounded-t-2xl">
              <div className="flex items-center justify-between text-white">
                <div>
                  <h2 className="text-2xl font-bold">Review Trade-in Offer</h2>
                  <p className="text-purple-100 text-sm mt-1">
                    Review the inspection, then send the member an offer
                  </p>
                </div>
                <button
                  aria-label="Close offer review"
                  onClick={() => {
                    setShowPriceApprovalModal(false);
                    setPriceApprovalOrder(null);
                    setFinalApprovedPrice('');
                    setRejectionNotes('');
                  }}
                  className="text-white hover:bg-white hover:bg-opacity-20 rounded-full p-2 transition-colors"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* Order Details */}
              <div className="bg-gray-50 rounded-xl p-4">
                <h3 className="font-semibold text-gray-900 mb-3">Order Details</h3>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <span className="text-gray-600">Order ID:</span>
                    <p className="font-medium text-black">#{priceApprovalOrder._id.slice(-8).toUpperCase()}</p>
                  </div>
                  <div>
                    <span className="text-gray-600">Customer:</span>
                    <p className="font-medium text-gray-900">{priceApprovalOrder.tradeInDetails?.customerName}</p>
                  </div>
                  <div>
                    <span className="text-gray-600">Device:</span>
                    <p className="font-medium text-gray-900">
                      {priceApprovalOrder.tradeInDetails?.model} ({priceApprovalOrder.tradeInDetails?.storage})
                    </p>
                  </div>
                  {(priceApprovalOrder.tradeInDetails?.verification?.imeiNumber || priceApprovalOrder.tradeInDetails?.declaredImeiNumber) && (
                    <div>
                      <span className="text-gray-600">Member IMEI:</span>
                      <p className="font-mono font-medium text-gray-900">{priceApprovalOrder.tradeInDetails.declaredImeiNumber || 'Not provided'}</p>
                      {!priceApprovalOrder.tradeInDetails.declaredImeiNumber && <p className="mt-1 text-xs font-semibold text-amber-700">Executive-only IMEI verification requires admin review.</p>}
                      <span className="mt-2 block text-gray-600">Inspected IMEI:</span>
                      <p className="font-mono font-medium text-gray-900">{priceApprovalOrder.tradeInDetails.verification?.imeiNumber || 'Not inspected'}</p>
                      {priceApprovalOrder.tradeInDetails.verification?.imeiMatchesDeclared === false && (
                        <p className="mt-1 text-xs font-semibold text-amber-700">Mismatch · sending an offer requires explicit admin confirmation.</p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Price Lifecycle Comparison */}
              <div className="bg-blue-50 rounded-xl p-5 border-2 border-blue-200">
                <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                  Price Lifecycle
                </h3>
                <div className="space-y-3">
                  {/* Before Visit Price */}
                  <div className="bg-white rounded-lg p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-gray-700">Original Quoted Price</p>
                        <p className="text-xs text-gray-600 mt-1">Before executive visit</p>
                      </div>
                      <p className="text-2xl font-bold text-blue-600">
                        {formatTradeInMoney(getTradeInPrices(priceApprovalOrder).estimate)}
                      </p>
                    </div>
                  </div>

                  {/* After Visit Price */}
                  <div className="bg-orange-50 rounded-lg p-4 border-2 border-orange-300">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-orange-700 uppercase tracking-wide font-semibold">2. System calculated inspection value</p>
                        <p className="text-2xl font-bold text-orange-600 mt-1">
                          {formatTradeInMoney(priceApprovalOrder.valuation?.inspected)}
                        </p>
                        <p className="text-xs text-gray-600">Calculated using the saved questionnaire rules</p>
                        {priceApprovalOrder.tradeInDetails?.verification?.actualConditionNotes && (
                          <div className="mt-3">
                            <NotesCard
                              title="Executive Inspection Notes"
                              note={priceApprovalOrder.tradeInDetails.verification.actualConditionNotes}
                              timestamp={priceApprovalOrder.tradeInDetails.verification.verifiedAt}
                              containerClassName="bg-white border border-gray-200"
                            />
                          </div>
                        )}
                        {priceApprovalOrder.tradeInDetails?.priceApproval?.executiveNotes && (
                          <div className="mt-3">
                            <NotesCard
                              title="Executive note to admin"
                              note={priceApprovalOrder.tradeInDetails.priceApproval.executiveNotes}
                              source="👤 Executive"
                              containerClassName="bg-yellow-50 border border-yellow-100"
                            />
                          </div>
                        )}
                      </div>
                      <span className="text-2xl">🤝</span>
                    </div>
                  </div>

                  {priceApprovalOrder.valuation?.inspected != null && Number.isFinite(getTradeInPrices(priceApprovalOrder).estimate) && (() => {
                    const difference = priceApprovalOrder.valuation.inspected - getTradeInPrices(priceApprovalOrder).estimate;
                    return <p className={`text-center text-sm font-semibold ${difference < 0 ? 'text-red-700' : 'text-gray-700'}`}>
                      {difference === 0 ? 'No net price change' : `${difference > 0 ? 'Increased by' : 'Reduced by'} ${formatTradeInMoney(Math.abs(difference))}`}
                    </p>;
                  })()}
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 bg-gray-50 p-5">
                <h3 className="font-bold text-gray-900">Member and inspection condition</h3>
                <div className="mt-3 space-y-3">
                  {(priceApprovalOrder.tradeInDetails?.conditionRuleSnapshot || []).map((question) => {
                    const formatAnswer = (answers) => {
                      const raw = answers?.[question.key];
                      const selected = Array.isArray(raw) ? raw : raw ? [raw] : [];
                      return question.options.filter((option) => selected.includes(option.key)).map((option) => option.label).join(', ') || 'No saved answer';
                    };
                    return (
                      <div key={question.key} className="rounded-lg bg-white p-3">
                        <p className="text-sm font-semibold text-gray-900">{question.title}</p>
                        <p className="text-sm text-gray-600">Member: {formatAnswer(priceApprovalOrder.tradeInDetails?.rawAnswers)}</p>
                        <p className="text-sm text-gray-600">Inspection: {formatAnswer(priceApprovalOrder.tradeInDetails?.verification?.actualAnswers)}</p>
                      </div>
                    );
                  })}
                  {!(priceApprovalOrder.tradeInDetails?.conditionRuleSnapshot || []).length && (
                    <p className="text-sm text-gray-600">This legacy order has no saved questionnaire snapshot.</p>
                  )}
                </div>
              </div>

              {/* Final Approved Price Input */}
              <div className="bg-green-50 rounded-xl p-5 border-2 border-green-300">
                <label className="block text-sm font-bold text-gray-900 mb-3">
                  3. Offer to the member
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-4 text-2xl font-bold text-green-600">₹</span>
                  <input
                    type="number"
                    value={finalApprovedPrice}
                    onChange={(e) => setFinalApprovedPrice(normalizeRupeeInputValue(e.target.value))}
                    className="w-full border-2 border-green-300 rounded-xl pl-12 pr-4 py-3 text-2xl font-bold text-gray-900 focus:ring-2 focus:ring-green-500 focus:outline-none"
                  placeholder="Enter the offer amount"
                    min="500"
                    step="1"
                  />
                </div>
                <p className="text-xs text-gray-600 mt-2">
                  The member can accept or counter. An agreed amount still needs final admin approval.
                </p>
              </div>

              {/* Rejection Notes (Optional) */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Rejection Notes (Optional)
                </label>
                <textarea
                  value={rejectionNotes}
                  onChange={(e) => setRejectionNotes(e.target.value)}
                  rows={3}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-red-500 focus:outline-none"
                  placeholder="Only if rejecting - reason for rejection..."
                />
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3 pt-4 border-t border-gray-200">
                <button
                  onClick={() => handleApproveFinalPrice(false)}
                  disabled={approvingPrice}
                  className="flex-1 px-6 py-3 bg-red-500 text-white rounded-xl hover:bg-red-600 font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  ✗ Decline Offer & Keep in Review
                </button>
                <button
                  onClick={() => handleApproveFinalPrice(true)}
                  disabled={approvingPrice || !finalApprovedPrice}
                  className="flex-1 px-6 py-3 bg-green-500 text-white rounded-xl hover:bg-green-600 font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {approvingPrice ? 'Processing...' : '✓ Send Offer to Member'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancellation Request Modal - NEW: Admin approves/rejects customer cancellation requests */}
      {showCancellationModal && cancellationOrder && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-gradient-to-r from-yellow-500 to-red-600 p-6 rounded-t-2xl">
              <div className="flex items-center justify-between text-white">
                <div>
                  <h2 className="text-2xl font-bold">Cancellation Request Review</h2>
                  <p className="text-yellow-100 text-sm mt-1">
                    Customer has requested order cancellation
                  </p>
                </div>
                <button
                  aria-label="Close cancellation review"
                  onClick={() => {
                    setShowCancellationModal(false);
                    setCancellationOrder(null);
                    setCancellationRejectionNotes('');
                  }}
                  className="text-white hover:bg-white hover:bg-opacity-20 rounded-full p-2 transition-colors"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* Order Details */}
              <div className="bg-gray-50 rounded-xl p-4">
                <h3 className="font-semibold text-gray-900 mb-3">Order Information</h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-gray-600">Order ID:</span>
                    <p className="font-medium text-black">#{cancellationOrder._id.slice(-8).toUpperCase()}</p>
                  </div>
                  <div>
                    <span className="text-gray-600">Customer:</span>
                    <p className="font-medium text-gray-900">{cancellationOrder.tradeInDetails?.customerName}</p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-gray-600">Device:</span>
                    <p className="font-medium text-gray-900">
                      {cancellationOrder.tradeInDetails?.model} ({cancellationOrder.tradeInDetails?.storage})
                    </p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-gray-600">Quoted Price:</span>
                    <p className="font-bold text-emerald-600 text-lg">
                      ₹{(cancellationOrder.tradeInDetails?.calculatedPrice || 0).toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>

              {/* Cancellation Reason */}
              <div className="bg-yellow-50 rounded-xl p-5 border-2 border-yellow-300">
                <h3 className="font-semibold text-yellow-900 mb-3">❓ Reason for Cancellation</h3>
                <p className="text-gray-900 text-sm leading-relaxed">
                  {cancellationOrder.tradeInDetails?.cancellationRequest?.reason || 'No reason provided'}
                </p>
              </div>

              {/* Request status and underlying order status */}
              <div className="bg-blue-50 rounded-xl p-4">
                <h3 className="font-semibold text-gray-900 mb-2">Cancellation Request Status</h3>
                {!hasReviewableCancellationRequest(cancellationOrder) && (
                  <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">
                    This order is already closed or this request is no longer pending. Refresh the order list before taking action.
                  </p>
                )}
                <p className="text-sm text-gray-600">
                  <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-800">
                    {hasReviewableCancellationRequest(cancellationOrder) ? '⏳ Pending Admin Review' : '⚠️ Closed or already reviewed'}
                  </span>
                </p>
                <p className="text-sm text-gray-700 mt-3">
                  Order status: <span className="font-semibold">{(cancellationOrder.status || 'unknown').replaceAll('-', ' ').toUpperCase()}</span>
                </p>
                <p className="text-xs text-gray-600 mt-1">
                  {hasReviewableCancellationRequest(cancellationOrder)
                    ? 'The order changes to CANCELLED only after you approve this request.'
                    : 'This order is already closed. No cancellation decision can be applied.'}
                </p>
                <p className="text-xs text-gray-500 mt-2">
                  Requested on: {new Date(cancellationOrder.tradeInDetails?.cancellationRequest?.requestedAt).toLocaleString('en-IN')}
                </p>
              </div>

              {/* Rejection Reason (if rejecting) */}
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  📝 Rejection Reason (if rejecting)
                </label>
                <textarea
                  value={cancellationRejectionNotes}
                  onChange={(e) => setCancellationRejectionNotes(e.target.value)}
                  rows={4}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-red-500 focus:outline-none"
                  placeholder="Explain why you're rejecting this cancellation request. This will be sent to the customer."
                />
              </div>

              {/* Decision Buttons */}
              <div className="bg-gray-50 rounded-xl p-4">
                <p className="text-sm text-gray-600 mb-4">Choose an action:</p>
                <div className="flex gap-3">
                  <button
                    onClick={handleApproveCancellation}
                    disabled={processingCancellation || !hasReviewableCancellationRequest(cancellationOrder)}
                    className="flex-1 px-6 py-3 bg-red-500 text-white rounded-xl hover:bg-red-600 font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                  >
                    {processingCancellation ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-r-transparent rounded-full animate-spin"></div>
                        Processing...
                      </>
                    ) : (
                      <>
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        Approve Cancellation
                      </>
                    )}
                  </button>
                  <button
                    onClick={handleRejectCancellation}
                    disabled={processingCancellation || !hasReviewableCancellationRequest(cancellationOrder) || !cancellationRejectionNotes.trim()}
                    className="flex-1 px-6 py-3 bg-blue-500 text-white rounded-xl hover:bg-blue-600 font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                  >
                    {processingCancellation ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-r-transparent rounded-full animate-spin"></div>
                        Processing...
                      </>
                    ) : (
                      <>
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                        Reject Cancellation
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Info Box */}
              <div className="bg-blue-50 border-l-4 border-blue-500 p-4 rounded text-sm text-blue-700">
                <p className="font-semibold mb-1">ℹ️ Approval:</p>
                <p>Order will be marked as CANCELLED and customer will receive a confirmation email.</p>
              </div>

              <div className="bg-blue-50 border-l-4 border-blue-500 p-4 rounded text-sm text-blue-700">
                <p className="font-semibold mb-1">ℹ️ Rejection:</p>
                <p>Order will remain active and customer will be notified of your decision with the reason you provided.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Customer Cancel Feedback Modal (status = cancelled-by-customer) */}
      {showCustomerCancelFeedbackModal && customerCancelFeedbackOrder && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-gradient-to-r from-red-600 to-red-500 p-6 rounded-t-2xl">
              <div className="flex items-center justify-between text-white">
                <div>
                  <h2 className="text-2xl font-bold">Cancelled by Customer</h2>
                  <p className="text-red-100 text-sm mt-1">
                    Customer feedback captured from dashboard
                  </p>
                </div>
                <button
                  onClick={() => {
                    setShowCustomerCancelFeedbackModal(false);
                    setCustomerCancelFeedbackOrder(null);
                  }}
                  className="text-white hover:bg-white hover:bg-opacity-20 rounded-full p-2 transition-colors"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              <div className="bg-gray-50 rounded-xl p-4">
                <h3 className="font-semibold text-gray-900 mb-3">Order Information</h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-gray-600">Order ID:</span>
                    <p className="font-medium text-black">#{customerCancelFeedbackOrder._id.slice(-8).toUpperCase()}</p>
                  </div>
                  <div>
                    <span className="text-gray-600">Customer:</span>
                    <p className="font-medium text-black">{customerCancelFeedbackOrder.tradeInDetails?.customerName}</p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-gray-600">Device:</span>
                    <p className="font-medium text-gray-900">
                      {customerCancelFeedbackOrder.tradeInDetails?.model} ({customerCancelFeedbackOrder.tradeInDetails?.storage})
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-red-50 rounded-xl p-5 border-2 border-red-200">
                <h3 className="font-semibold text-red-900 mb-3">📝 Customer Feedback</h3>
                <p className="text-black text-sm leading-relaxed whitespace-pre-wrap">
                  {customerCancelFeedbackOrder.tradeInDetails?.cancellationRequest?.feedback?.text ||
                    customerCancelFeedbackOrder.tradeInDetails?.cancellationRequest?.reason ||
                    'No feedback found'}
                </p>
                {customerCancelFeedbackOrder.tradeInDetails?.cancellationRequest?.feedback?.submittedAt && (
                  <p className="text-xs text-gray-600 mt-3">
                    Submitted at:{' '}
                    {new Date(customerCancelFeedbackOrder.tradeInDetails.cancellationRequest.feedback.submittedAt).toLocaleString('en-IN')}
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => {
                    setShowCustomerCancelFeedbackModal(false);
                    setCustomerCancelFeedbackOrder(null);
                  }}
                  className="px-6 py-3 bg-gray-900 text-white rounded-xl hover:bg-gray-800 font-semibold transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPage;
