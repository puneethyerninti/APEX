import { Request, Response } from 'express';
import mongoose from 'mongoose';
import User from '../models/User';
import Ride from '../models/Ride';
import CabQuote from '../models/CabQuote';
import RideSlot from '../models/RideSlot';
import Transaction from '../models/Transaction';
import { getRazorpay } from './financeController';
import { activeStatuses, validLocation, faresForDistance, canTransition } from '../services/cabPolicy';
import { getCabRoute } from '../services/cabRouting';

const identity = (req: Request) => (req as any).user.id;
const driverFields = 'name phone vehicleDetails currentLocation';
const fail = (res: Response, error: any) => res.status(error.code === 11000 ? 409 : error.httpStatus || 503)
  .json({ code: typeof error.code === 'string' ? error.code : undefined, error: error.code === 11000 ? 'Another booking or acceptance is already in progress. Refresh to continue.' : error.message || 'Cab service temporarily unavailable' });
const reject = (message: string, httpStatus = 409): never => { throw Object.assign(new Error(message), { httpStatus }); };
const emitRide = (req: Request, ride: any) => {
  const io = req.app.get('io');
  io?.to('user_' + ride.userId.toString()).emit('ride_status_update', ride);
  if (ride.driverId) io?.to('user_' + (ride.driverId._id || ride.driverId).toString()).emit('ride_status_update', ride);
};
const populateRide = (ride: any) => ride.populate('driverId', driverFields);

// Old ticket orders must not fabricate a booking or ticket.
export const handleTravelBooking = async (_userId: string, _metadata: any): Promise<any> => {
  throw new Error('Ticket services are unavailable. Contact support for any previously collected payment.');
};

export const expireSearches = async () => {
  const stale = await Ride.find({ status: 'searching', $or: [{ expiresAt: { $lte: new Date() } }, { expiresAt: { $exists: false }, createdAt: { $lte: new Date(Date.now() - 5 * 60000) } }] }).limit(100);
  for (const ride of stale) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const changed = await Ride.findOneAndUpdate({ _id: ride._id, status: 'searching' },
          { $set: { status: 'cancelled' }, $push: { statusHistory: { status: 'cancelled', actor: 'system', at: new Date(), reason: 'No driver accepted before search expired' } } }, { session });
        if (changed) await RideSlot.deleteMany({ rideId: ride._id }, { session });
      });
    } finally { await session.endSession(); }
  }
};

export const calculateFare = async (req: Request, res: Response) => {
  try {
    const { pickup, dropoff } = req.body;
    if (![pickup, dropoff].every(validLocation)) reject('Select pickup and destination inside Visakhapatnam.', 400);
    if (![pickup, dropoff].every(p => typeof p.address === 'string' && p.address.trim().length >= 3 && p.address.length <= 500)) reject('Select complete addresses.', 400);
    const route = await getCabRoute(pickup, dropoff);
    const fares = faresForDistance(route.distance);
    const quote = await CabQuote.create({
      userId: identity(req), pickup, dropoff, fares, distance: route.distance, duration: route.duration,
      path: route.geometry, expiresAt: new Date(Date.now() + 5 * 60000)
    });
    res.json({ quote });
  } catch (error) { fail(res, error); }
};

export const requestRide = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  try {
    const { quoteId, vehicleType, paymentMethod } = req.body;
    if (!mongoose.isValidObjectId(quoteId) || !['mini', 'xl'].includes(vehicleType) || !['cash', 'online'].includes(paymentMethod)) reject('Invalid cab selection.', 400);
    let ride: any;
    await expireSearches();
    await session.withTransaction(async () => {
      ride = await Ride.findOne({ userId: identity(req), quoteId }).session(session);
      if (ride) return;
      const quote: any = await CabQuote.findOne({ _id: quoteId, userId: identity(req), expiresAt: { $gt: new Date() } }).session(session);
      if (!quote) reject('Fare quote expired. Please refresh your route.', 400);
      if (await Ride.exists({ $or: [{ userId: identity(req) }, { driverId: identity(req) }], status: { $in: activeStatuses } }).session(session)) reject('You already have an active ride.');
      if (await Ride.exists({ userId: identity(req), status: 'completed', paymentMethod: 'online', paymentStatus: 'unpaid' }).session(session)) reject('Please pay your previous trip before booking again.');
      const id = new mongoose.Types.ObjectId();
      await RideSlot.create([{ _id: 'account:' + identity(req), rideId: id }], { session });
      [ride] = await Ride.create([{
        _id: id, userId: identity(req), quoteId, pickup: quote.pickup, dropoff: quote.dropoff,
        fare: (quote.fares as any)[vehicleType], distance: quote.distance, duration: quote.duration, path: quote.path,
        vehicleType, paymentMethod, paymentStatus: 'unpaid', status: 'searching', expiresAt: new Date(Date.now() + 5 * 60000),
        statusHistory: [{ status: 'searching', actor: identity(req), at: new Date() }]
      }], { session });
    });
    res.status(201).json({ ride: await populateRide(ride) });
  } catch (error) { fail(res, error); } finally { await session.endSession(); }
};

