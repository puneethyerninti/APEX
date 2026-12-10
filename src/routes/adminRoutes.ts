import express from 'express';
import { 
  getDashboardStats, 
  getPendingApprovals, 
  updateApprovalStatus, 
  getUsersList,
  updateUserAccess,
  getAllTransactions,
  deleteEntity,
  updateUserWallet,
  updateUserPortfolio,
  completeTransaction,
  getAllStoreOrders,
  updateStoreOrderStatus,
  getAllCharityDonations,
  broadcastMessage,
  getAllLeads,
  getUtilityTransactions,
  retryUtilityTransaction,
  markUtilityManualReview,
  refundUtilityTransaction
} from '../controllers/adminController';
import { requireAdmin } from '../middleware/authMiddleware';

const router = express.Router();

router.use(requireAdmin);

router.get('/stats', getDashboardStats);
router.get('/approvals', getPendingApprovals);
router.post('/approvals/status', updateApprovalStatus);
router.get('/users', getUsersList);
router.put('/users/:id/access', updateUserAccess);
router.get('/transactions', getAllTransactions);
router.delete('/:type/:id', deleteEntity);
router.post('/users/:id/wallet', updateUserWallet);
router.post('/users/:id/portfolio', updateUserPortfolio);
router.put('/transactions/:id/complete', completeTransaction);

// New Routes
router.get('/store-orders', getAllStoreOrders);
router.put('/store-orders/:id/status', updateStoreOrderStatus);
router.get('/charity-donations', getAllCharityDonations);
router.post('/broadcast', broadcastMessage);
router.get('/leads', getAllLeads);
router.get('/utility-transactions', getUtilityTransactions);
router.post('/utility-transactions/:id/retry', retryUtilityTransaction);
router.post('/utility-transactions/:id/manual-review', markUtilityManualReview);
router.post('/utility-transactions/:id/refund', refundUtilityTransaction);

export default router;
