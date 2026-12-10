"use client";
import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { cabError } from '@/services/cabs';

interface DriverEntry {
  _id: string;
  name: string;
  phone?: string;
  isOnline?: boolean;
  liveOnline?: boolean;
  isDisabled?: boolean;
  vehicleDetails?: { type?: 'mini' | 'xl'; plate?: string; make?: string; model?: string; color?: string };
  currentLocation?: { lat: number; lng: number; updatedAt?: string };
  activeRide?: { _id: string; status: string; fare: number; userId?: { name?: string; phone?: string }; pickup?: { address?: string }; dropoff?: { address?: string } } | null;
}

export default function CabDriverAdmin({ onSaved }: { onSaved?: () => void }) {
  const [users, setUsers] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<DriverEntry[]>([]);
  const [nowMs, setNowMs] = useState(0);
  const [accountSearch, setAccountSearch] = useState('');
  const [fleetFilter, setFleetFilter] = useState<'all' | 'online' | 'busy' | 'offline'>('all');
  const [id, setId] = useState('');
  const [type, setType] = useState('mini');
  const [plate, setPlate] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const loadDirectory = async () => {
    try {
      const [usersRes, driversRes] = await Promise.all([
        api.get('/admin/users'),
        api.get('/travels/admin/drivers').catch(() => ({ data: { drivers: [] } }))
      ]);
      setUsers(usersRes.data.users || []);
      setDrivers(driversRes.data.drivers || []);
      setNowMs(Date.now());
    } catch (e) {
      setMessage(cabError(e));
    }
  };

  useEffect(() => { void loadDirectory(); }, []);

  const selectAccount = (nextId: string) => {
    setId(nextId);
    const found = users.find(u => u._id === nextId);
    if (found) {
      setType(found.vehicleDetails?.type || 'mini');
      setPlate(found.vehicleDetails?.plate || '');
      setMake(found.vehicleDetails?.make || '');
      setModel(found.vehicleDetails?.model || '');
      setApproved(found.role === 'driver');
    }
  };

  const revokeDriver = async (driver: DriverEntry) => {
    if (!confirm(`Revoke driver access for ${driver.name || driver.phone}?`)) return;
    setBusy(true); setMessage('');
    try {
      await api.put(`/admin/users/${driver._id}/access`, { role: 'user' });
      setMessage(`Driver access revoked for ${driver.name || driver.phone}.`);
      await loadDirectory();
      onSaved?.();
    } catch (e) {
      setMessage(cabError(e));
    } finally {
      setBusy(false);
    }
  };

  const q = accountSearch.trim().toLowerCase();
  const matchingAccounts = users.filter(u => u.role !== 'admin').filter(u =>
    !q || `${u.name || ''} ${u.phone || ''} ${u.vehicleDetails?.plate || ''} ${u.role || ''}`.toLowerCase().includes(q)
  );

  const visibleDrivers = drivers.filter(d => {
    if (fleetFilter === 'online') return d.liveOnline;
    if (fleetFilter === 'busy') return Boolean(d.activeRide);
    if (fleetFilter === 'offline') return !d.liveOnline;
    return true;
  });

  const onlineCount = drivers.filter(d => d.liveOnline).length;
  const busyCount = drivers.filter(d => Boolean(d.activeRide)).length;

  return (
    <div className="border-b border-gray-100 divide-y divide-gray-100">
      {/* Live Fleet Monitor */}
      <div className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-gray-900">Drivers &amp; Live GPS Fleet ({drivers.length})</h2>
            <p className="text-xs text-gray-500">{onlineCount} online now · {busyCount} on active trips</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { key: 'all', label: `All (${drivers.length})` },
              { key: 'online', label: `Online (${onlineCount})` },
              { key: 'busy', label: `On Trip (${busyCount})` },
              { key: 'offline', label: `Offline (${Math.max(0, drivers.length - onlineCount)})` },
            ] as const).map(tab => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFleetFilter(tab.key)}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${fleetFilter === tab.key ? 'bg-[#A0684A] text-white border-[#A0684A]' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}
              >
                {tab.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void loadDirectory()}
              className="px-2.5 py-1 rounded-full text-xs font-bold bg-violet-50 text-violet-700 border border-violet-100 hover:bg-violet-100"
              title="Refresh driver locations"
            >
              <i className="fa-solid fa-rotate-right mr-1" /> Refresh
            </button>
          </div>
        </div>

        {visibleDrivers.length === 0 ? (
          <p className="text-xs text-gray-500 italic">No drivers match this filter.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {visibleDrivers.map(d => {
              const hasCoords = Number.isFinite(d.currentLocation?.lat) && Number.isFinite(d.currentLocation?.lng);
              const updatedText = d.currentLocation?.updatedAt && nowMs > 0
                ? `${Math.max(0, Math.round((nowMs - new Date(d.currentLocation.updatedAt).getTime()) / 1000))}s ago`
                : 'No GPS yet';
              return (
                <div key={d._id} className="rounded-xl border border-gray-100 bg-gray-50/60 p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-gray-900 truncate">{d.name || 'Driver'}</p>
                      <p className="text-xs text-gray-500">{d.phone || 'No phone'}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${d.activeRide ? 'bg-blue-50 text-blue-700 border-blue-200' : d.liveOnline ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}>
                      {d.activeRide ? `Trip: ${d.activeRide.status}` : d.liveOnline ? 'Online GPS' : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-700 font-medium">
                    <span className="uppercase font-bold text-violet-700">{d.vehicleDetails?.type || 'cab'}</span> · {d.vehicleDetails?.plate || 'No plate'} ({d.vehicleDetails?.make} {d.vehicleDetails?.model})
                  </p>
                  <p className="text-[11px] text-gray-500">
                    Last GPS: {updatedText}
                    {hasCoords && ` · (${d.currentLocation!.lat.toFixed(4)}, ${d.currentLocation!.lng.toFixed(4)})`}
                  </p>
                  {d.activeRide && (
                    <p className="text-[11px] text-blue-700 bg-blue-50/70 px-2 py-1 rounded truncate">
                      Rider: {d.activeRide.userId?.name || d.activeRide.userId?.phone || 'Customer'} · ₹{d.activeRide.fare}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold">
                    {d.phone && <a href={`tel:${d.phone}`} className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-gray-700 hover:bg-gray-100">Call</a>}
                    {hasCoords && (
                      <a
                        href={`https://www.google.com/maps?q=${d.currentLocation!.lat},${d.currentLocation!.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                      >
                        Track GPS
                      </a>
                    )}
                    <button type="button" onClick={() => selectAccount(d._id)} className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100">
                      Edit Vehicle
                    </button>
                    {!d.activeRide && (
                      <button type="button" disabled={busy} onClick={() => void revokeDriver(d)} className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 disabled:opacity-40">
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Driver Approval / Vehicle Config Form */}
      <form className="p-5 space-y-3" onSubmit={async e => {
        e.preventDefault(); if (busy) return;
        setBusy(true); setMessage('');
        try {
          await api.put('/travels/admin/drivers/' + id + '/vehicle', { type, plate, make, model, approved });
          setMessage('Approved vehicle saved. Driver account is ready to go online.');
          await loadDirectory();
          onSaved?.();
        }
        catch (error) { setMessage(cabError(error)); } finally { setBusy(false); }
      }}>
        <h2 className="font-semibold text-gray-900">Approve or Update Cab Driver</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-gray-600">
            Find User / Driver by Name, Phone, or Plate
            <input
              type="search"
              placeholder="Search name or 10-digit phone..."
              value={accountSearch}
              onChange={e => setAccountSearch(e.target.value)}
              className="mt-1 block w-full border border-gray-200 p-2 rounded-lg text-sm font-normal text-gray-900"
            />
          </label>
          <label className="text-xs font-semibold text-gray-600">
            Account ({matchingAccounts.length})
            <select required className="mt-1 block w-full border border-gray-200 p-2 rounded-lg text-sm font-normal text-gray-900 bg-white" value={id} onChange={e => selectAccount(e.target.value)}>
              <option value="">Select account</option>
              {matchingAccounts.map(u => <option key={u._id} value={u._id}>{u.name} / {u.phone} {u.role === 'driver' ? '(Driver)' : ''}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-gray-600">Vehicle Type<select className="mt-1 block w-full border border-gray-200 p-2 rounded-lg text-sm font-normal text-gray-900 bg-white" value={type} onChange={e => setType(e.target.value)}><option value="mini">Mini</option><option value="xl">XL</option></select></label>
          <label className="text-xs font-semibold text-gray-600">Plate<input required maxLength={80} placeholder="AP31AB1234" className="mt-1 block w-full border border-gray-200 p-2 rounded-lg text-sm font-normal text-gray-900" value={plate} onChange={e => setPlate(e.target.value)} /></label>
          <label className="text-xs font-semibold text-gray-600">Make<input required maxLength={80} placeholder="Maruti Suzuki" className="mt-1 block w-full border border-gray-200 p-2 rounded-lg text-sm font-normal text-gray-900" value={make} onChange={e => setMake(e.target.value)} /></label>
          <label className="text-xs font-semibold text-gray-600">Model<input required maxLength={80} placeholder="Dzire" className="mt-1 block w-full border border-gray-200 p-2 rounded-lg text-sm font-normal text-gray-900" value={model} onChange={e => setModel(e.target.value)} /></label>
        </div>
        <label className="block text-sm text-gray-700"><input type="checkbox" required checked={approved} onChange={e => setApproved(e.target.checked)} className="mr-2" />Driver identity, licence and vehicle verified</label>
        <button disabled={busy || !approved} className="bg-[#A0684A] text-white font-bold rounded-lg px-4 py-2 text-sm disabled:opacity-40 hover:bg-[#87563c]">{busy ? 'Saving...' : 'Approve vehicle'}</button>
        {message && <p role="status" className="text-sm font-medium text-gray-800">{message}</p>}
      </form>
    </div>
  );
}