export const getActiveRide = async (req: Request, res: Response) => {
  try {
    await expireSearches();
    const ride = await Ride.findOne({
      $and: [{ $or: [{ userId: identity(req) }, { driverId: identity(req) }] },
        { $or: [{ status: { $in: activeStatuses } }, { userId: identity(req), status: 'completed', paymentMethod: 'online', paymentStatus: 'unpaid' }] }]
    }).sort({ createdAt: -1 }).populate('driverId', driverFields);
    res.json({ ride });
  } catch (error) { fail(res, error); }
};

export const getRide = async (req: Request, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) reject('Invalid ride ID', 400);
    const ride = await Ride.findOne({ _id: req.params.id, $or: [{ userId: identity(req) }, { driverId: identity(req) }] }).populate('driverId', driverFields);
    if (!ride) reject('Ride not found', 404);
    res.json({ ride });
  } catch (error) { fail(res, error); }
};

export const getUserBookings = async (req: Request, res: Response) => {
  try {
    if (req.params.userId && req.params.userId !== identity(req)) reject('Not authorized', 403);
    const bookings = await Ride.find({ $or: [{ userId: identity(req) }, { driverId: identity(req) }] })
      .sort({ createdAt: -1 }).limit(100).populate('driverId', driverFields);
    res.json({ bookings });
  } catch (error) { fail(res, error); }
};
export const getAllBookingsAdmin = async (_req: Request, res: Response) => {
  try {
    const rides = await Ride.find().sort({ createdAt: -1 }).limit(200).populate('userId', 'name phone').populate('driverId', driverFields);
    res.json({ bookings: rides.map(ride => ({ ...ride.toObject(), user: ride.userId, type: 'cab', amount: ride.fare, origin: ride.pickup.address, destination: ride.dropoff.address })) });
  } catch (error) { fail(res, error); }
};

