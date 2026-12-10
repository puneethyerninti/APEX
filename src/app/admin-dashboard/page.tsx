"use client";
import React, { useEffect, useState, useContext, useRef } from 'react';
import Link from 'next/link';
import { useAppStore } from '@/store/useAppStore';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import CabDriverAdmin from '@/components/CabDriverAdmin';
import MatrimonyImage from '@/components/MatrimonyImage';
import { SocketContext } from '@/context/SocketContext';
import { Line, Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

type AdminTab = 'overview' | 'approvals' | 'users' | 'transactions' | 'utility' | 'travels' | 'store' | 'charity' | 'leads';

function formatPropertyLocation(location: any): string {
  if (!location) return 'N/A';
  if (typeof location === 'string') return location;
  if (Array.isArray(location.coordinates) && location.coordinates.length >= 2) {
    const lng = Number(location.coordinates[0]);
    const lat = Number(location.coordinates[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    }
  }
  return 'N/A';
}

export default function AdminDashboardPage() {
  const user = useAppStore((state) => state.user);
  const { isLoading: authLoading } = useAuth();
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [dbStats, setDbStats] = useState<any>(null);
  const [pendingApprovals, setPendingApprovals] = useState<{ jobs: any[]; profiles: any[]; realty: any[] }>({ jobs: [], profiles: [], realty: [] });
  const [users, setUsers] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [utilityTransactions, setUtilityTransactions] = useState<any[]>([]);
  const [travels, setTravels] = useState<any[]>([]);
  const [storeOrders, setStoreOrders] = useState<any[]>([]);
  const [charityDonations, setCharityDonations] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [driversList, setDriversList] = useState<any[]>([]);
  const [assignDriverByRide, setAssignDriverByRide] = useState<Record<string, string>>({});
  const [userFilter, setUserFilter] = useState<'all' | 'driver' | 'admin' | 'prime' | 'disabled'>('all');
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [searchQuery, setSearchQuery] = useState('');

  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastType, setBroadcastType] = useState('info');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'wallet' | 'portfolio' | 'access' | 'job' | null>(null);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [reviewPhoto, setReviewPhoto] = useState<{ src: string; alt: string } | null>(null);
  const [formData, setFormData] = useState({ amount: '', title: '', company: '', location: '', role: 'user', isDisabled: false, apexPlan: 'Free', planDays: '30' });

  const socketContext = useContext(SocketContext);
  const socket = socketContext?.socket;
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audioUrl = "data:audio/wav;base64,UklGRl9vT19XQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YU" + Array(100).join("X");
    audioRef.current = new Audio(audioUrl);
  }, []);

  const playAlertSound = () => {
    if (audioRef.current) {
      audioRef.current.play().catch(() => {});
    }
  };

  const fetchAllData = async () => {
    const requester = useAppStore.getState().user;
    if (requester?.role !== 'admin') return;
    try {
      const [statsRes, approvalsRes, usersRes, transRes, utilityRes, travelsRes, driversRes, storeRes, charityRes, leadsRes] = await Promise.all([
        api.get('/admin/stats'),
        api.get('/admin/approvals'),
        api.get('/admin/users'),
        api.get('/admin/transactions'),
        api.get('/admin/utility-transactions').catch(() => ({ data: { transactions: [] } })),
        api.get('/travels/admin/all'),
        api.get('/travels/admin/drivers').catch(() => ({ data: { drivers: [] } })),
        api.get('/admin/store-orders').catch(() => ({ data: { orders: [] } })),
        api.get('/admin/charity-donations').catch(() => ({ data: { donations: [] } })),
        api.get('/admin/leads').catch(() => ({ data: { leads: [] } }))
      ]);
      const active = useAppStore.getState().user;
      if (active?.uid !== requester.uid || active?.role !== 'admin') return;
      setDbStats(statsRes.data.stats);
      setPendingApprovals(approvalsRes.data);
      setUsers(usersRes.data.users || []);
      setTransactions(transRes.data.transactions || []);
      setUtilityTransactions(utilityRes.data.transactions || []);
      setTravels(travelsRes.data.bookings || []);
      setDriversList(driversRes.data.drivers || []);
      setStoreOrders(storeRes.data.orders || []);
      setCharityDonations(charityRes.data.donations || []);
      setLeads(leadsRes.data.leads || []);
    } catch (error) {
      console.error("Failed to fetch admin data", error);
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: 'Failed to refresh admin data', type: 'warning' } }));
    }
  };

  useEffect(() => {
    setIsAuthorized(user?.role === 'admin'); setReviewPhoto(null);
    setPendingApprovals({ jobs: [], profiles: [], realty: [] }); setDbStats(null); setUsers([]); setTransactions([]); setUtilityTransactions([]); setTravels([]); setStoreOrders([]); setCharityDonations([]); setLeads([]);
    if (user?.role === 'admin') void fetchAllData();
  }, [user?.uid, user?.role]);

  useEffect(() => {
    if (isAuthorized && socket) {
      const handleDataRefresh = (payload: any) => {
        playAlertSound();
        let message = 'New live data arrived!';
        let toastType = 'success';

        if (payload?.type === 'new_transaction' && payload?.data) {
          message = `New Payment Received: ₹${payload.data.amount} for ${(payload.data.category || 'service').replace(/_/g, ' ')}`;
        } else if (payload?.type === 'new_user' && payload?.data) {
          message = `New user registered: ${payload.data.name}`;
          toastType = 'info';
        }

        window.dispatchEvent(new CustomEvent('showToast', { detail: { message, type: toastType } }));
        void fetchAllData();
      };

      socket.on('admin_data_refresh', handleDataRefresh);
      return () => {
        socket.off('admin_data_refresh', handleDataRefresh);
      };
    }
  }, [isAuthorized, socket]);

  const handleApproval = async (type: string, id: string, status: string, reviewVersion?: number) => {
    try {
      await api.post('/admin/approvals/status', { type, id, status, reviewVersion });
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: `${type} marked as ${status}`, type: 'success' } }));
      void fetchAllData();
    } catch (error: any) {
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: error.response?.data?.error || `Failed to update ${type}`, type: 'error' } }));
      if (error.response?.status === 409) void fetchAllData();
    }
  };

  const handleUpdateStoreOrder = async (id: string, status: string) => {
    try {
      await api.put(`/admin/store-orders/${id}/status`, { status });
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: `Order marked as ${status}`, type: 'success' } }));
      void fetchAllData();
    } catch (error: any) {
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: error.response?.data?.error || 'Failed to update order', type: 'error' } }));
    }
  };

  const handleSendBroadcast = async () => {
    if (!broadcastTitle || !broadcastMessage) {
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: 'Title and Message required', type: 'warning' } }));
      return;
    }
    try {
      await api.post('/admin/broadcast', { title: broadcastTitle, message: broadcastMessage, type: broadcastType });
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: 'Broadcast sent globally!', type: 'success' } }));
      setBroadcastTitle('');
      setBroadcastMessage('');
    } catch (error: any) {
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: error.response?.data?.error || 'Failed to send broadcast', type: 'error' } }));
    }
  };

  const handleDelete = async (type: string, id: string) => {
    if (!confirm(`Are you sure you want to delete this ${type}?`)) return;
    try {
      await api.delete(`/admin/${type}/${id}`);
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: 'Deleted successfully', type: 'success' } }));
      void fetchAllData();
    } catch (error: any) {
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: error.response?.data?.error || `Failed to delete ${type}`, type: 'error' } }));
    }
  };

  const submitModal = async () => {
    if (!selectedUser?._id) return;
    try {
      if (modalType === 'wallet') {
        await api.post(`/admin/users/${selectedUser._id}/wallet`, { amount: Number(formData.amount) });
        window.dispatchEvent(new CustomEvent('showToast', { detail: { message: 'Wallet updated', type: 'success' } }));
      } else if (modalType === 'portfolio') {
        await api.post(`/admin/users/${selectedUser._id}/portfolio`, {
          portfolioInvested: Number(formData.amount),
          portfolioReturns: Number(formData.title)
        });
        window.dispatchEvent(new CustomEvent('showToast', { detail: { message: 'Portfolio updated', type: 'success' } }));
      } else if (modalType === 'access') {
        await api.put(`/admin/users/${selectedUser._id}/access`, {
          role: formData.role,
          isDisabled: formData.isDisabled,
          apexPlan: formData.apexPlan,
          planDays: Number(formData.planDays) || 30
        });
        window.dispatchEvent(new CustomEvent('showToast', { detail: { message: 'User access & plan updated', type: 'success' } }));
      }
      setIsModalOpen(false);
      void fetchAllData();
    } catch (err: any) {
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: err.response?.data?.error || 'Update failed', type: 'error' } }));
    }
  };

  const markTransactionPaid = async (id: string) => {
    if (!confirm("Are you sure you verified this payment in Razorpay Dashboard?")) return;
    try {
      const res = await api.put(`/admin/transactions/${id}/complete`);
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: res.data?.message || 'Transaction verified and marked as paid', type: res.data?.fulfillmentError ? 'warning' : 'success' } }));
      void fetchAllData();
    } catch (err: any) {
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: err.response?.data?.error || 'Failed to verify transaction', type: 'error' } }));
    }
  };

  const handleUtilityAction = async (id: string, action: 'retry' | 'manual-review' | 'refund') => {
    if (action === 'refund' && !confirm('Initiate a Razorpay refund for this utility transaction?')) return;
    try {
      const payload = action === 'manual-review' ? { reason: window.prompt('Reason for manual review:') || 'Flagged by admin' } : {};
      const res = await api.post(`/admin/utility-transactions/${id}/${action}`, payload);
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: res.data?.message || `Utility ${action} completed`, type: 'success' } }));
      void fetchAllData();
    } catch (err: any) {
      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: err.response?.data?.error || `Utility ${action} failed`, type: 'error' } }));
    }
  };

  if (!isAuthorized) {
    if (authLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <div className="w-8 h-8 border-4 border-gray-200 border-t-[#A0684A] rounded-full animate-spin"></div>
        </div>
      );
    }
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-6 text-center gap-3">
        <h1 className="text-xl font-bold text-gray-900">Admin access required</h1>
        <p className="text-sm text-gray-500">Sign in with an administrator account to access the APEX Admin Dashboard.</p>
        <div className="flex gap-3 mt-2">
          <Link href="/admin-login" className="px-4 py-2 rounded-xl bg-[#A0684A] text-white text-sm font-bold">Admin Login</Link>
          <Link href="/" className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-sm font-bold">Back Home</Link>
        </div>
      </div>
    );
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredUsers = users.filter(u => {
    if (userFilter === 'driver' && u.role !== 'driver') return false;
    if (userFilter === 'admin' && u.role !== 'admin') return false;
    if (userFilter === 'prime' && (!u.apexPlan || u.apexPlan === 'Free')) return false;
    if (userFilter === 'disabled' && !u.isDisabled) return false;
    if (!q) return true;
    return `${u.name || ''} ${u.phone || ''} ${u.email || ''} ${u.role || ''} ${u.apexPlan || ''} ${u.vehicleDetails?.plate || ''}`.toLowerCase().includes(q);
  });
  const filteredTransactions = q ? transactions.filter(t => {
    const owner = t.user || t.userId;
    return `${owner?.name || ''} ${owner?.phone || ''} ${t.category || ''} ${t.status || ''} ${t.razorpayPaymentId || ''}`.toLowerCase().includes(q);
  }) : transactions;
  const filteredUtility = q ? utilityTransactions.filter(u => `${u.operator || ''} ${u.mobileOrAccountNumber || ''} ${u.status || ''} ${u.clientRefId || ''}`.toLowerCase().includes(q)) : utilityTransactions;
  const filteredTravels = q ? travels.filter(t => `${t.user?.name || ''} ${t.user?.phone || ''} ${t.origin || ''} ${t.destination || ''} ${t.status || ''} ${t.driverId?.name || ''} ${t.driverId?.phone || ''} ${t.driverId?.vehicleDetails?.plate || ''}`.toLowerCase().includes(q)) : travels;
  const filteredLeads = q ? leads.filter(l => `${l.name || ''} ${l.mobile || ''} ${l.serviceType || ''}`.toLowerCase().includes(q)) : leads;

  // --- CHART DATA ---
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const historyLabels = dbStats?.revenueHistory?.map((h: any) => `${monthNames[h._id.month - 1]} ${h._id.year}`) || ['No Data'];
  const historyData = dbStats?.revenueHistory?.map((h: any) => h.total) || [0];

  const lineChartData = {
    labels: historyLabels,
    datasets: [
      {
        label: 'Revenue',
        data: historyData,
        borderColor: '#A0684A',
        backgroundColor: 'rgba(160, 104, 74, 0.1)',
        borderWidth: 2,
        tension: 0.4,
        fill: true,
      },
    ],
  };

  const categoryLabels = dbStats?.categoryDistribution?.map((c: any) => String(c._id || 'Other').replace(/_/g, ' ').toUpperCase()) || ['No Data'];
  const categoryData = dbStats?.categoryDistribution?.map((c: any) => c.total) || [1];

  const baseColors = ['#A0684A', '#25D366', '#3B82F6', '#EF4444', '#F59E0B', '#8B5CF6', '#10B981', '#6366F1'];
  const colors = categoryLabels.map((_: any, i: number) => baseColors[i % baseColors.length]);

  const doughnutData = {
    labels: categoryLabels,
    datasets: [
      {
        data: categoryData,
        backgroundColor: colors,
        borderWidth: 0,
      },
    ],
  };

  return (
    <div className="font-sans antialiased flex min-h-screen md:h-screen overflow-y-auto md:overflow-hidden bg-[#F9FAFB] text-[#222222]">
      {isSidebarOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden backdrop-blur-sm" onClick={() => setIsSidebarOpen(false)}></div>
      )}

      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 w-[260px] bg-white border-r border-gray-100 z-50 transform ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 lg:static lg:flex-shrink-0 flex flex-col shadow-xl lg:shadow-none transition-transform duration-300 ease-in-out pt-[env(safe-area-inset-top,0px)]`}>
        <div className="h-16 flex items-center px-5 border-b border-gray-100 flex-shrink-0">
          <img src="/icon.jpeg" alt="APEX Logo" className="h-9 w-9 object-contain rounded-lg shadow-sm mr-3" />
          <span className="font-bold text-base tracking-wider text-[#A0684A] uppercase">APEX Admin</span>
          <button className="ml-auto lg:hidden text-gray-400 hover:text-[#A0684A]" onClick={() => setIsSidebarOpen(false)} aria-label="Close sidebar">
            <i className="fa-solid fa-xmark text-lg"></i>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-5 px-3 space-y-1 custom-scrollbar">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-[0.15em] mb-2 px-3">Main</p>
          <button onClick={() => { setActiveTab('overview'); setIsSidebarOpen(false); }} className={`w-full flex items-center px-3 py-2.5 rounded-xl font-semibold text-sm transition-all ${activeTab === 'overview' ? 'bg-[#A0684A]/10 text-[#A0684A]' : 'text-gray-500 hover:bg-gray-50 hover:text-[#A0684A]'}`}>
            <i className="fa-solid fa-chart-pie w-5 text-center mr-3 text-base"></i> Overview
          </button>
          <button onClick={() => { setActiveTab('approvals'); setIsSidebarOpen(false); }} className={`w-full flex items-center px-3 py-2.5 rounded-xl font-semibold text-sm transition-all ${activeTab === 'approvals' ? 'bg-[#A0684A]/10 text-[#A0684A]' : 'text-gray-500 hover:bg-gray-50 hover:text-[#A0684A]'}`}>
            <i className="fa-solid fa-clipboard-check w-5 text-center mr-3 text-base"></i> Approvals
            {(pendingApprovals.jobs.length + pendingApprovals.profiles.length + pendingApprovals.realty.length) > 0 && (
              <span className="ml-auto bg-red-50 text-red-600 py-0.5 px-2 rounded-full text-[10px] font-bold border border-red-100">
                {pendingApprovals.jobs.length + pendingApprovals.profiles.length + pendingApprovals.realty.length}
              </span>
            )}
          </button>
          <button onClick={() => { setActiveTab('users'); setIsSidebarOpen(false); }} className={`w-full flex items-center px-3 py-2.5 rounded-xl font-semibold text-sm transition-all ${activeTab === 'users' ? 'bg-[#A0684A]/10 text-[#A0684A]' : 'text-gray-500 hover:bg-gray-50 hover:text-[#A0684A]'}`}>
            <i className="fa-solid fa-users w-5 text-center mr-3 text-base"></i> User Management
          </button>
          <button onClick={() => { setActiveTab('transactions'); setIsSidebarOpen(false); }} className={`w-full flex items-center px-3 py-2.5 rounded-xl font-semibold text-sm transition-all ${activeTab === 'transactions' ? 'bg-[#A0684A]/10 text-[#A0684A]' : 'text-gray-500 hover:bg-gray-50 hover:text-[#A0684A]'}`}>
            <i className="fa-solid fa-indian-rupee-sign w-5 text-center mr-3 text-base"></i> Transactions
          </button>
          <button onClick={() => { setActiveTab('utility'); setIsSidebarOpen(false); }} className={`w-full flex items-center px-3 py-2.5 rounded-xl font-semibold text-sm transition-all ${activeTab === 'utility' ? 'bg-[#A0684A]/10 text-[#A0684A]' : 'text-gray-500 hover:bg-gray-50 hover:text-[#A0684A]'}`}>
            <i className="fa-solid fa-bolt w-5 text-center mr-3 text-base"></i> Utility / BBPS
          </button>
          <button onClick={() => { setActiveTab('travels'); setIsSidebarOpen(false); }} className={`w-full flex items-center px-3 py-2.5 rounded-xl font-semibold text-sm transition-all ${activeTab === 'travels' ? 'bg-[#A0684A]/10 text-[#A0684A]' : 'text-gray-500 hover:bg-gray-50 hover:text-[#A0684A]'}`}>
            <i className="fa-solid fa-car w-5 text-center mr-3 text-base"></i> Travel Bookings
          </button>
          <button onClick={() => { setActiveTab('store'); setIsSidebarOpen(false); }} className={`w-full flex items-center px-3 py-2.5 rounded-xl font-semibold text-sm transition-all ${activeTab === 'store' ? 'bg-[#A0684A]/10 text-[#A0684A]' : 'text-gray-500 hover:bg-gray-50 hover:text-[#A0684A]'}`}>
            <i className="fa-solid fa-store w-5 text-center mr-3 text-base"></i> Store Orders
          </button>
          <button onClick={() => { setActiveTab('charity'); setIsSidebarOpen(false); }} className={`w-full flex items-center px-3 py-2.5 rounded-xl font-semibold text-sm transition-all ${activeTab === 'charity' ? 'bg-[#A0684A]/10 text-[#A0684A]' : 'text-gray-500 hover:bg-gray-50 hover:text-[#A0684A]'}`}>
            <i className="fa-solid fa-hand-holding-heart w-5 text-center mr-3 text-base"></i> Charity
          </button>
          <button onClick={() => { setActiveTab('leads'); setIsSidebarOpen(false); }} className={`w-full flex items-center px-3 py-2.5 rounded-xl font-semibold text-sm transition-all ${activeTab === 'leads' ? 'bg-[#A0684A]/10 text-[#A0684A]' : 'text-gray-500 hover:bg-gray-50 hover:text-[#A0684A]'}`}>
            <i className="fa-solid fa-bullhorn w-5 text-center mr-3 text-base"></i> Service Leads
          </button>

          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-[0.15em] mb-2 px-3 mt-6">System</p>
          <Link href="/admin-dashboard/support" className="flex items-center px-3 py-2.5 text-gray-500 hover:bg-gray-50 hover:text-[#A0684A] rounded-xl font-medium text-sm transition-all">
            <i className="fa-solid fa-shield-halved w-5 text-center mr-3 text-base"></i> Safety &amp; Deletion
          </Link>
          <Link href="/" className="flex items-center px-3 py-2.5 text-gray-500 hover:bg-gray-50 hover:text-[#A0684A] rounded-xl font-medium text-sm transition-all">
            <i className="fa-solid fa-arrow-right-from-bracket w-5 text-center mr-3 text-base"></i> Exit Admin
          </Link>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-visible md:overflow-hidden">
        {/* Top Header */}
        <header className="min-h-16 pt-[env(safe-area-inset-top,0px)] bg-white border-b border-gray-100 flex items-center justify-between px-4 sm:px-6 z-10 shadow-sm flex-shrink-0">
          <div className="flex items-center gap-3 py-2">
            <button className="lg:hidden text-gray-500 hover:text-[#A0684A] transition-colors text-xl -ml-1" onClick={() => setIsSidebarOpen(true)} aria-label="Open menu">
              <i className="fa-solid fa-bars"></i>
            </button>
            <div className="relative">
              <i className="fa-solid fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search ecosystem..."
                className="pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm w-44 sm:w-56 lg:w-72 focus:outline-none focus:border-[#A0684A] focus:ring-2 focus:ring-[#A0684A]/10 transition-all placeholder-gray-400"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-5">
            <button className="text-gray-400 hover:text-[#A0684A] transition-colors relative p-1" onClick={() => void fetchAllData()} aria-label="Refresh admin data">
              <i className="fa-solid fa-rotate-right text-lg"></i>
            </button>
          </div>
        </header>

        {/* Scrollable Dashboard */}
        <main className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 lg:p-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))]">
          <Link href="/admin-dashboard/support" className="mb-4 inline-block text-sm font-bold text-purple-700 hover:underline">Support And Safety Queue</Link>
          <div className="max-w-[1600px] mx-auto w-full animate-[slideUp_0.4s_ease-out]">

            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4 mb-8">
              <div>
                <h1 className="text-2xl sm:text-[1.65rem] font-bold text-gray-900 capitalize">{activeTab}</h1>
                <p className="text-sm text-gray-500 mt-1.5">Manage and monitor the APEX ecosystem.</p>
              </div>
            </div>

            {activeTab === 'overview' && (
              <>
                <div className="bg-gradient-to-br from-[#2D1B69] via-[#3B2189] to-[#1E114D] rounded-3xl overflow-hidden shadow-xl relative group mb-8">
                  <div className="absolute top-0 right-0 w-64 h-64 bg-purple-500/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/4 pointer-events-none"></div>
                  <div className="absolute bottom-0 right-10 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl translate-y-1/2 pointer-events-none"></div>
                  <div className="absolute top-1/2 left-0 w-32 h-32 bg-fuchsia-500/10 rounded-full blur-2xl -translate-y-1/2 -translate-x-1/2 pointer-events-none"></div>

                  <div className="p-6 flex flex-col sm:flex-row items-center gap-5 relative z-10 text-center sm:text-left">
                    <div className="w-20 h-20 rounded-full p-0.5 bg-gradient-to-tr from-amber-200 via-yellow-400 to-orange-500 shadow-lg flex-shrink-0">
                      <div className="w-full h-full rounded-full border-2 border-[#2D1B69] overflow-hidden bg-[#2D1B69]">
                        <img src="/images/Manager.jpeg" alt="APEX M.D" className="w-full h-full object-cover" />
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <h3 className="text-amber-400 font-black text-lg sm:text-xl leading-tight uppercase tracking-wider mb-1">Founder &amp; Managing Director</h3>
                      <p className="text-white/80 text-sm font-medium">Apex Trading Company</p>
                    </div>

                    <div className="hidden sm:block text-white/40 group-hover:text-white group-hover:translate-x-1 transition-all flex-shrink-0 px-4">
                      <i className="fa-solid fa-crown text-2xl text-amber-400 drop-shadow-md"></i>
                    </div>
                  </div>
                </div>

                {/* STAT CARDS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-5 mb-8">
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-100 shadow-sm">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <p className="text-[13px] font-medium text-gray-500">Total Users</p>
                        <h3 className="text-[1.7rem] font-extrabold text-gray-900 mt-1 leading-none">{dbStats?.totalUsers || 0}</h3>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-blue-50 flex items-center justify-center"><i className="fa-solid fa-users text-blue-500 text-lg"></i></div>
                    </div>
                  </div>

                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-100 shadow-sm">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <p className="text-[13px] font-medium text-gray-500">Total Revenue</p>
                        <h3 className="text-[1.7rem] font-extrabold text-gray-900 mt-1 leading-none">₹{dbStats?.revenue || 0}</h3>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-green-50 flex items-center justify-center"><i className="fa-solid fa-wallet text-green-500 text-lg"></i></div>
                    </div>
                  </div>

                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-100 shadow-sm">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <p className="text-[13px] font-medium text-gray-500">Pending Jobs</p>
                        <h3 className="text-[1.7rem] font-extrabold text-gray-900 mt-1 leading-none">{dbStats?.pendingJobs || 0}</h3>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-orange-50 flex items-center justify-center"><i className="fa-solid fa-briefcase text-orange-500 text-lg"></i></div>
                    </div>
                  </div>

                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-100 shadow-sm">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <p className="text-[13px] font-medium text-gray-500">Pending Realty</p>
                        <h3 className="text-[1.7rem] font-extrabold text-gray-900 mt-1 leading-none">{dbStats?.pendingRealty || 0}</h3>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-teal-50 flex items-center justify-center"><i className="fa-solid fa-building text-teal-500 text-lg"></i></div>
                    </div>
                  </div>

                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-100 shadow-sm">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <p className="text-[13px] font-medium text-gray-500">Cab Rides</p>
                        <h3 className="text-[1.7rem] font-extrabold text-gray-900 mt-1 leading-none">{dbStats?.totalTravelBookings || 0}</h3>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-purple-50 flex items-center justify-center"><i className="fa-solid fa-car text-purple-500 text-lg"></i></div>
                    </div>
                  </div>
                </div>

                {/* CHARTS */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 mb-8">
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-100 shadow-sm lg:col-span-2">
                    <div className="flex justify-between items-center mb-5">
                      <h2 className="text-base sm:text-lg font-bold text-gray-900">Revenue Overview</h2>
                    </div>
                    <div className="relative h-64 sm:h-72 w-full">
                      <Line data={lineChartData} options={{ maintainAspectRatio: false }} />
                    </div>
                  </div>

                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-100 shadow-sm">
                    <h2 className="text-base sm:text-lg font-bold text-gray-900 mb-5">Ecosystem Distribution</h2>
                    <div className="relative h-52 sm:h-56 w-full flex justify-center">
                      <Doughnut data={doughnutData} options={{ maintainAspectRatio: false, cutout: '70%' }} />
                    </div>
                    <div className="mt-5 space-y-2.5">
                      {dbStats?.categoryDistribution?.map((cat: any, i: number) => {
                        const totalAll = dbStats.categoryDistribution.reduce((sum: number, c: any) => sum + c.total, 0);
                        const percentage = totalAll > 0 ? Math.round((cat.total / totalAll) * 100) : 0;
                        return (
                          <div key={cat._id || i} className="flex justify-between items-center text-xs text-gray-500">
                            <span className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: colors[i] }}></span>
                              <span className="font-medium text-gray-700 capitalize">{String(cat._id || 'Other').replace(/_/g, ' ')}</span>
                            </span>
                            <span className="font-bold text-gray-700">{percentage}%</span>
                          </div>
                        );
                      })}
                      {(!dbStats?.categoryDistribution || dbStats.categoryDistribution.length === 0) && (
                        <p className="text-xs text-gray-400 text-center py-2">No category data yet.</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* GLOBAL BROADCAST WIDGET */}
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden mb-8 p-5 sm:p-6">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-500 flex items-center justify-center text-lg">
                      <i className="fa-solid fa-bullhorn"></i>
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-bold text-gray-900">Global Broadcast</h2>
                      <p className="text-xs text-gray-500">Send a real-time push notification to all active users.</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-4">
                      <input type="text" placeholder="Notification Title" value={broadcastTitle} onChange={e => setBroadcastTitle(e.target.value)} className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors" />
                    </div>
                    <div className="md:col-span-6">
                      <input type="text" placeholder="Message body..." value={broadcastMessage} onChange={e => setBroadcastMessage(e.target.value)} className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors" />
                    </div>
                    <div className="md:col-span-2 flex gap-2">
                      <select value={broadcastType} onChange={e => setBroadcastType(e.target.value)} className="w-1/2 px-2 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors">
                        <option value="info">Info</option>
                        <option value="success">Success</option>
                        <option value="warning">Warning</option>
                        <option value="error">Error</option>
                      </select>
                      <button onClick={handleSendBroadcast} className="w-1/2 bg-blue-500 hover:bg-blue-600 text-white rounded-xl text-sm font-bold shadow-sm transition-colors flex items-center justify-center" aria-label="Send broadcast">
                        <i className="fa-solid fa-paper-plane"></i>
                      </button>
                    </div>
                  </div>
                </div>

                {/* RECENT TRANSACTIONS PREVIEW */}
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden mb-8">
                  <div className="p-5 sm:p-6 border-b border-gray-100 flex justify-between items-center">
                    <h2 className="text-base sm:text-lg font-bold text-gray-900">Recent Transactions</h2>
                    <button onClick={() => setActiveTab('transactions')} className="text-[#A0684A] text-sm font-semibold hover:underline">View All →</button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[700px]">
                      <thead>
                        <tr className="bg-gray-50/80 text-gray-500 text-[11px] uppercase tracking-wider">
                          <th className="px-5 sm:px-6 py-3.5 font-semibold">User</th>
                          <th className="px-5 sm:px-6 py-3.5 font-semibold">Service</th>
                          <th className="px-5 sm:px-6 py-3.5 font-semibold">Amount</th>
                          <th className="px-5 sm:px-6 py-3.5 font-semibold">Status</th>
                          <th className="px-5 sm:px-6 py-3.5 font-semibold">Actions / Link</th>
                          <th className="px-5 sm:px-6 py-3.5 font-semibold">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50 text-sm">
                        {filteredTransactions.slice(0, 5).map(t => {
                          const owner = t.user || t.userId;
                          return (
                            <tr key={t._id} className="hover:bg-[#FDFAF8] transition-colors">
                              <td className="px-5 sm:px-6 py-4">
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 font-bold text-xs flex-shrink-0">
                                    {owner?.name ? owner.name.substring(0, 2).toUpperCase() : 'U'}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-semibold text-gray-900 text-sm truncate">{owner?.name || 'Unknown'}</p>
                                    <p className="text-[11px] text-gray-400 truncate">{owner?.phone}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-5 sm:px-6 py-4 capitalize font-medium text-gray-700">{t.category ? t.category.replace(/_/g, ' ') : t.type}</td>
                              <td className="px-5 sm:px-6 py-4 font-bold text-gray-900">₹{t.amount}</td>
                              <td className="px-5 sm:px-6 py-4">
                                <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${t.status === 'completed' ? 'bg-green-50 text-green-700 border-green-100' : t.status === 'failed' || t.status === 'refunded' ? 'bg-red-50 text-red-700 border-red-100' : 'bg-yellow-50 text-yellow-700 border-yellow-100'}`}>
                                  {t.status}
                                </span>
                              </td>
                              <td className="px-5 sm:px-6 py-4">
                                {t.status === 'pending' ? (
                                  <button onClick={() => markTransactionPaid(t._id)} className="bg-[#A0684A] text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-[#87563c] transition-colors shadow-sm">
                                    Verify &amp; Mark Paid
                                  </button>
                                ) : t.razorpayPaymentId ? (
                                  <a href={`https://dashboard.razorpay.com/app/payments/${t.razorpayPaymentId}`} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline text-xs font-semibold flex items-center gap-1">
                                    View <i className="fa-solid fa-external-link-alt text-[10px]"></i>
                                  </a>
                                ) : (
                                  <span className="text-green-600 text-xs font-bold"><i className="fa-solid fa-check-circle mr-1"></i>Verified</span>
                                )}
                              </td>
                              <td className="px-5 sm:px-6 py-4 text-gray-500 text-xs">{new Date(t.createdAt).toLocaleDateString()}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'approvals' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Jobs */}
                <div>
                  <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2"><i className="fa-solid fa-briefcase text-[#A0684A]"></i> Jobs Pending</h3>
                  <div className="space-y-4">
                    {pendingApprovals.jobs.length === 0 && <p className="text-gray-400 text-sm italic">No pending jobs.</p>}
                    {pendingApprovals.jobs.map(job => (
                      <div key={job._id} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
                        <div className="flex justify-between items-start mb-2">
                          <h4 className="font-bold text-gray-900">{job.title}</h4>
                          <span className="text-[10px] bg-orange-100 text-orange-600 px-2 py-0.5 rounded font-bold">Pending</span>
                        </div>
                        <p className="text-xs text-gray-500 mb-2">{job.company} • {job.location}</p>
                        {job.description && <p className="text-[11px] text-gray-500 mb-4 break-all">{job.description}</p>}
                        <div className="flex gap-2">
                          <button onClick={() => handleApproval('job', job._id, 'approved')} className="flex-1 bg-green-500 hover:bg-green-600 text-white text-xs py-2.5 rounded-xl font-bold transition-colors">Approve</button>
                          <button onClick={() => handleApproval('job', job._id, 'rejected')} className="flex-1 bg-red-50 hover:bg-red-100 text-red-600 text-xs py-2.5 rounded-xl font-bold transition-colors">Reject</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Profiles */}
                <div>
                  <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2"><i className="fa-solid fa-heart text-[#A0684A]"></i> Profiles Pending</h3>
                  <div className="space-y-4">
                    {pendingApprovals.profiles.length === 0 && <p className="text-gray-400 text-sm italic">No pending profiles.</p>}
                    {pendingApprovals.profiles.map(p => (
                      <div key={p._id} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
                        <div className="flex justify-between items-start mb-2">
                          <h4 className="font-bold text-gray-900">{p.user?.name || 'Unknown'}</h4>
                          <span className="text-[10px] bg-orange-100 text-orange-600 px-2 py-0.5 rounded font-bold">Pending</span>
                        </div>
                        <div className="text-[11px] text-gray-500 mb-4 space-y-1 bg-gray-50 p-2.5 rounded-lg border border-gray-100">
                          <p><span className="font-semibold text-gray-700">Phone:</span> {p.user?.phone}</p>
                          <p><span className="font-semibold text-gray-700">Age:</span> {p.age}</p>
                          <p><span className="font-semibold text-gray-700">Profession:</span> {p.profession || 'N/A'}</p>
                          <p><span className="font-semibold text-gray-700">Religion:</span> {p.religion || 'N/A'}</p>
                          <p><span className="font-semibold text-gray-700">Location:</span> {p.location || 'N/A'}</p>
                          {p.bio && <p className="mt-1 whitespace-pre-wrap break-words text-gray-600">{p.bio}</p>}
                        </div>
                        {p.images?.length ? <div className="mb-3 grid grid-cols-3 gap-2">{p.images.map((src: string, index: number) => <div key={src} className="relative"><MatrimonyImage src={src} alt={`Submitted photo ${index + 1}`} className="aspect-[4/5] w-full rounded-lg object-cover" /><button type="button" aria-label={`Review photo ${index + 1} of ${p.user?.name || 'member'}`} title="View full photo" onClick={() => setReviewPhoto({ src, alt: `Submitted photo ${index + 1} of ${p.user?.name || 'member'}` })} className="absolute left-1 top-1 flex h-8 w-8 items-center justify-center rounded-lg bg-white text-xs text-gray-700 shadow-sm"><i aria-hidden="true" className="fas fa-expand" /></button></div>)}</div> : <p className="mb-3 text-xs text-gray-500">No photos submitted.</p>}
                        <div className="flex gap-2">
                          <button onClick={() => handleApproval('profile', p._id, 'approved', p.reviewVersion || 0)} className="flex-1 bg-green-500 hover:bg-green-600 text-white text-xs py-2.5 rounded-xl font-bold transition-colors">Approve</button>
                          <button onClick={() => handleApproval('profile', p._id, 'rejected', p.reviewVersion || 0)} className="flex-1 bg-red-50 hover:bg-red-100 text-red-600 text-xs py-2.5 rounded-xl font-bold transition-colors">Reject</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Realty */}
                <div>
                  <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2"><i className="fa-solid fa-building text-[#A0684A]"></i> Realty Pending</h3>
                  <div className="space-y-4">
                    {pendingApprovals.realty.length === 0 && <p className="text-gray-400 text-sm italic">No pending realty properties.</p>}
                    {pendingApprovals.realty.map(r => {
                      const owner = r.user || r.ownerId;
                      return (
                        <div key={r._id} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
                          <div className="flex justify-between items-start mb-2">
                            <h4 className="font-bold text-gray-900">{r.title}</h4>
                            <span className="text-[10px] bg-orange-100 text-orange-600 px-2 py-0.5 rounded font-bold">Pending</span>
                          </div>
                          <div className="text-[11px] text-gray-500 mb-4 space-y-1 bg-gray-50 p-2.5 rounded-lg border border-gray-100">
                            <p><span className="font-semibold text-gray-700">Owner:</span> {owner?.name || 'Unknown'}</p>
                            <p><span className="font-semibold text-gray-700">Phone:</span> {r.phone || owner?.phone || 'N/A'}</p>
                            <p><span className="font-semibold text-gray-700">Type:</span> <span className="capitalize">{r.listingType || 'N/A'} • {r.propertyType || 'N/A'}</span></p>
                            <p><span className="font-semibold text-gray-700">Price:</span> ₹{Number(r.price || 0).toLocaleString('en-IN')}</p>
                            <p><span className="font-semibold text-gray-700">Location:</span> {formatPropertyLocation(r.location)}</p>
                            {r.description && <p className="mt-1 line-clamp-2 text-gray-500 italic">&ldquo;{r.description}&rdquo;</p>}
                          </div>
                          {Array.isArray(r.images) && r.images.length > 0 && (
                            <div className="mb-3 grid grid-cols-3 gap-2">
                              {r.images.slice(0, 3).map((src: string, idx: number) => (
                                <img key={idx} src={src} alt={`Property photo ${idx + 1}`} className="aspect-square w-full rounded-lg object-cover border border-gray-100" />
                              ))}
                            </div>
                          )}
                          <div className="flex gap-2">
                            <button onClick={() => handleApproval('realty', r._id, 'approved')} className="flex-1 bg-green-500 hover:bg-green-600 text-white text-xs py-2.5 rounded-xl font-bold transition-colors">Approve</button>
                            <button onClick={() => handleApproval('realty', r._id, 'rejected')} className="flex-1 bg-red-50 hover:bg-red-100 text-red-600 text-xs py-2.5 rounded-xl font-bold transition-colors">Reject</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'users' && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-4 sm:px-6 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      { key: 'all', label: `All (${users.length})` },
                      { key: 'driver', label: `Drivers (${users.filter(u => u.role === 'driver').length})` },
                      { key: 'admin', label: `Admins (${users.filter(u => u.role === 'admin').length})` },
                      { key: 'prime', label: `Prime (${users.filter(u => u.apexPlan && u.apexPlan !== 'Free').length})` },
                      { key: 'disabled', label: `Disabled (${users.filter(u => u.isDisabled).length})` },
                    ] as const).map(tab => (
                      <button
                        key={tab.key}
                        onClick={() => setUserFilter(tab.key)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${userFilter === tab.key ? 'bg-[#A0684A] text-white border-[#A0684A]' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-gray-500 font-medium">Showing {filteredUsers.length} account(s)</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[760px]">
                    <thead>
                      <tr className="bg-gray-50/80 text-gray-500 text-[11px] uppercase tracking-wider">
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">User</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Phone</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Wallet Balance</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Portfolio</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Plan &amp; Role</th>
                        <th className="px-5 sm:px-6 py-3.5 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 text-sm">
                      {filteredUsers.map((u) => (
                        <tr key={u._id} className="hover:bg-[#FDFAF8] transition-colors">
                          <td className="px-5 sm:px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 font-bold text-xs flex-shrink-0">
                                {u.name ? u.name.substring(0, 2).toUpperCase() : 'U'}
                              </div>
                              <div>
                                <span className="font-semibold text-gray-900 text-sm block">{u.name || 'Unknown'}</span>
                                {u.isDisabled && <span className="text-[10px] font-bold text-red-600">Disabled</span>}
                              </div>
                            </div>
                          </td>
                          <td className="px-5 sm:px-6 py-4 font-medium text-gray-700">{u.phone}</td>
                          <td className="px-5 sm:px-6 py-4 font-bold text-green-600">₹{u.walletBalance || 0}</td>
                          <td className="px-5 sm:px-6 py-4">
                            <p className="text-xs font-bold text-indigo-600">Inv: ₹{u.portfolioInvested || 0}</p>
                            <p className="text-xs font-bold text-emerald-600">Ret: ₹{u.portfolioReturns || 0}</p>
                          </td>
                          <td className="px-5 sm:px-6 py-4">
                            <div className="flex flex-wrap gap-1">
                              {u.role === 'admin' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-red-50 text-red-700 text-[10px] font-black border border-red-100 uppercase">Admin</span>
                              ) : u.role === 'driver' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-black border border-emerald-100 uppercase">
                                  Driver {u.vehicleDetails?.plate ? `• ${u.vehicleDetails.plate}` : ''}
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-bold uppercase">User</span>
                              )}
                              {u.apexPlan && u.apexPlan !== 'Free' && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-100">{u.apexPlan}</span>
                              )}
                            </div>
                          </td>
                          <td className="px-5 sm:px-6 py-4 text-right">
                            <div className="flex justify-end gap-2">
                              <button onClick={() => { setSelectedUser(u); setFormData({ ...formData, role: u.role || 'user', isDisabled: Boolean(u.isDisabled), apexPlan: u.apexPlan || 'Free', planDays: '30' }); setModalType('access'); setIsModalOpen(true); }} title="Manage Role, Status & Prime Plan" className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 flex items-center justify-center transition-colors"><i className="fa-solid fa-user-shield text-xs"></i></button>
                              <button onClick={() => { setSelectedUser(u); setFormData({ ...formData, amount: String(u.walletBalance || 0) }); setModalType('wallet'); setIsModalOpen(true); }} title="Edit Wallet" className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 flex items-center justify-center transition-colors"><i className="fa-solid fa-wallet text-xs"></i></button>
                              <button onClick={() => { setSelectedUser(u); setFormData({ ...formData, amount: String(u.portfolioInvested || 0), title: String(u.portfolioReturns || 0) }); setModalType('portfolio'); setIsModalOpen(true); }} title="Edit Portfolio" className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 flex items-center justify-center transition-colors"><i className="fa-solid fa-chart-line text-xs"></i></button>
                              {u.role !== 'admin' && <button onClick={() => handleDelete('user', u._id)} title="Delete User" className="w-8 h-8 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 flex items-center justify-center transition-colors"><i className="fa-solid fa-trash text-xs"></i></button>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'transactions' && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[700px]">
                    <thead>
                      <tr className="bg-gray-50/80 text-gray-500 text-[11px] uppercase tracking-wider">
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">User</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Service</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Amount</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Status</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Actions / Link</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 text-sm">
                      {filteredTransactions.map(t => {
                        const owner = t.user || t.userId;
                        return (
                          <tr key={t._id} className="hover:bg-[#FDFAF8] transition-colors">
                            <td className="px-5 sm:px-6 py-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 font-bold text-xs flex-shrink-0">
                                  {owner?.name ? owner.name.substring(0, 2).toUpperCase() : 'U'}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-gray-900 text-sm truncate">{owner?.name || 'Unknown'}</p>
                                  <p className="text-[11px] text-gray-400 truncate">{owner?.phone}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-5 sm:px-6 py-4 capitalize font-medium text-gray-700">{t.category ? t.category.replace(/_/g, ' ') : t.type}</td>
                            <td className="px-5 sm:px-6 py-4 font-bold text-gray-900">₹{t.amount}</td>
                            <td className="px-5 sm:px-6 py-4">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${t.status === 'completed' ? 'bg-green-50 text-green-700 border-green-100' : t.status === 'failed' || t.status === 'refunded' ? 'bg-red-50 text-red-700 border-red-100' : 'bg-yellow-50 text-yellow-700 border-yellow-100'}`}>
                                {t.status}
                              </span>
                            </td>
                            <td className="px-5 sm:px-6 py-4">
                              {t.status === 'pending' ? (
                                <button onClick={() => markTransactionPaid(t._id)} className="bg-[#A0684A] text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-[#87563c] transition-colors shadow-sm">
                                  Verify &amp; Mark Paid
                                </button>
                              ) : t.razorpayPaymentId ? (
                                <a href={`https://dashboard.razorpay.com/app/payments/${t.razorpayPaymentId}`} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline text-xs font-semibold flex items-center gap-1">
                                  View <i className="fa-solid fa-external-link-alt text-[10px]"></i>
                                </a>
                              ) : (
                                <span className="text-green-600 text-xs font-bold"><i className="fa-solid fa-check-circle mr-1"></i>Verified</span>
                              )}
                            </td>
                            <td className="px-5 sm:px-6 py-4 text-gray-500 text-xs">{new Date(t.createdAt).toLocaleDateString()}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'utility' && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-5 sm:p-6 border-b border-gray-100">
                  <h2 className="text-base sm:text-lg font-bold text-gray-900">Utility &amp; BBPS Transactions</h2>
                  <p className="text-xs text-gray-500">Monitor Eko BBPS / Recharge fulfillment, retry stuck orders, or issue refunds.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[820px]">
                    <thead>
                      <tr className="bg-gray-50/80 text-gray-500 text-[11px] uppercase tracking-wider">
                        <th className="px-5 py-3.5 font-semibold">Operator / Ref</th>
                        <th className="px-5 py-3.5 font-semibold">Account / Mobile</th>
                        <th className="px-5 py-3.5 font-semibold">Amount</th>
                        <th className="px-5 py-3.5 font-semibold">Status</th>
                        <th className="px-5 py-3.5 font-semibold">Date</th>
                        <th className="px-5 py-3.5 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 text-sm">
                      {filteredUtility.length === 0 && (
                        <tr><td colSpan={6} className="px-5 py-8 text-center text-gray-400">No utility transactions found.</td></tr>
                      )}
                      {filteredUtility.map(u => {
                        const isFinal = ['eko_success', 'refunded'].includes(u.status);
                        return (
                          <tr key={u._id} className="hover:bg-[#FDFAF8]">
                            <td className="px-5 py-4">
                              <p className="font-semibold text-gray-900">{u.operator}</p>
                              <p className="text-[11px] text-gray-400">{u.clientRefId}</p>
                            </td>
                            <td className="px-5 py-4 font-medium text-gray-700">{u.mobileOrAccountNumber}</td>
                            <td className="px-5 py-4 font-bold text-gray-900">₹{u.amount}</td>
                            <td className="px-5 py-4">
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-gray-100 text-gray-700">{u.status}</span>
                              {u.failureReason && <p className="text-[10px] text-red-600 mt-1 max-w-[200px] truncate">{u.failureReason}</p>}
                            </td>
                            <td className="px-5 py-4 text-xs text-gray-500">{new Date(u.createdAt).toLocaleDateString()}</td>
                            <td className="px-5 py-4">
                              {!isFinal && (
                                <div className="flex flex-wrap gap-2">
                                  <button onClick={() => void handleUtilityAction(u._id, 'retry')} className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold hover:bg-blue-100">Retry</button>
                                  <button onClick={() => void handleUtilityAction(u._id, 'manual-review')} className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-bold hover:bg-amber-100">Review</button>
                                  <button onClick={() => void handleUtilityAction(u._id, 'refund')} className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100">Refund</button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'travels' && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <CabDriverAdmin onSaved={() => void fetchAllData()} />
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-gray-50/80 text-gray-500 text-[11px] uppercase tracking-wider">
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Rider / Driver</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Cab Type</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Route</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Amount</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Status</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 text-sm">
                      {filteredTravels.map(t => (
                        <tr key={t._id} className="hover:bg-[#FDFAF8] transition-colors">
                          <td className="px-5 sm:px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 font-bold text-xs flex-shrink-0">
                                {t.user?.name ? t.user.name.substring(0, 2).toUpperCase() : 'U'}
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-gray-900 text-sm truncate">{t.user?.name || 'Unknown'}</p>
                                <p className="text-[11px] text-gray-400 truncate">{t.user?.phone}</p>
                                {t.driverId && <p className="text-[11px] text-emerald-700 font-medium truncate">Driver: {t.driverId.name} ({t.driverId.vehicleDetails?.plate || 'N/A'})</p>}
                              </div>
                            </div>
                          </td>
                          <td className="px-5 sm:px-6 py-4 font-medium text-gray-700">
                            <div className="flex items-center gap-2 uppercase text-xs font-bold">
                              <i className="fa-solid fa-taxi text-purple-500"></i>
                              <span>{t.vehicleType || t.type}</span>
                            </div>
                          </td>
                          <td className="px-5 sm:px-6 py-4">
                            <p className="text-xs text-gray-900 font-semibold truncate max-w-[200px]">{t.origin}</p>
                            <i className="fa-solid fa-arrow-down text-[8px] text-gray-400 my-1 block"></i>
                            <p className="text-xs text-gray-900 font-semibold truncate max-w-[200px]">{t.destination}</p>
                          </td>
                          <td className="px-5 sm:px-6 py-4 font-bold text-gray-900">₹{t.amount}<p className="text-xs font-normal text-gray-500">{t.paymentMethod} / {t.paymentStatus || 'unpaid'}</p></td>
                          <td className="px-5 sm:px-6 py-4">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${t.status === 'completed' ? 'bg-green-50 text-green-700 border-green-100' : t.status === 'cancelled' ? 'bg-red-50 text-red-700 border-red-100' : ['accepted', 'arrived', 'in_progress'].includes(t.status) ? 'bg-blue-50 text-blue-700 border-blue-100' : 'bg-purple-50 text-purple-700 border-purple-100'}`}>
                              {t.status === 'searching' && <><i className="fa-solid fa-circle-notch fa-spin mr-1"></i> Searching</>}
                              {t.status === 'accepted' && 'Accepted'}
                              {t.status === 'arrived' && 'Arrived'}
                              {t.status === 'in_progress' && 'In Progress'}
                              {t.status === 'completed' && <><i className="fa-solid fa-check mr-1"></i> Completed</>}
                              {t.status === 'cancelled' && <><i className="fa-solid fa-xmark mr-1"></i> Cancelled</>}
                              {!['searching', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled'].includes(t.status) && t.status}
                            </span>
                            {t.status === 'searching' && driversList.some(d => d.liveOnline && !d.activeRide && String(d._id) !== String(t.userId)) && (
                              <div className="mt-2 flex items-center gap-1.5">
                                <select
                                  className="text-[11px] border border-gray-200 rounded px-1.5 py-1 bg-white"
                                  value={assignDriverByRide[t._id] || ''}
                                  onChange={e => setAssignDriverByRide(prev => ({ ...prev, [t._id]: e.target.value }))}
                                >
                                  <option value="">Select online driver...</option>
                                  {driversList
                                    .filter(d => d.liveOnline && !d.activeRide && String(d._id) !== String(t.userId))
                                    .map(d => (
                                      <option key={d._id} value={d._id}>{d.name} ({d.vehicleDetails?.type?.toUpperCase()} · {d.vehicleDetails?.plate})</option>
                                    ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={!assignDriverByRide[t._id]}
                                  onClick={async () => {
                                    const driverId = assignDriverByRide[t._id];
                                    if (!driverId) return;
                                    try {
                                      await api.post(`/travels/admin/rides/${t._id}/assign`, { driverId });
                                      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: 'Driver dispatched to ride.', type: 'success' } }));
                                      void fetchAllData();
                                    } catch (error: any) {
                                      window.dispatchEvent(new CustomEvent('showToast', { detail: { message: error.response?.data?.error || 'Dispatch failed.', type: 'error' } }));
                                    }
                                  }}
                                  className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold disabled:opacity-40"
                                >
                                  Dispatch
                                </button>
                              </div>
                            )}
                            {['searching', 'accepted', 'arrived', 'in_progress'].includes(t.status) && (
                              <button className="block mt-2 text-xs text-red-600 underline" onClick={async () => {
                                const reason = window.prompt('Reason for cancelling this cab trip:');
                                if (!reason) return;
                                try { await api.post('/travels/admin/rides/' + t._id + '/cancel', { reason }); setTravels(items => items.map(item => item._id === t._id ? { ...item, status: 'cancelled' } : item)); }
                                catch (error: any) { window.dispatchEvent(new CustomEvent('showToast', { detail: { message: error.response?.data?.error || 'Cancellation failed.', type: 'error' } })); }
                              }}>Cancel trip</button>
                            )}
                          </td>
                          <td className="px-5 sm:px-6 py-4 text-gray-500 text-xs">{new Date(t.createdAt).toLocaleDateString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'store' && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-5 sm:p-6 border-b border-gray-100">
                  <h2 className="text-base sm:text-lg font-bold text-gray-900">Store Orders</h2>
                  <p className="text-xs text-gray-500">Manage pending and completed e-commerce orders.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[800px]">
                    <thead>
                      <tr className="bg-gray-50/80 text-gray-500 text-[11px] uppercase tracking-wider">
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Customer</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Items</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Total Amount</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Status</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Date</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Update Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 text-sm">
                      {storeOrders.length === 0 && (
                        <tr><td colSpan={6} className="px-5 py-8 text-center text-gray-400">No store orders found.</td></tr>
                      )}
                      {storeOrders.map(order => (
                        <tr key={order._id} className="hover:bg-[#FDFAF8] transition-colors">
                          <td className="px-5 sm:px-6 py-4">
                            <p className="font-semibold text-gray-900 text-sm">{order.userId?.name || 'Unknown'}</p>
                            <p className="text-[11px] text-gray-400">{order.userId?.phone}</p>
                          </td>
                          <td className="px-5 sm:px-6 py-4">
                            <div className="text-xs text-gray-700 max-h-16 overflow-y-auto custom-scrollbar">
                              {order.items?.map((item: any, idx: number) => (
                                <div key={idx} className="truncate max-w-[200px]">{item.quantity}x {item.name}</div>
                              ))}
                            </div>
                          </td>
                          <td className="px-5 sm:px-6 py-4 font-bold text-gray-900">₹{order.totalAmount}</td>
                          <td className="px-5 sm:px-6 py-4">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${order.status === 'delivered' ? 'bg-green-50 text-green-700 border-green-100' : order.status === 'shipped' ? 'bg-blue-50 text-blue-700 border-blue-100' : order.status === 'cancelled' ? 'bg-red-50 text-red-700 border-red-100' : 'bg-orange-50 text-orange-700 border-orange-100'}`}>
                              {order.status}
                            </span>
                          </td>
                          <td className="px-5 sm:px-6 py-4 text-gray-500 text-xs">{new Date(order.createdAt).toLocaleDateString()}</td>
                          <td className="px-5 sm:px-6 py-4">
                            <select
                              className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-[#A0684A] bg-white cursor-pointer"
                              value={order.status}
                              onChange={(e) => handleUpdateStoreOrder(order._id, e.target.value)}
                            >
                              <option value="pending">Pending</option>
                              <option value="shipped">Shipped</option>
                              <option value="delivered">Delivered</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'charity' && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-5 sm:p-6 border-b border-gray-100">
                  <h2 className="text-base sm:text-lg font-bold text-gray-900">Charity Donations</h2>
                  <p className="text-xs text-gray-500">Live feed of all global donations to the foundation.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[700px]">
                    <thead>
                      <tr className="bg-gray-50/80 text-gray-500 text-[11px] uppercase tracking-wider">
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Donor</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Cause</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Amount</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Status</th>
                        <th className="px-5 sm:px-6 py-3.5 font-semibold">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 text-sm">
                      {charityDonations.length === 0 && (
                        <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-400">No donations found.</td></tr>
                      )}
                      {charityDonations.map(donation => (
                        <tr key={donation._id} className="hover:bg-[#FDFAF8] transition-colors">
                          <td className="px-5 sm:px-6 py-4">
                            <p className="font-semibold text-gray-900 text-sm">{donation.userId?.name || 'Anonymous'}</p>
                            <p className="text-[11px] text-gray-400">{donation.userId?.phone}</p>
                          </td>
                          <td className="px-5 sm:px-6 py-4 font-medium text-gray-700">{donation.cause}</td>
                          <td className="px-5 sm:px-6 py-4 font-bold text-green-600">₹{donation.amount}</td>
                          <td className="px-5 sm:px-6 py-4">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${donation.status === 'completed' ? 'bg-green-50 text-green-700 border-green-100' : donation.status === 'failed' ? 'bg-red-50 text-red-700 border-red-100' : 'bg-orange-50 text-orange-700 border-orange-100'}`}>
                              {donation.status}
                            </span>
                          </td>
                          <td className="px-5 sm:px-6 py-4 text-gray-500 text-xs">{new Date(donation.createdAt).toLocaleDateString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'leads' && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-teal-50 to-white">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-teal-100 flex items-center justify-center text-teal-600">
                      <i className="fa-solid fa-bullhorn text-xl"></i>
                    </div>
                    <div>
                      <h2 className="text-xl font-black text-gray-900">Service Leads</h2>
                      <p className="text-xs text-gray-500">Form submissions for PAN, Loans, NPS, etc.</p>
                    </div>
                  </div>
                  <div className="bg-teal-100 text-teal-800 font-bold px-3 py-1 rounded-full text-xs">
                    {filteredLeads.length} Total Leads
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider font-bold">
                        <th className="p-4 border-b border-gray-100">Service</th>
                        <th className="p-4 border-b border-gray-100">Customer Details</th>
                        <th className="p-4 border-b border-gray-100">Date Submitted</th>
                        <th className="p-4 border-b border-gray-100">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLeads.map((lead: any) => (
                        <tr key={lead._id} className="hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0">
                          <td className="p-4">
                            <span className="font-bold text-sm text-teal-700 bg-teal-50 px-2 py-1 rounded">{lead.serviceType}</span>
                          </td>
                          <td className="p-4">
                            <p className="font-bold text-sm text-gray-900">{lead.name}</p>
                            <a href={`https://wa.me/91${String(lead.mobile || '').replace(/^\+91/, '')}?text=Hi%20${encodeURIComponent(lead.name || '')},%20we%20received%20your%20request%20for%20${encodeURIComponent(lead.serviceType || '')}.`} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-green-600 hover:underline flex items-center gap-1">
                              <i className="fa-brands fa-whatsapp"></i> {lead.mobile}
                            </a>
                          </td>
                          <td className="p-4 text-xs text-gray-500 font-medium">
                            {new Date(lead.createdAt).toLocaleString()}
                          </td>
                          <td className="p-4">
                            <span className={`px-2 py-1 text-[10px] font-black uppercase rounded-full tracking-wider ${
                              lead.status === 'new' ? 'bg-blue-100 text-blue-700' :
                              lead.status === 'contacted' ? 'bg-yellow-100 text-yellow-700' :
                              lead.status === 'converted' ? 'bg-green-100 text-green-700' :
                              'bg-gray-100 text-gray-700'
                            }`}>
                              {lead.status || 'NEW'}
                            </span>
                          </td>
                        </tr>
                      ))}
                      {filteredLeads.length === 0 && (
                        <tr>
                          <td colSpan={4} className="p-8 text-center text-gray-500 text-sm">No leads submitted yet.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      {reviewPhoto && <div role="dialog" aria-modal="true" aria-label="Submitted profile photo" className="fixed inset-0 z-[110] flex flex-col items-center justify-center bg-black/80 p-4" onKeyDown={event => { if (event.key === 'Escape') setReviewPhoto(null); }}><button type="button" autoFocus aria-label="Close photo" title="Close photo" onClick={() => setReviewPhoto(null)} className="mb-3 flex h-10 w-10 items-center justify-center self-end rounded-lg bg-white text-gray-800"><i aria-hidden="true" className="fas fa-times" /></button><MatrimonyImage src={reviewPhoto.src} alt={reviewPhoto.alt} className="h-[75vh] w-full max-w-3xl object-contain" /></div>}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]">
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl animate-[slideUp_0.3s_ease-out]">
            <h3 className="font-black text-xl mb-1 text-gray-900">{modalType === 'wallet' ? 'Edit Wallet Balance' : modalType === 'portfolio' ? 'Edit Portfolio' : modalType === 'access' ? 'Manage Access & Plan' : 'Create Entity'}</h3>
            <p className="text-xs text-gray-500 mb-5">{modalType === 'wallet' ? `Updating wallet for ${selectedUser?.name}` : modalType === 'portfolio' ? `Updating portfolio for ${selectedUser?.name}` : modalType === 'access' ? `Manage permissions & plan for ${selectedUser?.name} (${selectedUser?.phone || ''})` : ''}</p>

            {modalType === 'access' && (
              <div className="mb-6 space-y-3">
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1 block">Account Role</label>
                  <select value={formData.role} onChange={e => setFormData({ ...formData, role: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-bold text-gray-900 outline-none">
                    <option value="user">Customer (User)</option>
                    <option value="driver">Approved Cab Driver</option>
                    <option value="admin">Administrator</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1 block">APEX Membership Plan</label>
                  <select value={formData.apexPlan} onChange={e => setFormData({ ...formData, apexPlan: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-bold text-gray-900 outline-none">
                    <option value="Free">Free</option>
                    <option value="APEX Plus">APEX Plus</option>
                    <option value="APEX Prime">APEX Prime</option>
                  </select>
                </div>
                {formData.apexPlan !== 'Free' && (
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1 block">Plan Duration (Days)</label>
                    <input type="number" min={1} max={3650} value={formData.planDays} onChange={e => setFormData({ ...formData, planDays: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-bold text-gray-900 outline-none" />
                  </div>
                )}
                <label className="flex items-center gap-2 text-xs font-bold text-red-700 bg-red-50 p-3 rounded-xl border border-red-100 cursor-pointer">
                  <input type="checkbox" checked={formData.isDisabled} onChange={e => setFormData({ ...formData, isDisabled: e.target.checked })} />
                  Disable / Suspend Account Login
                </label>
              </div>
            )}

            {modalType === 'wallet' && (
              <div className="mb-6">
                <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2 block">Amount (₹)</label>
                <input type="number" value={formData.amount} onChange={e => setFormData({ ...formData, amount: e.target.value })} className="w-full bg-gray-50 border border-gray-200 focus:border-[#A0684A] focus:ring-1 focus:ring-[#A0684A] rounded-xl px-4 py-3 font-bold text-gray-900 transition-colors outline-none" placeholder="Enter amount" />
              </div>
            )}

            {modalType === 'portfolio' && (
              <div className="mb-6 space-y-3">
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1 block">Invested Amount (₹)</label>
                  <input type="number" value={formData.amount} onChange={e => setFormData({ ...formData, amount: e.target.value })} className="w-full bg-gray-50 border border-gray-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-4 py-3 font-bold text-gray-900 transition-colors outline-none" placeholder="Total invested" />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1 block">Total Returns (₹)</label>
                  <input type="number" value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} className="w-full bg-gray-50 border border-gray-200 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-xl px-4 py-3 font-bold text-gray-900 transition-colors outline-none" placeholder="Total returns" />
                </div>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setIsModalOpen(false)} className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 py-3 rounded-xl font-bold transition-colors">Cancel</button>
              <button onClick={submitModal} className="flex-1 bg-[#A0684A] hover:bg-[#87563c] text-white py-3 rounded-xl font-bold shadow-lg shadow-[#A0684A]/30 transition-all">Save Changes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
