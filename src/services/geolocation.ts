import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

export interface GpsPosition {
  lat: number;
  lng: number;
  accuracy: number;
  heading: number;
  timestamp: number;
}

export class GpsError extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

function toGpsPosition(coords: {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  heading?: number | null;
}, timestamp?: number): GpsPosition {
  return {
    lat: coords.latitude,
    lng: coords.longitude,
    accuracy: typeof coords.accuracy === 'number' && Number.isFinite(coords.accuracy) ? coords.accuracy : 0,
    heading: typeof coords.heading === 'number' && Number.isFinite(coords.heading) ? coords.heading : 0,
    timestamp: typeof timestamp === 'number' && Number.isFinite(timestamp) ? timestamp : Date.now(),
  };
}

function mapNativeError(error: any): GpsError {
  const message = String(error?.message || '').toLowerCase();
  if (message.includes('denied') || message.includes('permission')) {
    return new GpsError(1, 'Location permission denied. Enable GPS permission in device settings.');
  }
  if (message.includes('disabled') || message.includes('location services')) {
    return new GpsError(2, 'Device GPS is turned off. Enable Location Services and retry.');
  }
  if (message.includes('timeout')) {
    return new GpsError(3, 'GPS signal timed out. Move to an open area and try again.');
  }
  return new GpsError(2, 'GPS is unavailable. Try again or enter your pickup address.');
}

export async function ensureLocationPermission(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const current = await Geolocation.checkPermissions();
      if (current.location === 'granted' || current.coarseLocation === 'granted') return true;
      const requested = await Geolocation.requestPermissions();
      return requested.location === 'granted' || requested.coarseLocation === 'granted';
    } catch {
      return false;
    }
  }
  return typeof navigator !== 'undefined' && !!navigator.geolocation;
}

export async function getCurrentGpsPosition(options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number }): Promise<GpsPosition> {
  const highAccuracy = options?.enableHighAccuracy ?? true;
  const timeout = options?.timeout ?? 15000;
  const maximumAge = options?.maximumAge ?? 5000;

  if (Capacitor.isNativePlatform()) {
    const granted = await ensureLocationPermission();
    if (!granted) throw new GpsError(1, 'Location permission denied. Allow location access in settings.');
    try {
      const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: highAccuracy, timeout, maximumAge });
      return toGpsPosition(pos.coords, pos.timestamp);
    } catch (error) {
      throw mapNativeError(error);
    }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new GpsError(2, 'Location is unavailable on this browser.');
  }
  return new Promise<GpsPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      pos => resolve(toGpsPosition(pos.coords, pos.timestamp)),
      err => reject(new GpsError(err.code, err.code === 1
        ? 'Location permission denied. Allow location access in browser settings.'
        : 'GPS is unavailable. Try again or select an address.')),
      { enableHighAccuracy: highAccuracy, timeout, maximumAge }
    );
  });
}

export async function watchGpsPosition(
  onPosition: (position: GpsPosition) => void,
  onError: (error: GpsError) => void,
  options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number }
): Promise<() => void> {
  const highAccuracy = options?.enableHighAccuracy ?? true;
  const timeout = options?.timeout ?? 15000;
  const maximumAge = options?.maximumAge ?? 5000;

  if (Capacitor.isNativePlatform()) {
    const granted = await ensureLocationPermission();
    if (!granted) {
      onError(new GpsError(1, 'Location permission denied. Allow location access in settings.'));
      return () => {};
    }
    let cancelled = false;
    const watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: highAccuracy, timeout, maximumAge },
      (pos, err) => {
        if (cancelled) return;
        if (err || !pos) {
          onError(mapNativeError(err));
          return;
        }
        onPosition(toGpsPosition(pos.coords, pos.timestamp));
      }
    );
    return () => {
      cancelled = true;
      void Geolocation.clearWatch({ id: watchId }).catch(() => {});
    };
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError(new GpsError(2, 'Location is unavailable on this browser.'));
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    pos => onPosition(toGpsPosition(pos.coords, pos.timestamp)),
    err => onError(new GpsError(err.code, err.code === 1
      ? 'Location permission denied. Allow location access in browser settings.'
      : 'GPS is unavailable. Try again or select an address.')),
    { enableHighAccuracy: highAccuracy, timeout, maximumAge }
  );
  return () => navigator.geolocation?.clearWatch(watchId);
}