const approvedDriver = async (req: Request) => {
  const user = await User.findById(identity(req));
  if (!user || user.role !== 'driver') reject('Approved driver access required', 403);
  if (!user!.vehicleDetails?.type || !user!.vehicleDetails.plate) reject('Support must configure your approved vehicle before you go online.', 403);
  return user!;
};
export const getDriverRequests = async (req: Request, res: Response) => {
  try {
    const driver = await approvedDriver(req);
    await expireSearches();
    const fresh = driver.isOnline && driver.currentLocation?.updatedAt && driver.currentLocation.updatedAt.getTime() > Date.now() - 45000;
    const busy = await Ride.exists({ driverId: driver._id, status: { $in: activeStatuses } });
    const rides = fresh && !busy ? await Ride.find({ status: 'searching', vehicleType: driver.vehicleDetails?.type, expiresAt: { $gt: new Date() } }).sort({ createdAt: 1 }).limit(50) : [];
    res.json({ rides, isOnline: !!fresh, vehicle: driver.vehicleDetails });
  } catch (error) { fail(res, error); }
};
export const updateRideStatus = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  try {
    const { status, cashCollected } = req.body;
    if (!mongoose.isValidObjectId(req.params.id)) reject('Invalid ride ID', 400);
    let changed: any;
    await session.withTransaction(async () => {
      const ride = await Ride.findById(req.params.id).session(session);
      if (!ride) reject('Ride not found', 404);
      const trip = ride!;
      if (status === 'accepted') {
        const driver = await approvedDriver(req);
        if (trip.userId.toString() === identity(req)) reject('You cannot accept your own ride.', 403);
        if (trip.status !== 'searching' || !trip.expiresAt || trip.expiresAt <= new Date()) reject('This request is no longer available.');
        if (!driver.isOnline || !driver.currentLocation?.updatedAt || driver.currentLocation.updatedAt.getTime() < Date.now() - 45000) reject('Go online with a current GPS location first.');
        if (trip.vehicleType !== driver.vehicleDetails?.type) reject('This request requires a different vehicle.', 403);
        if (await Ride.exists({ driverId: driver._id, status: { $in: activeStatuses } }).session(session)) reject('Finish your active trip first.');
        await RideSlot.create([{ _id: 'account:' + identity(req), rideId: trip._id }], { session });
      } else if (!canTransition(trip.status, status, trip.driverId?.toString() === identity(req), trip.userId.toString() === identity(req))) {
        reject('This trip transition is not permitted.', 403);
      }
      if (status === 'completed' && trip.paymentMethod === 'cash' && cashCollected !== true) reject('Confirm cash collection before completing this trip.', 400);
      const update: any = { status };
      if (status === 'accepted') update.driverId = identity(req);
      if (status === 'completed' && trip.paymentMethod === 'cash') {
        update.paymentStatus = 'paid';
        const cashId = new mongoose.Types.ObjectId();
        update.paymentTransactionId = cashId;
        await Transaction.create([{ _id: cashId, user: trip.userId, amount: trip.fare, type: 'debit', category: 'cab_cash', status: 'completed', referenceId: 'Cab ' + trip._id,
          metadata: { fulfilled: true, rideId: trip._id.toString(), paymentMethod: 'cash', collectedBy: identity(req), collectedAt: new Date() } }], { session });
      }
      changed = await Ride.findOneAndUpdate({ _id: trip._id, status: trip.status },
        { $set: update, $push: { statusHistory: { status, actor: identity(req), at: new Date() } } }, { session, new: true });
      if (!changed) reject('Trip changed. Refresh and try again.');
      if (['completed', 'cancelled'].includes(status)) await RideSlot.deleteMany({ rideId: trip._id }, { session });
    });
    await populateRide(changed);
    emitRide(req, changed);
    res.json({ ride: changed });
  } catch (error) { fail(res, error); } finally { await session.endSession(); }
};
export const updateDriverStatus = async (req: Request, res: Response) => {
  try {
    const driver = await approvedDriver(req);
    const { isOnline, lat, lng, heading } = req.body;
    if (typeof isOnline !== 'boolean') reject('Specify online status.', 400);
    if (isOnline && !validLocation({ lat, lng })) reject('A current Visakhapatnam GPS location is required.', 400);
    driver.isOnline = isOnline;
    if (isOnline) driver.currentLocation = { lat, lng, heading: Number.isFinite(heading) ? heading : 0, updatedAt: new Date() };
    await driver.save();
    const ride = await Ride.findOne({ driverId: driver._id, status: { $in: ['accepted', 'arrived', 'in_progress'] } });
    if (ride && isOnline) req.app.get('io')?.to('user_' + ride.userId).emit('ride_location_update', { rideId: ride._id, lat, lng, heading: driver.currentLocation?.heading });
    res.json({ isOnline: driver.isOnline });
  } catch (error) { fail(res, error); }
};

export const createCabPaymentOrder = async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid ride ID' });
  const session = await mongoose.startSession();
  let transaction: any;
  let creating = false;
  try {
    const provider = getRazorpay();
    await session.withTransaction(async () => {
      creating = false;
      const ride = await Ride.findOne({ _id: req.params.id, userId: identity(req), status: 'completed', paymentMethod: 'online', paymentStatus: 'unpaid' }).session(session);
      if (!ride) reject('No payable trip found.', 404);
      if (ride!.paymentTransactionId) {
        transaction = await Transaction.findById(ride!.paymentTransactionId).session(session);
        return;
      }
      const id = new mongoose.Types.ObjectId();
      [transaction] = await Transaction.create([{ _id: id, user: identity(req), amount: ride!.fare, type: 'debit', category: 'cab_payment', status: 'pending', referenceId: 'Cab ' + ride!._id, metadata: { rideId: ride!._id.toString(), orderCreatingAt: new Date() } }], { session });
      await Ride.updateOne({ _id: ride!._id }, { $set: { paymentTransactionId: id } }, { session });
      creating = true;
    });
    if (!transaction) reject('Payment record needs support review.', 409);
    if (!transaction.razorpayOrderId && !creating) reject('Payment order is processing or needs support review. Do not pay again.', 409);
    if (creating) {
      const order = await provider.orders.create({ amount: Math.round(transaction.amount * 100), currency: 'INR', receipt: transaction._id.toString(), notes: { rideId: transaction.metadata.rideId } });
      transaction.razorpayOrderId = order.id;
      await transaction.save();
    }
    res.json({ orderId: transaction.razorpayOrderId, amount: Math.round(transaction.amount * 100), currency: 'INR', keyId: process.env.RAZORPAY_KEY_ID });
  } catch (error) { fail(res, error); } finally { await session.endSession(); }
};

