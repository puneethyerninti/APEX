const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const http = require('node:http');

const User = require('../dist/models/User').default;
const AuthSession = require('../dist/models/AuthSession').default;
const Ride = require('../dist/models/Ride').default;
const RideSlot = require('../dist/models/RideSlot').default;
const adminController = require('../dist/controllers/adminController');
const travelsController = require('../dist/controllers/travelsController');

const restores = [];
function stub(obj, key, value) {
  const prev = obj[key];
  obj[key] = value;
  restores.push(() => { obj[key] = prev; });
}

afterEach(() => {
  while (restores.length) restores.pop()();
});

function resMock() {
  return {
    code: 200,
    body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; }
  };
}

test('admin cannot remove own admin role or disable own account', async () => {
  const adminId = String(new mongoose.Types.ObjectId());
  stub(User, 'findById', async () => ({ _id: adminId, role: 'admin' }));

  const r1 = resMock();
  await adminController.updateUserAccess(
    { params: { id: adminId }, user: { id: adminId }, body: { role: 'user' }, app: { get: () => null } },
    r1
  );
  assert.equal(r1.code, 400);
  assert.match(r1.body.error, /own admin role/i);

  const r2 = resMock();
  await adminController.updateUserAccess(
    { params: { id: adminId }, user: { id: adminId }, body: { isDisabled: true }, app: { get: () => null } },
    r2
  );
  assert.equal(r2.code, 400);
  assert.match(r2.body.error, /own admin account/i);
});

test('disabling user revokes sessions, disconnects sockets, and updates access', async () => {
  const adminId = String(new mongoose.Types.ObjectId());
  const targetId = String(new mongoose.Types.ObjectId());
  let deletedSessionsFor = null;
  let disconnectedRoom = null;

  stub(User, 'findById', async () => ({ _id: targetId, role: 'driver' }));
  stub(Ride, 'exists', async () => null);
  stub(User, 'findByIdAndUpdate', async (_id, update) => ({
    _id: targetId,
    role: update.$set.role,
    isDisabled: update.$set.isDisabled,
    isOnline: update.$set.isOnline,
    apexPlan: update.$set.apexPlan
  }));
  stub(AuthSession, 'deleteMany', async q => { deletedSessionsFor = q.userId; });

  const io = {
    in(room) {
      return { disconnectSockets() { disconnectedRoom = room; } };
    },
    to() { return { emit() {} }; }
  };

  const r = resMock();
  await adminController.updateUserAccess(
    { params: { id: targetId }, user: { id: adminId }, body: { role: 'user', isDisabled: true, apexPlan: 'APEX Prime', planDays: 30 }, app: { get: () => io } },
    r
  );
  assert.equal(r.code, 200);
  assert.equal(r.body.success, true);
  assert.equal(r.body.user.role, 'user');
  assert.equal(r.body.user.isDisabled, true);
  assert.equal(r.body.user.isOnline, false);
  assert.equal(deletedSessionsFor, targetId);
  assert.equal(disconnectedRoom, 'user_' + targetId);
});

test('getDriversAdmin computes liveOnline status from GPS recency and attaches activeRide', async () => {
  const driverOnlineId = new mongoose.Types.ObjectId();
  const driverStaleId = new mongoose.Types.ObjectId();
  const riderId = new mongoose.Types.ObjectId();

  stub(User, 'find', () => ({
    sort: async () => [
      { toObject: () => ({ _id: driverOnlineId, name: 'Online Driver', isOnline: true, isDisabled: false, currentLocation: { lat: 17.7, lng: 83.2, updatedAt: new Date() } }) },
      { toObject: () => ({ _id: driverStaleId, name: 'Stale Driver', isOnline: true, isDisabled: false, currentLocation: { lat: 17.7, lng: 83.2, updatedAt: new Date(Date.now() - 120000) } }) }
    ]
  }));
  stub(Ride, 'find', () => ({
    populate() { return this; },
    select: async () => [{ _id: new mongoose.Types.ObjectId(), driverId: driverOnlineId, userId: { _id: riderId, name: 'Rider A' }, status: 'accepted', fare: 150 }]
  }));

  const r = resMock();
  await travelsController.getDriversAdmin({}, r);
  assert.equal(r.code, 200);
  assert.equal(r.body.drivers.length, 2);
  assert.equal(r.body.drivers[0].liveOnline, true);
  assert.equal(r.body.drivers[0].activeRide.status, 'accepted');
  assert.equal(r.body.drivers[1].liveOnline, false);
  assert.equal(r.body.drivers[1].activeRide, null);
});

test('assignRideAdmin atomically dispatches online approved driver to searching ride', async () => {
  const adminId = new mongoose.Types.ObjectId();
  const riderId = new mongoose.Types.ObjectId();
  const driverId = new mongoose.Types.ObjectId();
  const rideId = new mongoose.Types.ObjectId();

  const session = { async withTransaction(cb) { await cb(); }, async endSession() {} };
  stub(mongoose, 'startSession', async () => session);
  stub(Ride, 'findById', () => ({
    session: async () => ({ _id: rideId, userId: riderId, status: 'searching', expiresAt: new Date(Date.now() + 60000) })
  }));
  stub(User, 'findById', () => ({
    session: async () => ({ _id: driverId, role: 'driver', isDisabled: false, isOnline: true, vehicleDetails: { plate: 'AP31AB1234', type: 'mini' }, currentLocation: { lat: 17.7, lng: 83.2, updatedAt: new Date() } })
  }));
  stub(Ride, 'exists', () => ({ session: async () => null }));
  stub(RideSlot, 'create', async () => [{}]);
  const updatedRide = { _id: rideId, userId: riderId, driverId, status: 'accepted', async populate() { return this; } };
  stub(Ride, 'findOneAndUpdate', async () => updatedRide);

  const emitted = [];
  const io = { to(room) { return { emit(evt, payload) { emitted.push({ room, evt, status: payload.status }); } }; } };

  const r = resMock();
  await travelsController.assignRideAdmin(
    { params: { id: String(rideId) }, user: { id: String(adminId) }, body: { driverId: String(driverId) }, app: { get: () => io } },
    r
  );
  assert.equal(r.code, 200);
  assert.equal(r.body.ride.status, 'accepted');
  assert.equal(emitted.length, 2);
});
