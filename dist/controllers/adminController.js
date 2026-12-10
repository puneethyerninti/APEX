"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.refundUtilityTransaction = exports.markUtilityManualReview = exports.retryUtilityTransaction = exports.getUtilityTransactions = exports.broadcastMessage = exports.getAllLeads = exports.getAllCharityDonations = exports.updateStoreOrderStatus = exports.getAllStoreOrders = exports.completeTransaction = exports.updateUserWallet = exports.deleteEntity = exports.getAllTransactions = exports.updateUserAccess = exports.getUsersList = exports.updateUserPortfolio = exports.updateApprovalStatus = exports.getPendingApprovals = exports.getDashboardStats = void 0;
const mongoose_1 = __importDefault(require("mongoose"));
const AuthSession_1 = __importDefault(require("../models/AuthSession"));
const MatrimonyPhoto_1 = __importDefault(require("../models/MatrimonyPhoto"));
const User_1 = __importDefault(require("../models/User"));
const Transaction_1 = __importDefault(require("../models/Transaction"));
const Job_1 = __importDefault(require("../models/Job"));
const MatrimonyProfile_1 = __importDefault(require("../models/MatrimonyProfile"));
const matrimonyPhotos_1 = require("../services/matrimonyPhotos");
const Property_1 = __importDefault(require("../models/Property"));
const StoreOrder_1 = __importDefault(require("../models/StoreOrder"));
const CharityDonation_1 = __importDefault(require("../models/CharityDonation"));
const Ride_1 = __importDefault(require("../models/Ride"));
const Lead_1 = __importDefault(require("../models/Lead"));
const Notification_1 = __importDefault(require("../models/Notification"));
const UtilityTransaction_1 = __importDefault(require("../models/UtilityTransaction"));
const notificationController_1 = require("./notificationController");
const firebaseAdmin_1 = require("../firebaseAdmin");
const fulfillmentService_1 = require("../services/fulfillmentService");
const financeController_1 = require("./financeController");
const utilityController_1 = require("./utilityController");
const getDashboardStats = async (req, res) => {
    try {
        const totalUsers = await User_1.default.countDocuments();
        const totalTransactions = await Transaction_1.default.countDocuments();
        const pendingJobs = await Job_1.default.countDocuments({ status: 'pending' });
        const pendingProfiles = await MatrimonyProfile_1.default.countDocuments({ status: 'pending' });
        const pendingRealty = await Property_1.default.countDocuments({ status: 'pending' });
        const totalTravelBookings = await Ride_1.default.countDocuments();
        // Calculate revenue (sum of all credit transactions, or just an example logic)
        const revenueAgg = await Transaction_1.default.aggregate([
            { $match: { status: 'completed' } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);
        const revenue = revenueAgg.length > 0 ? revenueAgg[0].total : 0;
        // Revenue History (last 6 months)
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
        sixMonthsAgo.setDate(1);
        sixMonthsAgo.setHours(0, 0, 0, 0);
        const historyAgg = await Transaction_1.default.aggregate([
            {
                $match: {
                    status: 'completed',
                    createdAt: { $gte: sixMonthsAgo }
                }
            },
            {
                $group: {
                    _id: {
                        year: { $year: "$createdAt" },
                        month: { $month: "$createdAt" }
                    },
                    total: { $sum: "$amount" }
                }
            },
            { $sort: { "_id.year": 1, "_id.month": 1 } }
        ]);
        // Category Distribution
        const categoryAgg = await Transaction_1.default.aggregate([
            { $match: { status: 'completed' } },
            {
                $group: {
                    _id: "$category",
                    total: { $sum: "$amount" },
                    count: { $sum: 1 }
                }
            },
            { $sort: { total: -1 } }
        ]);
        res.json({
            stats: {
                totalUsers,
                totalTransactions,
                revenue,
                pendingJobs,
                pendingProfiles,
                pendingRealty,
                totalTravelBookings,
                revenueHistory: historyAgg,
                categoryDistribution: categoryAgg
            }
        });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error fetching admin stats' });
    }
};
exports.getDashboardStats = getDashboardStats;
const getPendingApprovals = async (req, res) => {
    try {
        const jobs = await Job_1.default.find({ status: 'pending' }).populate('postedBy', 'name phone');
        const profiles = await MatrimonyProfile_1.default.find({ status: 'pending', ownerVerified: true }).populate({ path: 'user', select: 'name phone', match: { isDisabled: { $ne: true } } });
        const realty = await Property_1.default.find({ status: 'pending' }).populate('user', 'name phone');
        res.json({ jobs, profiles: profiles.filter(profile => !!profile.user), realty });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error fetching pending approvals' });
    }
};
exports.getPendingApprovals = getPendingApprovals;
const updateApprovalStatus = async (req, res) => {
    const { type, id, status } = req.body; // type: 'job' | 'profile' | 'realty', status: 'approved' | 'rejected'
    if (!['job', 'profile', 'realty'].includes(type) || !['approved', 'rejected'].includes(status)) {
        return res.status(400).json({ error: 'Invalid parameters' });
    }
    try {
        let userIdToNotify;
        let title = '';
        if (type === 'job') {
            const doc = await Job_1.default.findByIdAndUpdate(id, { status });
            if (doc)
                userIdToNotify = doc.postedBy;
            title = `Job ${status === 'approved' ? 'Approved' : 'Rejected'}`;
        }
        else if (type === 'profile') {
            const version = req.body.reviewVersion;
            if (!Number.isInteger(version) || version < 0)
                return res.status(409).json({ error: 'Refresh the review queue and inspect the current profile before approving it.' });
            const versionFilter = version === 0 ? { $or: [{ reviewVersion: 0 }, { reviewVersion: { $exists: false } }] } : { reviewVersion: version };
            const doc = await MatrimonyProfile_1.default.findOneAndUpdate({ _id: id, ownerVerified: true, status: 'pending', age: { $gte: 18, $lte: 100 }, ...versionFilter }, { $set: { status } }, { returnDocument: 'after' });
            if (!doc)
                return res.status(409).json({ error: 'This profile changed or was already reviewed. Refresh and review its latest details and photos.' });
            if (doc)
                userIdToNotify = doc.user;
            req.app.get('io')?.to('user_' + doc.user).emit('matrimony_profile_changed');
            req.app.get('io')?.emit('matrimony_profiles_changed');
            title = `Matrimony Profile ${status === 'approved' ? 'Approved' : 'Rejected'}`;
        }
        else if (type === 'realty') {
            const doc = await Property_1.default.findByIdAndUpdate(id, { status: status === 'approved' ? 'active' : 'inactive' }, { runValidators: true });
            if (doc)
                userIdToNotify = doc.user;
            title = `Realty Listing ${status === 'approved' ? 'Approved' : 'Rejected'}`;
        }
        if (userIdToNotify) {
            const notification = await (0, notificationController_1.createNotification)(userIdToNotify.toString(), title, `Your ${type} submission has been ${status} by the admin.`, status === 'approved' ? 'success' : 'error');
            const io = req.app.get('io');
            if (io) {
                io.to(`user_${userIdToNotify}`).emit('new_notification', notification);
            }
        }
        req.app.get('io')?.to('admin_room').emit('admin_data_refresh');
        res.json({ message: `${type} successfully ${status}` });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error updating status' });
    }
};
exports.updateApprovalStatus = updateApprovalStatus;
const updateUserPortfolio = async (req, res) => {
    try {
        const { id } = req.params;
        const { portfolioInvested, portfolioReturns } = req.body;
        const user = await User_1.default.findByIdAndUpdate(id, { $set: { portfolioInvested: Number(portfolioInvested) || 0, portfolioReturns: Number(portfolioReturns) || 0 } }, { new: true });
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json({ message: 'Portfolio updated successfully', user });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error updating portfolio' });
    }
};
exports.updateUserPortfolio = updateUserPortfolio;
const getUsersList = async (req, res) => {
    try {
        const users = await User_1.default.find({}, 'name phone email walletBalance portfolioInvested portfolioReturns role isDisabled isOnline vehicleDetails currentLocation apexPlan apexPlanExpiresAt createdAt').sort({ createdAt: -1 });
        res.json({ users });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error fetching users' });
    }
};
exports.getUsersList = getUsersList;
const updateUserAccess = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose_1.default.isValidObjectId(id)) {
            return res.status(400).json({ error: 'Invalid user ID' });
        }
        const requesterId = req.user?.id;
        const { role, isDisabled, apexPlan, planDays } = req.body;
        const target = await User_1.default.findById(id);
        if (!target) {
            return res.status(404).json({ error: 'User not found' });
        }
        const update = {};
        if (role !== undefined) {
            if (!['user', 'driver', 'admin'].includes(role)) {
                return res.status(400).json({ error: 'Invalid role' });
            }
            if (String(id) === String(requesterId) && role !== 'admin') {
                return res.status(400).json({ error: 'You cannot remove your own admin role.' });
            }
            if (target.role === 'driver' && role !== 'driver') {
                const activeRide = await Ride_1.default.exists({ driverId: target._id, status: { $in: ['searching', 'accepted', 'arrived', 'in_progress'] } });
                if (activeRide) {
                    return res.status(409).json({ error: 'Driver has an active trip. Complete or cancel it before changing role.' });
                }
                update.isOnline = false;
            }
            update.role = role;
        }
        if (typeof isDisabled === 'boolean') {
            if (String(id) === String(requesterId) && isDisabled) {
                return res.status(400).json({ error: 'You cannot disable your own admin account.' });
            }
            update.isDisabled = isDisabled;
            if (isDisabled)
                update.isOnline = false;
        }
        if (apexPlan !== undefined) {
            if (!['Free', 'APEX Plus', 'APEX Prime'].includes(apexPlan)) {
                return res.status(400).json({ error: 'Invalid APEX plan' });
            }
            update.apexPlan = apexPlan;
            update.isPremium = apexPlan !== 'Free';
            if (apexPlan === 'Free') {
                update.apexPlanExpiresAt = null;
            }
            else {
                const days = Math.min(3650, Math.max(1, Number(planDays) || 30));
                update.apexPlanExpiresAt = new Date(Date.now() + days * 86400000);
            }
        }
        if (Object.keys(update).length === 0) {
            return res.status(400).json({ error: 'No valid access fields provided' });
        }
        const updated = await User_1.default.findByIdAndUpdate(id, { $set: update }, { new: true, select: 'name phone email walletBalance portfolioInvested portfolioReturns role isDisabled isOnline vehicleDetails currentLocation apexPlan apexPlanExpiresAt createdAt' });
        if (update.isDisabled === true) {
            await AuthSession_1.default.deleteMany({ userId: id });
            req.app.get('io')?.in('user_' + id).disconnectSockets(true);
        }
        req.app.get('io')?.to('admin_room').emit('admin_data_refresh');
        res.json({ success: true, message: 'User access updated successfully', user: updated });
    }
    catch (error) {
        console.error('Error updating user access:', error);
        res.status(500).json({ error: 'Server error updating user access' });
    }
};
exports.updateUserAccess = updateUserAccess;
const getAllTransactions = async (req, res) => {
    try {
        const transactions = await Transaction_1.default.find().populate('user', 'name phone').sort({ createdAt: -1 }).limit(100);
        res.json({ transactions });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error fetching transactions' });
    }
};
exports.getAllTransactions = getAllTransactions;
// Advanced: Delete entities
const deleteEntity = async (req, res) => {
    const { type, id } = req.params;
    try {
        if (type === 'job')
            await Job_1.default.findByIdAndDelete(id);
        else if (type === 'profile')
            await (0, matrimonyPhotos_1.deleteProfileWithPhotos)(String(id));
        else if (type === 'realty')
            await Property_1.default.findByIdAndDelete(id);
        else if (type === 'user') {
            await Promise.all([
                AuthSession_1.default.deleteMany({ userId: id }),
                MatrimonyProfile_1.default.deleteMany({ user: id }),
                MatrimonyPhoto_1.default.deleteMany({ owner: id }),
                User_1.default.findByIdAndDelete(id)
            ]);
            req.app.get('io')?.in('user_' + id).disconnectSockets(true);
        }
        else
            return res.status(400).json({ error: 'Invalid entity type' });
        res.json({ message: `${type} deleted successfully` });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error deleting entity' });
    }
};
exports.deleteEntity = deleteEntity;
// Advanced: Update User Wallet
const updateUserWallet = async (req, res) => {
    const { id } = req.params;
    const { amount } = req.body;
    try {
        await User_1.default.findByIdAndUpdate(id, { walletBalance: amount });
        res.json({ message: 'Wallet updated successfully' });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error updating wallet' });
    }
};
exports.updateUserWallet = updateUserWallet;
// Manually complete a pending transaction (for razorpay.me verification)
const completeTransaction = async (req, res) => {
    const { id } = req.params;
    try {
        const transaction = await Transaction_1.default.findById(id);
        if (!transaction)
            return res.status(404).json({ error: 'Transaction not found' });
        if (transaction.status === 'completed') {
            return res.status(400).json({ error: 'Transaction is already completed' });
        }
        transaction.status = 'completed';
        await transaction.save();
        let fulfillmentData = null;
        if (!transaction.metadata?.fulfilled && transaction.category) {
            try {
                fulfillmentData = await (0, fulfillmentService_1.fulfillOrder)(transaction, req.app.get('io'));
            }
            catch (fulfillErr) {
                return res.json({
                    success: true,
                    message: `Transaction marked completed, but automatic fulfillment reported: ${fulfillErr.message}`,
                    fulfillmentError: fulfillErr.message
                });
            }
        }
        res.json({ success: true, message: 'Transaction manually marked as completed', fulfillmentData });
    }
    catch (error) {
        console.error('Error completing transaction manually:', error);
        res.status(500).json({ error: 'Server error' });
    }
};
exports.completeTransaction = completeTransaction;
// Get all store orders
const getAllStoreOrders = async (req, res) => {
    try {
        const orders = await StoreOrder_1.default.find().populate('userId', 'name phone').sort({ createdAt: -1 });
        res.json({ orders });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error fetching store orders' });
    }
};
exports.getAllStoreOrders = getAllStoreOrders;
// Update store order status
const updateStoreOrderStatus = async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    if (!['pending', 'shipped', 'delivered', 'cancelled'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
    }
    try {
        const order = await StoreOrder_1.default.findByIdAndUpdate(id, { status }, { new: true });
        if (!order)
            return res.status(404).json({ error: 'Order not found' });
        // Send real-time notification
        const notification = await (0, notificationController_1.createNotification)(order.userId.toString(), `Order ${status.charAt(0).toUpperCase() + status.slice(1)}`, `Your store order has been marked as ${status}.`, 'info');
        const io = req.app.get('io');
        if (io) {
            io.to(`user_${order.userId}`).emit('new_notification', notification);
        }
        res.json({ success: true, order });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error updating order status' });
    }
};
exports.updateStoreOrderStatus = updateStoreOrderStatus;
// Get all charity donations
const getAllCharityDonations = async (req, res) => {
    try {
        const donations = await CharityDonation_1.default.find().populate('userId', 'name phone').sort({ createdAt: -1 });
        res.json({ donations });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error fetching charity donations' });
    }
};
exports.getAllCharityDonations = getAllCharityDonations;
// Get all leads
const getAllLeads = async (req, res) => {
    try {
        const leads = await Lead_1.default.find().sort({ createdAt: -1 });
        res.json({ leads });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error fetching leads' });
    }
};
exports.getAllLeads = getAllLeads;
// Global Broadcast Message
const broadcastMessage = async (req, res) => {
    const { title, message, type } = req.body;
    if (!title || !message) {
        return res.status(400).json({ error: 'Title and message are required' });
    }
    try {
        // 1. Fetch all users to create DB notifications and get FCM tokens
        const users = await User_1.default.find({}, '_id fcmTokens');
        // 2. Prepare notifications for DB
        const notificationsToInsert = users.map(user => ({
            user: user._id,
            title,
            message,
            type: type || 'info',
            isRead: false
        }));
        if (notificationsToInsert.length > 0) {
            await Notification_1.default.insertMany(notificationsToInsert);
        }
        // 3. Emit real-time event to active connected clients
        const io = req.app.get('io');
        if (io) {
            io.emit('global_notification', {
                _id: new Date().getTime().toString(), // Client sees this until refresh
                title,
                message,
                type: type || 'info',
                createdAt: new Date().toISOString(),
                isRead: false
            });
        }
        // 4. Send Push Notifications in background
        const allTokens = users.reduce((acc, user) => {
            if (user.fcmTokens && user.fcmTokens.length > 0) {
                return acc.concat(user.fcmTokens);
            }
            return acc;
        }, []);
        if (allTokens.length > 0) {
            (0, firebaseAdmin_1.sendPushNotification)(allTokens, title, message).catch(err => console.error('Broadcast push failed:', err));
        }
        res.json({ success: true, message: 'Broadcast sent to all active users and saved to database' });
    }
    catch (error) {
        console.error('Error broadcasting message:', error);
        res.status(500).json({ error: 'Server error' });
    }
};
exports.broadcastMessage = broadcastMessage;
const getUtilityTransactions = async (req, res) => {
    try {
        const status = req.query.status;
        const filter = status ? { status } : {};
        const transactions = await UtilityTransaction_1.default.find(filter).sort({ createdAt: -1 }).limit(200);
        res.json({ success: true, transactions });
    }
    catch (error) {
        console.error('Error fetching utility transactions:', error);
        res.status(500).json({ error: 'Server error fetching utility transactions' });
    }
};
exports.getUtilityTransactions = getUtilityTransactions;
const retryUtilityTransaction = async (req, res) => {
    const id = String(req.params.id);
    try {
        const utilityTx = await UtilityTransaction_1.default.findById(id);
        if (!utilityTx)
            return res.status(404).json({ error: 'Utility transaction not found' });
        if (['eko_success', 'refunded'].includes(utilityTx.status)) {
            return res.status(400).json({ error: 'Transaction is already final' });
        }
        const paymentTx = await Transaction_1.default.findOne({ razorpayOrderId: utilityTx.razorpayOrderId });
        if (!paymentTx || paymentTx.status !== 'completed') {
            return res.status(400).json({ error: 'Payment transaction is not completed' });
        }
        await Transaction_1.default.findByIdAndUpdate(paymentTx._id, {
            $unset: {
                'metadata.fulfillmentQueued': '',
                'metadata.fulfillmentQueuedAt': '',
                'metadata.fulfillmentError': '',
                'metadata.fulfillmentFailedAt': ''
            }
        });
        const refreshed = await Transaction_1.default.findById(paymentTx._id);
        setImmediate(async () => {
            try {
                await (0, fulfillmentService_1.fulfillOrder)(refreshed, req.app.get('io'));
            }
            catch (error) {
                console.error(`Admin retry failed for utility transaction ${id}:`, error);
            }
        });
        await (0, utilityController_1.updateUtilityTransactionStatus)(id, 'fulfillment_pending', 'Admin retry queued', {}, req.app.get('io'));
        res.json({ success: true, message: 'Utility fulfillment retry queued' });
    }
    catch (error) {
        console.error('Error retrying utility transaction:', error);
        res.status(500).json({ error: 'Server error retrying utility transaction' });
    }
};
exports.retryUtilityTransaction = retryUtilityTransaction;
const markUtilityManualReview = async (req, res) => {
    const id = String(req.params.id);
    const { reason } = req.body;
    try {
        const transaction = await (0, utilityController_1.updateUtilityTransactionStatus)(id, 'manual_review', reason || 'Marked for manual review by admin', {}, req.app.get('io'));
        if (!transaction)
            return res.status(404).json({ error: 'Utility transaction not found' });
        res.json({ success: true, transaction });
    }
    catch (error) {
        console.error('Error marking utility manual review:', error);
        res.status(500).json({ error: 'Server error updating utility transaction' });
    }
};
exports.markUtilityManualReview = markUtilityManualReview;
const refundUtilityTransaction = async (req, res) => {
    const id = String(req.params.id);
    try {
        const utilityTx = await UtilityTransaction_1.default.findById(id);
        if (!utilityTx)
            return res.status(404).json({ error: 'Utility transaction not found' });
        const paymentTx = await Transaction_1.default.findOne({ razorpayOrderId: utilityTx.razorpayOrderId });
        if (!paymentTx?.razorpayPaymentId) {
            return res.status(400).json({ error: 'Razorpay payment id not found' });
        }
        await (0, utilityController_1.updateUtilityTransactionStatus)(id, 'refund_pending', 'Admin refund initiated', {}, req.app.get('io'));
        const refund = await (0, financeController_1.getRazorpay)().payments.refund(paymentTx.razorpayPaymentId, {
            amount: Math.round(paymentTx.amount * 100),
            notes: {
                reason: 'Utility service failed',
                utilityTransactionId: id
            }
        });
        await Transaction_1.default.findByIdAndUpdate(paymentTx._id, {
            $set: {
                status: 'refunded',
                'metadata.refundInfo': {
                    refundId: refund.id,
                    status: refund.status || 'processed',
                    refundedAt: new Date()
                }
            }
        });
        const transaction = await (0, utilityController_1.updateUtilityTransactionStatus)(id, 'refunded', 'Payment refunded', {
            refundStatus: refund.status || 'processed',
            'metadata.refundInfo': refund
        }, req.app.get('io'));
        res.json({ success: true, transaction, refund });
    }
    catch (error) {
        console.error('Error refunding utility transaction:', error);
        await (0, utilityController_1.updateUtilityTransactionStatus)(id, 'manual_review', error.message || 'Refund failed and needs review', {}, req.app.get('io'));
        res.status(500).json({ error: error.message || 'Server error refunding utility transaction' });
    }
};
exports.refundUtilityTransaction = refundUtilityTransaction;