export const fulfillCabPayment = async (transaction: any, io?: any) => {
  const session = await mongoose.startSession();
  let result: any;
  try {
    await session.withTransaction(async () => {
      const tx = await Transaction.findOne({ _id: transaction._id, status: 'completed', category: 'cab_payment' }).session(session);
      if (!tx) throw new Error('Captured cab payment required');
      if (tx.metadata?.fulfilled) { result = tx.metadata.fulfillmentResult; return; }
      const ride = await Ride.findOne({ _id: tx.metadata?.rideId, userId: tx.user, paymentTransactionId: tx._id, status: 'completed', paymentMethod: 'online', fare: tx.amount }).session(session);
      if (!ride) throw new Error('Cab payment requires support reconciliation');
      ride!.paymentStatus = 'paid';
      await ride!.save({ session });
      result = { rideId: ride!._id.toString(), paid: true, amount: tx.amount };
      await Transaction.updateOne({ _id: tx._id }, { $set: { 'metadata.fulfilled': true, 'metadata.fulfilledAt': new Date(), 'metadata.fulfillmentResult': result } }, { session });
    });
  } finally { await session.endSession(); }
  io?.to('user_' + transaction.user).emit('cab_payment_update', result);
  return result;
};

export const reconcileCabPayments = async (io?: any) => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return;
  const transactions = await Transaction.find({ category: 'cab_payment', status: { $in: ['pending', 'completed'] }, 'metadata.fulfilled': { $ne: true },
    $or: [{ 'metadata.reconcileAfter': { $exists: false } }, { 'metadata.reconcileAfter': { $lte: new Date() } }] }).sort({ createdAt: 1 }).limit(20);
  for (const tx of transactions) {
    try {
      await Transaction.updateOne({ _id: tx._id }, { $set: { 'metadata.reconcileAfter': new Date(Date.now() + 5 * 60000) } });
      if (!tx.razorpayOrderId) {
        await Transaction.updateOne({ _id: tx._id }, { $set: { 'metadata.manualReview': true, 'metadata.reviewReason': 'Order creation interrupted. Verify receipt with Razorpay before issuing another order.' } });
        continue;
      }
      if (tx.status === 'pending') {
        const payments = await getRazorpay().orders.fetchPayments(tx.razorpayOrderId);
        const payment = payments.items?.find((p: any) => p.status === 'captured' && p.order_id === tx.razorpayOrderId && p.currency === 'INR' && Number(p.amount) === Math.round(tx.amount * 100) && Number(p.amount_refunded || 0) === 0);
        if (!payment) continue;
        const captured = await Transaction.findOneAndUpdate({ _id: tx._id, status: 'pending' }, { $set: { status: 'completed', razorpayPaymentId: payment.id } }, { new: true });
        if (!captured) continue;
        await fulfillCabPayment(captured, io);
      } else { await fulfillCabPayment(tx, io); }
    } catch (error: any) {
      await Transaction.updateOne({ _id: tx._id }, { $set: { 'metadata.manualReview': true, 'metadata.reviewReason': error.message } });
    }
  }
};

export const configureDriver = async (req: Request, res: Response) => {
  try {
    const { type, plate, make, model, color } = req.body;
    if (!['mini', 'xl'].includes(type) || ![plate, make, model].every(v => typeof v === 'string' && v.trim().length >= 2 && v.length <= 80)) reject('Approved vehicle type, plate, make and model are required.', 400);
    const driver = await User.findById(req.params.id);
    if (!driver || driver.role === 'admin') reject('Eligible driver account not found.', 404);
    if (driver!.role !== 'driver' && req.body.approved !== true) reject('Confirm driver approval first.', 400);
    if (driver!.isOnline) reject('Driver must go offline before changing vehicle details.');
    if (await Ride.exists({ $or: [{ driverId: driver!._id }, { userId: driver!._id }], status: { $in: activeStatuses } })) reject('Finish the active trip before changing vehicle details.');
    driver!.vehicleDetails = { type, plate: plate.trim().toUpperCase(), make: make.trim(), model: model.trim(), color: typeof color === 'string' ? color.slice(0, 40) : '' };
    driver!.role = 'driver';
    driver!.isOnline = false;
    await driver!.save();
    res.json({ vehicle: driver!.vehicleDetails });
  } catch (error) { fail(res, error); }
};

