import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { getUser } from '../api/client';
import { 
  getAllOrders, 
  getAllExecutives, 
  updateOrderStatus, 
  addExecutive, 
  updateExecutive, 
  deleteExecutive, 
  assignTask,
  getAdminSettings,
  toggleDailySummary,
  sendTestSummary,
  approveFinalPrice,
  approveCancellationRequest,
  rejectCancellationRequest,
  updateSellQuestionOption,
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
import { fetchSellQuestions } from '../api/sell';
import Button from '../components/Button';
import DelayedLoadingSpinner from '../components/DelayedLoadingSpinner';
import NotesCard from '../components/NotesCard';
import AdminPhoneInventory from '../components/AdminPhoneInventory';

const AdminPage = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  
  const [orders, setOrders] = useState([]);
  const [executives, setExecutives] = useState([]);
  const [sellDevices, setSellDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('orders'); // 'orders', 'executives', or 'sell-devices'
  const [error, setError] = useState('');
  const [loadTimeout, setLoadTimeout] = useState(false);
  const [searchOrderId, setSearchOrderId] = useState('');
  
  // Email notification state
  const [emailSettings, setEmailSettings] = useState({
    dailySummary: false,
    lastSummaryDate: null
  });
  const [sendingTest, setSendingTest] = useState(false);
  
  // Add Executive Modal State
  const [showAddExecutive, setShowAddExecutive] = useState(false);
  const [newExecName, setNewExecName] = useState('');
  const [newExecPhone, setNewExecPhone] = useState('');
  const [newExecEmail, setNewExecEmail] = useState('');
  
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
  const [taskType, setTaskType] = useState('pickup');
  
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
  const [deviceForm, setDeviceForm] = useState({
    model: '',
    displayName: '',
    slug: '',
    tagline: '',
    sortOrder: 0,
    coverImage: ''
  });
  const [variants, setVariants] = useState([]);
  const [selectedStorage, setSelectedStorage] = useState('');
  const [variantPrice, setVariantPrice] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [deviceAgeQuestion, setDeviceAgeQuestion] = useState(null);
  const [deviceAgeDrafts, setDeviceAgeDrafts] = useState({});
  const [savingDeviceAgeKey, setSavingDeviceAgeKey] = useState('');
  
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
    const initializePage = async () => {
      console.log('🚀 AdminPage: useEffect triggered');
      const currentUser = getUser();
      console.log('👤 AdminPage: Current user:', currentUser);
      if (!currentUser || currentUser.role !== 'admin') {
        console.log('⚠️ AdminPage: Unauthorized access, redirecting to dashboard');
        navigate('/dashboard');
        return;
      }
      console.log('✅ AdminPage: User authorized, setting user state');
      setUser(currentUser);
      await loadData();
    };
    
    // Set a timeout to show error if loading takes too long
    const timeoutId = setTimeout(() => {
      console.log('⏰ AdminPage: Load timeout triggered');
      setLoadTimeout(true);
    }, 15000); // 15 seconds
    
    initializePage().finally(() => clearTimeout(timeoutId));
    
    return () => clearTimeout(timeoutId);
  }, [navigate]);

  useEffect(() => {
    loadDeviceAgeQuestion();
  }, []);

  const loadData = async () => {
    console.log('🔄 AdminPage: Starting to load data...');
    setLoading(true);
    setError('');
    try {
      console.log('📡 AdminPage: Fetching orders, executives, sell devices, and settings...');
      const [ordersData, executivesData, sellDevicesData, settingsData] = await Promise.all([
        getAllOrders(),
        getAllExecutives(),
        getAllSellDevices(),
        getAdminSettings()
      ]);
      console.log('✅ AdminPage: Data loaded successfully', {
        orders: ordersData.orders?.length || 0,
        executives: executivesData.executives?.length || 0,
        sellDevices: sellDevicesData.devices?.length || 0,
        settings: settingsData.settings
      });
      setOrders(ordersData.orders || []);
      setExecutives(executivesData.executives || []);
      setSellDevices(sellDevicesData.devices || []);
      setEmailSettings(settingsData.settings?.emailNotifications || {
        dailySummary: false,
        lastSummaryDate: null
      });
    } catch (err) {
      console.error('❌ AdminPage: Failed to load admin data:', err);
      console.error('Error details:', {
        message: err.message,
        response: err.response?.data,
        status: err.response?.status
      });
      setError(err.response?.data?.message || err.message || 'Failed to load data');
    } finally {
      console.log('🏁 AdminPage: Loading complete');
      setLoading(false);
    }
  };

  const refreshSellDevices = async () => {
    try {
      const response = await getAllSellDevices();
      setSellDevices(response.devices || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not refresh sell device stock');
    }
  };

  useEffect(() => {
    if (activeTab !== 'sell-devices') return undefined;
    refreshSellDevices();
    const intervalId = window.setInterval(refreshSellDevices, 20000);
    window.addEventListener('focus', refreshSellDevices);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshSellDevices);
    };
  }, [activeTab]);

  const loadDeviceAgeQuestion = async () => {
    try {
      const response = await fetchSellQuestions();
      const question = response?.questions?.find((q) => q.key === 'device-age');
      if (question) {
        setDeviceAgeQuestion(question);
        const drafts = {};
        question.options?.forEach((option) => {
          drafts[option.key] = option.penaltyValue ?? 0;
        });
        setDeviceAgeDrafts(drafts);
      } else {
        setDeviceAgeQuestion(false);
        setDeviceAgeDrafts({});
      }
    } catch (err) {
      console.error('❌ Failed to load device age question:', err);
      setDeviceAgeQuestion(false);
      setDeviceAgeDrafts({});
    }
  };

  // Calculate statistics
  const stats = {
    total: orders.length,
    pending: orders.filter(o => o.status === 'pending').length,
    assigned: orders.filter(o => o.status === 'assigned').length,
    pickedUp: orders.filter(o => o.status === 'picked-up').length,
    inVerification: orders.filter(o => o.status === 'in-verification').length,
    awaitingApproval: orders.filter(o => o.status === 'awaiting-customer-approval').length,
    completed: orders.filter(o => o.status === 'completed').length,
    delivered: orders.filter(o => o.status === 'delivered').length,
    cancelled: orders.filter(o => ['cancelled', 'cancelled-by-customer'].includes(o.status)).length,
    sell: orders.filter(o => o.isTradeIn).length,
    purchase: orders.filter(o => !o.isTradeIn).length,
    unassigned: orders.filter(o => !o.executiveId).length
  };

  // Filter orders based on search
  const filteredOrders = searchOrderId.trim() === ''
    ? orders
    : orders.filter(order =>
        order._id.slice(-8).toUpperCase().includes(searchOrderId.toUpperCase())
      );

  const handleStatusChange = async (orderId, newStatus) => {
    try {
      await updateOrderStatus(orderId, newStatus);
      await loadData();
      alert('✅ Order status updated successfully');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update status');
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
      alert('✅ Executive added successfully');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add executive');
    }
  };

  const handleAssignExecutive = async (e) => {
    e.preventDefault();
    try {
      await assignTask({
        orderId: selectedOrder._id,
        executiveId: selectedExecutive,
        taskType
      });
      setShowAssignModal(false);
      setSelectedOrder(null);
      setSelectedExecutive('');
      await loadData();
      alert('✅ Executive assigned successfully');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to assign executive');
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
      alert('✅ Executive updated successfully');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update executive');
    }
  };

  const handleDeleteExecutive = async (executive) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete ${executive.name || executive.phoneNumber}? This action cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await deleteExecutive(executive._id);
      await loadData();
      alert('✅ Executive deleted successfully');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete executive');
    }
  };

  const handleToggleDailySummary = async () => {
    try {
      const newValue = !emailSettings.dailySummary;
      const response = await toggleDailySummary(newValue);
      setEmailSettings(response.settings.emailNotifications);
      alert(response.message);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update email settings');
    }
  };

  const handleSendTestSummary = async () => {
    setSendingTest(true);
    try {
      await sendTestSummary();
      alert('✅ Test email sent successfully! Check your inbox.');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to send test email');
    } finally {
      setSendingTest(false);
    }
  };

  const handleDeviceAgeValueChange = (optionKey, value) => {
    setDeviceAgeDrafts((prev) => ({
      ...prev,
      [optionKey]: value,
    }));
  };

  const handleDeviceAgeSave = async (optionKey) => {
    if (!deviceAgeQuestion || !deviceAgeQuestion.options) return;
    const targetOption = deviceAgeQuestion.options.find((option) => option.key === optionKey);
    if (!targetOption) return;

    const parsedValue = Number(deviceAgeDrafts[optionKey]);
    if (!Number.isFinite(parsedValue) || parsedValue < 0) {
      alert('Please enter a valid deduction value');
      return;
    }

    try {
      setSavingDeviceAgeKey(optionKey);
      await updateSellQuestionOption(deviceAgeQuestion._id, optionKey, {
        penaltyType: targetOption.penaltyType || 'flat',
        penaltyValue: parsedValue,
      });
      await loadDeviceAgeQuestion();
      alert('✅ Device age deduction updated');
    } catch (err) {
      console.error('❌ Failed to update device age deduction:', err);
      alert(err.response?.data?.message || 'Failed to update deduction');
    } finally {
      setSavingDeviceAgeKey('');
    }
  };

  // NEW: Handle price approval (admin approves/rejects final negotiated price)
  const handleApproveFinalPrice = async (approved) => {
    if (!priceApprovalOrder) return;

    const normalizedFinalPrice = approved ? normalizeRupeeInputValue(finalApprovedPrice) : '';

    if (approved && normalizedFinalPrice === '') {
      alert('Please enter the final approved price');
      return;
    }

    if (approved && normalizedFinalPrice < 500) {
      alert('Final price must be at least ₹500');
      return;
    }

    const confirmMessage = approved
      ? `Approve final price of ₹${normalizedFinalPrice.toLocaleString()}? Customer will be notified.`
      : 'Decline this negotiated price? Order will stay in verification.';

    if (!confirm(confirmMessage)) return;

    try {
      setApprovingPrice(true);
      await approveFinalPrice({
        orderId: priceApprovalOrder._id,
        approved,
        finalApprovedPrice: approved ? normalizedFinalPrice : undefined,
        rejectionNotes: !approved ? rejectionNotes : undefined
      });

      alert(approved ? '✅ Price approved! Customer notified.' : '⚠️ Price declined. Order remains under verification.');
      setShowPriceApprovalModal(false);
      setPriceApprovalOrder(null);
      setFinalApprovedPrice('');
      setRejectionNotes('');
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to process price approval');
    } finally {
      setApprovingPrice(false);
    }
  };

  // NEW: Handle cancellation request approval
  const handleApproveCancellation = async () => {
    if (!cancellationOrder) return;

    if (!confirm('Approve this cancellation request? Order will be marked as cancelled.')) return;

    try {
      setProcessingCancellation(true);
      await approveCancellationRequest(cancellationOrder._id);
      alert('✅ Cancellation approved. Customer has been notified.');
      setShowCancellationModal(false);
      setCancellationOrder(null);
      setCancellationRejectionNotes('');
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to approve cancellation');
    } finally {
      setProcessingCancellation(false);
    }
  };

  // NEW: Handle cancellation request rejection
  const handleRejectCancellation = async () => {
    if (!cancellationOrder) return;

    if (!cancellationRejectionNotes.trim()) {
      alert('Please provide a reason for rejection');
      return;
    }

    if (!confirm('Reject this cancellation request? Order will remain active.')) return;

    try {
      setProcessingCancellation(true);
      await rejectCancellationRequest(cancellationOrder._id, cancellationRejectionNotes);
      alert('✅ Cancellation rejected. Customer has been notified.');
      setShowCancellationModal(false);
      setCancellationOrder(null);
      setCancellationRejectionNotes('');
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to reject cancellation');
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
      completed: 'bg-green-100 text-green-800',
      delivered: 'bg-green-100 text-green-800',
      cancelled: 'bg-red-100 text-red-800',
      'cancelled-by-customer': 'bg-red-100 text-red-800'
    };
    return (
      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${styles[status] || 'bg-gray-100 text-gray-800'}`}>
        {status.replace('-', ' ').toUpperCase()}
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
              onClick={() => window.location.reload()}
              className="text-sm text-yellow-700 hover:text-yellow-900 font-semibold underline"
            >
              Click here to refresh the page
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
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="container mx-auto px-6 py-6">
          <div className="flex items-center justify-between">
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

        <div className="container mx-auto px-6 mt-6">
          <div className="bg-white border border-emerald-100 rounded-2xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-sm">
            <div>
              <p className="text-sm uppercase tracking-[0.4em] text-emerald-500">Sell phone pricing</p>
              <h2 className="text-2xl font-bold text-gray-900 mt-1">Control refurbished prices & deductions</h2>
              <p className="text-gray-600 text-sm mt-1">Open the Cashify-style console to tweak variant pricing and questionnaire cost cutting.</p>
            </div>
            <Button
              type="button"
              className="bg-emerald-500 hover:bg-emerald-600"
              onClick={() => navigate('/admin/sell-pricing')}
            >
              Manage Sell Pricing →
            </Button>
          </div>
        </div>

      {error && (
        <div className="container mx-auto px-6 mt-4">
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-600">
            {error}
          </div>
        </div>
      )}

      {/* Email Notification Settings */}
      <div className="container mx-auto px-6 pt-8">
        <div className="bg-gradient-to-r from-purple-500 to-indigo-600 rounded-xl shadow-lg p-6 text-white">
          <div className="flex items-center justify-between">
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
                disabled={sendingTest}
                className="px-4 py-2 bg-white text-purple-600 rounded-lg font-semibold hover:bg-purple-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
              >
                {sendingTest ? 'Sending...' : '📧 Send Test Email'}
              </button>
              <button
                onClick={handleToggleDailySummary}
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
                {emailSettings.dailySummary ? 'ENABLED' : 'DISABLED'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="container mx-auto px-6 py-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 mb-1">Total Orders</p>
                <p className="text-3xl font-bold text-gray-900">{stats.total}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {stats.sell} sell, {stats.purchase} purchase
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
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 mb-1">Pending</p>
                <p className="text-3xl font-bold text-yellow-600">{stats.pending}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {stats.unassigned} unassigned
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
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 mb-1">Completed</p>
                <p className="text-3xl font-bold text-green-600">{stats.delivered}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {stats.cancelled} cancelled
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
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 mb-1">Executives</p>
                <p className="text-3xl font-bold text-purple-600">{executives.length}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {stats.assigned} assigned orders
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
        <div className="flex gap-2 mb-6">
          <button
            onClick={() => setActiveTab('orders')}
            className={`px-6 py-3 rounded-lg font-semibold transition-colors ${
              activeTab === 'orders'
                ? 'bg-emerald-500 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100'
            }`}
          >
            Orders Management
          </button>
          <button
            onClick={() => setActiveTab('executives')}
            className={`px-6 py-3 rounded-lg font-semibold transition-colors ${
              activeTab === 'executives'
                ? 'bg-emerald-500 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100'
            }`}
          >
            Executives Management
          </button>
          <button
            onClick={() => setActiveTab('sell-devices')}
            className={`px-6 py-3 rounded-lg font-semibold transition-colors ${
              activeTab === 'sell-devices'
                ? 'bg-emerald-500 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100'
            }`}
          >
            Sell Devices Management
          </button>
          <button
            onClick={() => setActiveTab('buy-inventory')}
            className={`px-6 py-3 rounded-lg font-semibold transition-colors ${
              activeTab === 'buy-inventory'
                ? 'bg-emerald-500 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100'
            }`}
          >
            Buy Inventory Management
          </button>
        </div>

        {/* Orders Tab */}
        {activeTab === 'orders' && (
          <>
            {stats.total === 0 ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12">
                <div className="text-center">
                  <div className="inline-flex items-center justify-center w-20 h-20 bg-gray-100 rounded-full mb-4">
                    <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-bold text-gray-900 mb-2">No Orders Yet</h3>
                  <p className="text-gray-600 mb-6">
                    There are currently no orders in the system. Orders will appear here once customers start placing them.
                  </p>
                  <div className="flex items-center justify-center gap-4">
                    <div className="flex items-center gap-2 text-sm text-gray-500">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      <span>Orders update in real-time</span>
                    </div>
                    <button 
                      onClick={loadData}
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
                      className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900"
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
                    <table className="w-full">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Order ID</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Customer</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Type</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">IMEI</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Original Price</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Deducted Price</th>
                          <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Negotiated Price</th>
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
                        {order.isTradeIn ? (
                          <span className="text-sm">
                            <span className="font-semibold text-emerald-600">Sell</span>
                            <br />
                            <span className="text-xs text-gray-500">
                              {order.tradeInDetails?.model}
                            </span>
                          </span>
                        ) : (
                          <div className="text-sm">
                            <span className="font-semibold text-blue-600">Purchase</span>
                            <br />
                            <span className="text-xs text-gray-500">
                              {order.phoneId?.model || 'Phone'}
                            </span>
                          </div>
                        )}
                      </td>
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
                              ₹{(order.tradeInDetails.calculatedPrice || order.tradeInDetails.approxPrice || 0).toLocaleString()}
                            </button>
                            <span className="text-xs text-gray-500 block">Before Visit</span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400 italic">N/A</span>
                        )}
                      </td>
                      {/* Deducted Price Column */}
                      <td className="px-6 py-4">
                        {order.isTradeIn && order.tradeInDetails?.verification?.revisedPrice !== undefined ? (
                          <div className="text-sm">
                            <p className="font-semibold text-gray-900">
                              ₹{order.tradeInDetails.verification.revisedPrice.toLocaleString()}
                            </p>
                            <p className="text-xs text-gray-500">System Calculated</p>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400 italic">
                            {order.isTradeIn ? 'Pending Visit' : 'N/A'}
                          </span>
                        )}
                      </td>
                      
                      {/* Negotiated Price Column */}
                      <td className="px-6 py-4">
                        {order.isTradeIn && order.tradeInDetails?.priceApproval?.afterVisitPrice ? (
                          <div className="text-sm">
                            <button
                              onClick={() => {
                                setPriceModalOrder(order);
                                setShowPriceModal(true);
                              }}
                              className="font-semibold text-emerald-600 hover:text-emerald-700 underline cursor-pointer"
                            >
                              ₹{order.tradeInDetails.priceApproval.afterVisitPrice.toLocaleString()}
                            </button>
                            <p className="text-xs text-gray-500">Executive Negotiated</p>
                            
                            {/* Show price approval status and button */}
                            <div className="mt-2">
                                {order.tradeInDetails.priceApproval.approvalStatus === 'pending' ? (
                                <button
                                  onClick={() => {
                                    setPriceApprovalOrder(order);
                                      setFinalApprovedPrice(
                                        normalizeRupeeInputValue(order.tradeInDetails.priceApproval.afterVisitPrice)
                                      );
                                    setShowPriceApprovalModal(true);
                                  }}
                                  className="px-3 py-1 bg-orange-500 text-white rounded-md text-xs font-semibold hover:bg-orange-600"
                                >
                                  ⚠️ Approve Price
                                </button>
                              ) : order.tradeInDetails.priceApproval.approvalStatus === 'approved' ? (
                                <span className="px-2 py-1 bg-green-100 text-green-700 rounded-md text-xs font-semibold">
                                  ✓ Approved: ₹{order.tradeInDetails.priceApproval.finalApprovedPrice?.toLocaleString()}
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
                      </td>
                      <td className="px-6 py-4">
                        {order.executiveId ? (
                          <div>
                            <p className="text-sm font-medium text-gray-900">
                              {order.executiveId.name || 'Executive'}
                            </p>
                            <p className="text-xs text-gray-500">
                              {order.executiveId.phoneNumber}
                            </p>
                            <button
                              onClick={() => {
                                setSelectedOrder(order);
                                setShowAssignModal(true);
                              }}
                              className="text-xs text-blue-600 hover:text-blue-700 font-medium mt-1"
                            >
                              Change
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setSelectedOrder(order);
                              setShowAssignModal(true);
                            }}
                            className="text-sm text-emerald-600 hover:text-emerald-700 font-medium"
                          >
                            + Assign Executive
                          </button>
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
                                  alert('Failed to load ID document');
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
                        {order.tradeInDetails?.cancellationRequest?.status === 'requested' ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                              ⚠️ Cancellation Request
                            </span>
                            <button
                              onClick={() => {
                                setCancellationOrder(order);
                                setShowCancellationModal(true);
                              }}
                              className="text-xs text-yellow-600 hover:text-yellow-700 font-medium underline"
                            >
                              Review
                            </button>
                          </div>
                        ) : order.status === 'cancelled-by-customer' ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800">
                              ✖ Cancelled by Customer
                            </span>
                            <button
                              onClick={() => {
                                setCustomerCancelFeedbackOrder(order);
                                setShowCustomerCancelFeedbackModal(true);
                              }}
                              className="text-xs text-red-600 hover:text-red-700 font-medium underline"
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
                        <select
                          value={order.status}
                          onChange={(e) => handleStatusChange(order._id, e.target.value)}
                          className="text-sm text-gray-900 border border-gray-300 rounded-lg px-3 py-1 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        >
                          <option value="pending">Pending</option>
                          <option value="assigned">Assigned</option>
                          <option value="picked-up">Picked Up</option>
                          <option value="in-verification">In Verification</option>
                          <option value="awaiting-customer-approval">Awaiting Approval</option>
                          <option value="completed">Completed</option>
                          <option value="delivered">Delivered</option>
                          <option value="cancelled">Cancelled</option>
                          <option value="cancelled-by-customer">Cancelled by Customer</option>
                        </select>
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
                  <table className="w-full">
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
                        const activeOrders = orders.filter(o => 
                          o.executiveId?._id === exec._id && 
                          !['delivered', 'cancelled'].includes(o.status)
                        ).length;
                        return (
                          <tr key={exec._id} className="hover:bg-gray-50">
                            <td className="px-6 py-4 text-sm font-medium text-gray-900">
                              {exec.name || 'N/A'}
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                              {exec.phoneNumber || 'N/A'}
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                              {exec.email || 'N/A'}
                            </td>
                            <td className="px-6 py-4">
                              <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-semibold">
                                {activeOrders} active
                              </span>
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

      {/* Sell Devices Tab */}
      {activeTab === 'sell-devices' && (
        <div>
          <div className="flex justify-between items-center mb-4 px-4">
            <h2 className="text-2xl font-bold text-gray-900">Sell Devices Management</h2>
            <div className="flex gap-3">
              <Button
                onClick={refreshSellDevices}
                className="bg-blue-500 hover:bg-blue-600"
              >
                🔄 Refresh Live Counts
              </Button>
              <Button
                onClick={() => setShowAddDevice(true)}
                className="bg-emerald-500 hover:bg-emerald-600"
              >
                + Add Trade-in Model
              </Button>
            </div>
          </div>
          <p className="mx-4 mb-4 text-sm text-gray-600">
            Live trade-in order counts and resale stock from Buy Inventory. Add, edit, or remove refurbished resale units in Buy Inventory; trade-in catalog actions below affect eligibility and quote models only.
          </p>
          <div className="px-4 mb-6">
            <div className="rounded-3xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-6 shadow-sm">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="text-sm uppercase tracking-[0.4em] text-amber-500">Device age penalties</p>
                  <h3 className="text-2xl font-bold text-gray-900 mt-1">Control depreciation cuts</h3>
                  <p className="text-sm text-amber-900/80 mt-1">
                    Change how much value we deduct for each age bucket. Updates flow directly into order calculations.
                  </p>
                </div>
                <div className="flex gap-3">
                  <Button
                    type="button"
                    className="bg-white/80 text-amber-700 border border-amber-200 hover:bg-white"
                    onClick={loadDeviceAgeQuestion}
                  >
                    Refresh values
                  </Button>
                  <Button
                    type="button"
                    className="bg-emerald-500 hover:bg-emerald-600"
                    onClick={() => navigate('/admin/sell-pricing')}
                  >
                    Full pricing console
                  </Button>
                </div>
              </div>
              <div className="mt-6">
                {deviceAgeQuestion === null ? (
                  <p className="text-sm text-amber-800">Loading current device age deductions...</p>
                ) : deviceAgeQuestion === false ? (
                  <p className="text-sm text-red-700">Unable to load the device age question. Try refreshing the values.</p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-3">
                    {deviceAgeQuestion.options?.map((option) => {
                      const value = deviceAgeDrafts[option.key] ?? option.penaltyValue ?? 0;
                      const isPercent = (option.penaltyType || 'flat') === 'percent';
                      return (
                        <div key={option.key} className="bg-white border border-amber-100 rounded-2xl p-5 shadow-sm">
                          <p className="text-sm font-semibold text-gray-900">{option.label}</p>
                          {option.description && (
                            <p className="text-xs text-gray-500 mt-1">{option.description}</p>
                          )}
                          <p className="text-xs text-amber-700 mt-3">
                            {isPercent ? 'Percentage of base price' : 'Flat rupee deduction'}
                          </p>
                          <div className="flex items-end gap-3 mt-4">
                            <div className="flex-1">
                              <label className="text-xs text-gray-500 uppercase tracking-wide">Penalty value</label>
                              <div className="relative mt-1">
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={value}
                                  onChange={(e) => handleDeviceAgeValueChange(option.key, e.target.value)}
                                  className="w-full border border-amber-200 rounded-2xl px-4 py-2 pr-10 text-gray-900"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">
                                  {isPercent ? '%' : '₹'}
                                </span>
                              </div>
                            </div>
                            <Button
                              type="button"
                              disabled={savingDeviceAgeKey === option.key}
                              className="bg-amber-500 hover:bg-amber-600"
                              onClick={() => handleDeviceAgeSave(option.key)}
                            >
                              {savingDeviceAgeKey === option.key ? 'Saving...' : 'Save'}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
          {sellDevices.length === 0 ? (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12">
              <div className="text-center">
                <div className="inline-flex items-center justify-center w-20 h-20 bg-gray-100 rounded-full mb-4">
                  <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">No Devices</h3>
                <p className="text-gray-600 mb-6">Start by adding iPhone models to your catalog</p>
                <Button
                  onClick={() => setShowAddDevice(true)}
                  className="bg-emerald-500 hover:bg-emerald-600"
                >
                  + Add Your First Device
                </Button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mx-4">
              <div className="overflow-x-auto p-4">
                <table className="w-full border-collapse">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900 border-r border-gray-200">Image</th>
                      <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900 border-r border-gray-200">Model</th>
                      <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900 border-r border-gray-200">Display Name</th>
                      <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900 border-r border-gray-200">Variants</th>
                      <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900 border-r border-gray-200">Trade-in Orders</th>
                      <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900 border-r border-gray-200">Buy Page Stock</th>
                      <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900 border-r border-gray-200">Completed Trade-ins</th>
                      <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900 border-r border-gray-200">Sort Order</th>
                      <th className="text-left px-6 py-4 text-sm font-semibold text-gray-900">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {sellDevices.map((device) => (
                      <tr key={device._id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 border-r border-gray-200">
                          {device.haveImage ? (
                            <div className="relative group">
                              <img
                                src={device.coverImage}
                                alt={device.displayName}
                                className="w-12 h-16 object-contain rounded"
                                onError={(e) => {
                                  e.target.src = `https://via.placeholder.com/48x64/3B82F6/FFFFFF?text=${device.model.charAt(0)}`;
                                }}
                              />
                              <span className="absolute top-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full" 
                                    title="Image available"></span>
                            </div>
                          ) : (
                            <div className="relative group">
                              <div className="w-12 h-16 bg-gray-100 rounded flex items-center justify-center">
                                <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                </svg>
                              </div>
                              <span className="absolute top-0 right-0 w-3 h-3 bg-red-500 border-2 border-white rounded-full" 
                                    title="No image"></span>
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-4 border-r border-gray-200">
                          <span className="text-sm font-mono text-gray-900">{device.model}</span>
                        </td>
                        <td className="px-6 py-4 border-r border-gray-200">
                          <span className="text-sm font-medium text-gray-900">{device.displayName}</span>
                          {device.tagline && (
                            <p className="text-xs text-gray-500 mt-1">{device.tagline}</p>
                          )}
                        </td>
                        <td className="px-6 py-4 border-r border-gray-200">
                          <span className="text-sm text-gray-700">{device.variants?.length || 0} options</span>
                        </td>
                        <td className="px-6 py-4 border-r border-gray-200">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                            {device.tradeInOrderCount || 0}
                          </span>
                        </td>
                        <td className="px-6 py-4 border-r border-gray-200">
                          <span className="block text-sm font-medium text-gray-900">
                            {device.inventory?.availableUnits || 0} / {device.inventory?.totalUnits || 0} available
                          </span>
                          <span className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${device.inventory?.isAvailable ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                            {device.inventory?.isAvailable ? 'In stock' : device.inventory?.totalUnits ? 'Out of stock' : device.inventory?.procuredUnits ? 'Hidden from Buy page' : 'Not in Buy Inventory'}
                          </span>
                          {device.inventory?.hiddenUnits > 0 && (
                            <p className="mt-1 text-xs text-gray-500">{device.inventory.hiddenUnits} hidden listing(s)</p>
                          )}
                          {device.inventory?.variants?.length > 0 && (
                            <p className="mt-1 text-xs text-gray-500">
                              {device.inventory.variants.map((variant) => `${variant.storageLabel}: ${variant.inventory?.availableUnits || 0}/${variant.inventory?.totalUnits || 0}`).join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="px-6 py-4 border-r border-gray-200">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                            {device.soldCount || 0}
                          </span>
                        </td>
                        <td className="px-6 py-4 border-r border-gray-200">
                          <span className="text-sm text-gray-700">{device.sortOrder || 0}</span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex gap-2">
                            {device.hasSellCatalogEntry ? <>
                            <button
                              onClick={() => {
                                setEditDevice(device);
                                setDeviceForm({
                                  model: device.model,
                                  displayName: device.displayName,
                                  slug: device.slug,
                                  tagline: device.tagline || '',
                                  sortOrder: device.sortOrder || 0,
                                  coverImage: device.coverImage || ''
                                });
                                setVariants(device.variants || []);
                                setImagePreview(device.coverImage || '');
                                setShowEditDevice(true);
                              }}
                              className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                            >
                              Edit trade-in
                            </button>
                            <button
                              onClick={async () => {
                                if (window.confirm(`Delete ${device.displayName}? This cannot be undone.`)) {
                                  try {
                                    await deleteSellDevice(device._id);
                                    await loadData();
                                  } catch (error) {
                                    console.error('Failed to delete device:', error);
                                    alert('Failed to delete device');
                                  }
                                }
                              }}
                              className="text-red-600 hover:text-red-800 text-sm font-medium"
                            >
                              Remove trade-in
                            </button>
                            </> : (
                              <button
                                onClick={() => setActiveTab('buy-inventory')}
                                className="text-emerald-700 hover:text-emerald-900 text-sm font-medium"
                              >
                                Manage in Buy Inventory
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'buy-inventory' && <AdminPhoneInventory />}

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
                  onChange={(e) => setNewExecPhone(e.target.value)}
                  required
                  placeholder="1234567890"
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
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">Select Executive</label>
                <select
                  className="w-full px-4 py-2 text-gray-900 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  value={selectedExecutive}
                  onChange={(e) => setSelectedExecutive(e.target.value)}
                  required
                >
                  <option value="">Choose an executive</option>
                  {executives.map((exec) => (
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
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value)}
                >
                  <option value="pickup">Pickup</option>
                  <option value="delivery">Delivery</option>
                </select>
              </div>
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
                <Button type="submit" className="flex-1 bg-emerald-500 hover:bg-emerald-600">
                  Assign
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Price Deduction Modal */}
      {showPriceModal && priceModalOrder && priceModalOrder.isTradeIn && priceModalOrder.tradeInDetails?.verification && (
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
                  <p className="font-medium text-gray-900 font-mono">{priceModalOrder.tradeInDetails.verification.imeiNumber}</p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {/* Original Price */}
              <div className="flex items-center justify-between p-4 bg-blue-50 rounded-lg border border-blue-200">
                <div>
                  <p className="text-sm font-semibold text-gray-700">Original Quoted Price</p>
                  <p className="text-xs text-gray-600 mt-1">Before executive visit</p>
                </div>
                <p className="text-2xl font-bold text-blue-600">
                  ₹{(priceModalOrder.tradeInDetails?.calculatedPrice || priceModalOrder.tradeInDetails?.approxPrice || 0).toLocaleString()}
                </p>
              </div>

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

              {/* Executive's Findings After Visit */}
              {(() => {
                const verification = priceModalOrder.tradeInDetails?.verification || {};
                const originalPrice = priceModalOrder.tradeInDetails.calculatedPrice || priceModalOrder.tradeInDetails.approxPrice || 0;
                const hasVerificationData = Boolean(
                  verification.imeiNumber || verification.revisedPrice !== undefined || verification.actualConditionNotes || (verification.additionalDamages && verification.additionalDamages.length > 0)
                );
                const executiveVisited = hasVerificationData;
                const verificationCompleted = Boolean(verification.verifiedAt || verification.verifiedByAdmin);

                // Rule: only calculate/display after-visit deductions when both visited AND verification completed
                if (!executiveVisited) {
                  return (
                    <div className="p-4 bg-yellow-50 rounded-lg border border-yellow-200">
                      <h5 className="font-semibold text-gray-900 mb-2">Executive's Findings After Visit</h5>
                      <p className="text-sm text-yellow-800">Executive has not visited yet. Final deductions will be updated after verification.</p>
                    </div>
                  );
                }

                if (executiveVisited && !verificationCompleted) {
                  return (
                    <div className="p-4 bg-yellow-50 rounded-lg border border-yellow-200">
                      <h5 className="font-semibold text-gray-900 mb-2">Executive's Findings After Visit</h5>
                      <p className="text-sm text-yellow-800">Executive visited. Verification pending.</p>
                      {verification.actualConditionNotes && (
                        <div className="mt-3">
                          <NotesCard
                            title="Executive Inspection Notes"
                            note={verification.actualConditionNotes}
                            timestamp={verification.verifiedAt}
                          />
                        </div>
                      )}
                    </div>
                  );
                }

                // Both visited && verification completed - show deductions
                const revisedPrice = verification.revisedPrice || 0;
                const deduction = originalPrice - revisedPrice;
                const deductionPercent = originalPrice > 0 ? ((deduction / originalPrice) * 100).toFixed(2) : 0;

                if (deduction > 0) {
                  return (
                    <div className="p-4 bg-orange-50 rounded-lg border border-orange-200">
                      <h5 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                        <svg className="w-5 h-5 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                        Executive's Findings After Visit
                      </h5>
                      <p className="text-xs text-orange-600 mb-3 italic">Conditions verified by executive during pickup</p>

                      {verification.actualConditionNotes && (
                        <div className="mb-3">
                          <NotesCard
                            title="Executive Inspection Notes"
                            note={verification.actualConditionNotes}
                            timestamp={verification.verifiedAt}
                          />
                        </div>
                      )}

                      {verification.additionalDamages && verification.additionalDamages.length > 0 && (
                        <div className="mb-3">
                          <NotesCard
                            title="Additional Issues Found by Executive"
                            note={verification.additionalDamages.join('\n')}
                          />
                        </div>
                      )}

                      <div className="pt-3 mt-3 border-t border-orange-300">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-red-700">Total Deduction Applied:</span>
                          <div className="text-right">
                            <p className="text-lg font-bold text-red-600">-₹{deduction.toLocaleString()}</p>
                            <p className="text-xs text-red-500">(-{deductionPercent}%)</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="p-4 bg-green-50 rounded-lg border border-green-200">
                    <h5 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                      <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      Executive's Findings After Visit
                    </h5>
                    <div className="flex items-center gap-3 mt-3">
                      <div className="flex-shrink-0 w-10 h-10 bg-green-500 rounded-full flex items-center justify-center">
                        <span className="text-white text-xl">✓</span>
                      </div>
                      <div>
                        <p className="font-semibold text-green-700">No Deduction Required</p>
                        <p className="text-sm text-green-600">Device condition matched customer's declaration</p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Final Price */}
              <div className="flex items-center justify-between p-4 bg-emerald-50 rounded-lg border-2 border-emerald-300">
                <div>
                  <p className="text-sm font-semibold text-gray-700">Final Offer Price</p>
                  <p className="text-xs text-gray-600 mt-1">After executive verification</p>
                </div>
                <p className="text-3xl font-bold text-emerald-600">
                  ₹{(priceModalOrder.tradeInDetails.verification.revisedPrice || 0).toLocaleString()}
                </p>
              </div>

              {/* Verified By */}
              {priceModalOrder.tradeInDetails.verification.verifiedAt && (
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
                      alert('Failed to update ID verification status');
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
                  setDeviceForm({
                    model: '',
                    displayName: '',
                    slug: '',
                    tagline: '',
                    sortOrder: 0,
                    coverImage: ''
                  });
                  setVariants([]);
                  setImageFile(null);
                  setImagePreview('');
                  await loadData();
                } catch (error) {
                  console.error('Failed to add device:', error);
                  alert('Failed to add device: ' + (error.response?.data?.error || error.message));
                }
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Model *</label>
                  <input
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    value={deviceForm.model}
                    onChange={(e) => setDeviceForm({ ...deviceForm, model: e.target.value })}
                    placeholder="e.g., iphone-16-pro-max"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Display Name *</label>
                  <input
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    value={deviceForm.displayName}
                    onChange={(e) => setDeviceForm({ ...deviceForm, displayName: e.target.value })}
                    placeholder="e.g., iPhone 16 Pro Max"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Slug *</label>
                  <input
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    value={deviceForm.slug}
                    onChange={(e) => setDeviceForm({ ...deviceForm, slug: e.target.value })}
                    placeholder="e.g., iphone-16-pro-max"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Sort Order</label>
                  <input
                    type="number"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    value={deviceForm.sortOrder}
                    onChange={(e) => setDeviceForm({ ...deviceForm, sortOrder: parseInt(e.target.value) || 0 })}
                  />
                </div>
              </div>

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
                      <img
                        src={imagePreview}
                        alt="Preview"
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
                            alert('File size must be less than 5MB');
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
                    setDeviceForm({
                      model: '',
                      displayName: '',
                      slug: '',
                      tagline: '',
                      sortOrder: 0,
                      coverImage: ''
                    });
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
                  setDeviceForm({
                    model: '',
                    displayName: '',
                    slug: '',
                    tagline: '',
                    sortOrder: 0,
                    coverImage: ''
                  });
                  setVariants([]);
                  setImageFile(null);
                  setImagePreview('');
                  await loadData();
                } catch (error) {
                  console.error('Failed to update device:', error);
                  alert('Failed to update device: ' + (error.response?.data?.error || error.message));
                }
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Model *</label>
                  <input
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    value={deviceForm.model}
                    onChange={(e) => setDeviceForm({ ...deviceForm, model: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Display Name *</label>
                  <input
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    value={deviceForm.displayName}
                    onChange={(e) => setDeviceForm({ ...deviceForm, displayName: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Slug *</label>
                  <input
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    value={deviceForm.slug}
                    onChange={(e) => setDeviceForm({ ...deviceForm, slug: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Sort Order</label>
                  <input
                    type="number"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-gray-900"
                    value={deviceForm.sortOrder}
                    onChange={(e) => setDeviceForm({ ...deviceForm, sortOrder: parseInt(e.target.value) || 0 })}
                  />
                </div>
              </div>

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
                      <img
                        src={imagePreview}
                        alt="Preview"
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
                            alert('File size must be less than 5MB');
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
                    setDeviceForm({
                      model: '',
                      displayName: '',
                      slug: '',
                      tagline: '',
                      sortOrder: 0,
                      coverImage: ''
                    });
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
                  <h2 className="text-2xl font-bold">Price Approval Required</h2>
                  <p className="text-purple-100 text-sm mt-1">
                    Review and approve final negotiated price
                  </p>
                </div>
                <button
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
                  {priceApprovalOrder.tradeInDetails?.verification?.imeiNumber && (
                    <div>
                      <span className="text-gray-600">IMEI:</span>
                      <p className="font-mono font-medium text-gray-900">{priceApprovalOrder.tradeInDetails.verification.imeiNumber}</p>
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
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-gray-700">Original Quoted Price</p>
                        <p className="text-xs text-gray-600 mt-1">Before executive visit</p>
                      </div>
                      <p className="text-2xl font-bold text-blue-600">
                        ₹{(priceApprovalOrder.tradeInDetails?.calculatedPrice || priceApprovalOrder.tradeInDetails?.approxPrice || 0).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* After Visit Price */}
                  <div className="bg-orange-50 rounded-lg p-4 border-2 border-orange-300">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-orange-700 uppercase tracking-wide font-semibold">2. After Visit Price (Proposed)</p>
                        <p className="text-2xl font-bold text-orange-600 mt-1">
                          ₹{(priceApprovalOrder.tradeInDetails?.priceApproval?.afterVisitPrice || 0).toLocaleString()}
                        </p>
                        <p className="text-xs text-gray-600">Executive negotiated price</p>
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
                              title="Executive Note (On Behalf of Customer)"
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

                  {/* Price Difference */}
                  {priceApprovalOrder.tradeInDetails?.priceApproval?.afterVisitPrice && (
                    <div className="flex items-center justify-center gap-2 text-sm">
                      {priceApprovalOrder.tradeInDetails.priceApproval.afterVisitPrice > 
                       (priceApprovalOrder.tradeInDetails.priceApproval.beforeVisitPrice || 
                        priceApprovalOrder.tradeInDetails.calculatedPrice || 
                        priceApprovalOrder.tradeInDetails.approxPrice || 0) ? (
                        <span className="text-green-600 font-semibold">
                          ↗ Increased by ₹{(
                            priceApprovalOrder.tradeInDetails.priceApproval.afterVisitPrice - 
                            (priceApprovalOrder.tradeInDetails.priceApproval.beforeVisitPrice || 
                             priceApprovalOrder.tradeInDetails.calculatedPrice || 
                             priceApprovalOrder.tradeInDetails.approxPrice || 0)
                          ).toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-red-600 font-semibold">
                          ↘ Reduced by ₹{(
                            (priceApprovalOrder.tradeInDetails.priceApproval.beforeVisitPrice || 
                             priceApprovalOrder.tradeInDetails.calculatedPrice || 
                             priceApprovalOrder.tradeInDetails.approxPrice || 0) - 
                            priceApprovalOrder.tradeInDetails.priceApproval.afterVisitPrice
                          ).toLocaleString()}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Final Approved Price Input */}
              <div className="bg-green-50 rounded-xl p-5 border-2 border-green-300">
                <label className="block text-sm font-bold text-gray-900 mb-3">
                  3. Final Approved Price (Your Decision)
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-4 text-2xl font-bold text-green-600">₹</span>
                  <input
                    type="number"
                    value={finalApprovedPrice}
                    onChange={(e) => setFinalApprovedPrice(normalizeRupeeInputValue(e.target.value))}
                    className="w-full border-2 border-green-300 rounded-xl pl-12 pr-4 py-3 text-2xl font-bold text-gray-900 focus:ring-2 focus:ring-green-500 focus:outline-none"
                    placeholder="Enter final price"
                    min="500"
                    step="1"
                  />
                </div>
                <p className="text-xs text-gray-600 mt-2">
                  You can accept the proposed price or enter a different amount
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
                  ✗ Reject & Cancel Order
                </button>
                <button
                  onClick={() => handleApproveFinalPrice(true)}
                  disabled={approvingPrice || !finalApprovedPrice}
                  className="flex-1 px-6 py-3 bg-green-500 text-white rounded-xl hover:bg-green-600 font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {approvingPrice ? 'Processing...' : '✓ Approve & Notify Customer'}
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

              {/* Current Status */}
              <div className="bg-blue-50 rounded-xl p-4">
                <h3 className="font-semibold text-gray-900 mb-2">Current Status</h3>
                <p className="text-sm text-gray-600">
                  <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-800">
                    ⏳ Pending Review
                  </span>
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
                    disabled={processingCancellation}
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
                    disabled={processingCancellation || !cancellationRejectionNotes.trim()}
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