export const cancelRideAdmin = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  try {
    const { reason } = req.body;
    if (!mongoose.isValidObjectId(req.params.id) || typeof reason !== 'string' || reason.trim().length < 5 || reason.length > 500) reject('A valid ride and cancellation reason are required.', 400);
    let ride: any;
    await session.withTransaction(async () => {
      ride = await Ride.findOneAndUpdate({ _id: req.params.id, status: { $in: activeStatuses }, paymentStatus: { $ne: 'paid' } },
        { $set: { status: 'cancelled' }, $push: { statusHistory: { status: 'cancelled', actor: identity(req), at: new Date(), reason: reason.trim() } } }, { session, new: true });
      if (!ride) reject('Only active unpaid trips can be cancelled by support.');
      await RideSlot.deleteMany({ rideId: ride._id }, { session });
    });
    emitRide(req, ride);
    res.json({ ride });
  } catch (error) { fail(res, error); } finally { await session.endSession(); }
};

export const getDriversAdmin = async (_req: Request, res: Response) => {
  try {
    const drivers = await User.find(
      { role: 'driver' },
      'name phone isOnline isDisabled vehicleDetails currentLocation createdAt'
    ).sort({ isOnline: -1, updatedAt: -1 });
    const activeRides = await Ride.find({ status: { $in: activeStatuses }, driverId: { $ne: null } })
      .populate('userId', 'name phone')
      .select('userId driverId status pickup dropoff fare vehicleType paymentMethod createdAt');
    const rideByDriver = new Map<string, any>();
    for (const r of activeRides) {
      if (r.driverId) rideByDriver.set(String(r.driverId), r);
    }
    const now = Date.now();
    res.json({
      drivers: drivers.map((d: any) => {
        const obj = d.toObject();
        const updatedAt = obj.currentLocation?.updatedAt ? new Date(obj.currentLocation.updatedAt).getTime() : 0;
        const liveOnline = Boolean(obj.isOnline && !obj.isDisabled && updatedAt > now - 45000);
        return { ...obj, liveOnline, activeRide: rideByDriver.get(String(obj._id)) || null };
      })
    });
  } catch (error) { fail(res, error); }
};

export const assignRideAdmin = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  try {
    const { driverId } = req.body;
    if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(driverId)) {
      reject('Valid ride and driver IDs are required.', 400);
    }
    let assigned: any;
    await session.withTransaction(async () => {
      const ride = await Ride.findById(req.params.id).session(session);
      if (!ride) reject('Ride not found.', 404);
      if (ride!.status !== 'searching' || (ride!.expiresAt && ride!.expiresAt <= new Date())) {
        reject('Only active searching rides can be dispatched.');
      }
      const driver = await User.findById(driverId).session(session);
      if (!driver || driver.role !== 'driver' || driver.isDisabled || !driver.vehicleDetails?.plate) {
        reject('Select an active approved driver with a verified vehicle.', 400);
      }
      if (!driver!.isOnline || !driver!.currentLocation?.updatedAt || driver!.currentLocation.updatedAt.getTime() < Date.now() - 120000) {
        reject('Driver must be online with a recent GPS location.');
      }
      if (String(ride!.userId) === String(driver!._id)) {
        reject('A driver cannot be assigned to their own ride request.', 400);
      }
      if (await Ride.exists({ driverId: driver!._id, status: { $in: activeStatuses } }).session(session)) {
        reject('Selected driver already has an active trip.');
      }
      await RideSlot.create([{ _id: 'account:' + driver!._id, rideId: ride!._id }], { session });
      assigned = await Ride.findOneAndUpdate(
        { _id: ride!._id, status: 'searching' },
        {
          $set: { status: 'accepted', driverId: driver!._id },
          $push: { statusHistory: { status: 'accepted', actor: identity(req), at: new Date(), reason: 'Dispatched by admin' } }
        },
        { session, new: true }
      );
      if (!assigned) reject('Trip status changed. Refresh and try again.');
    });
    await populateRide(assigned);
    emitRide(req, assigned);
    res.json({ ride: assigned });
  } catch (error) { fail(res, error); } finally { await session.endSession(); }
};
