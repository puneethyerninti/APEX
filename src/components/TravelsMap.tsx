"use client";
import React, { useEffect, useRef, useState } from 'react';
import Map, { Marker, Source, Layer } from 'react-map-gl/mapbox';
import type { MapRef } from 'react-map-gl/mapbox';
import 'mapbox-gl/dist/mapbox-gl.css';
import { mapboxToken } from '@/services/geocoding';

interface TravelsMapProps {
  cabLocation: { lat: number; lng: number; heading?: number } | null;
  userLocation: { lat: number; lng: number } | null;
  destination?: { lat: number; lng: number } | null;
  routeGeometry?: any | null; // GeoJSON LineString coordinates
  panelExpanded?: boolean;
}

const OSM_RASTER_STYLE: any = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-tiles',
      type: 'raster',
      source: 'osm',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

export default function TravelsMap({ cabLocation, userLocation, destination, routeGeometry, panelExpanded = true }: TravelsMapProps) {
  const mapRef = useRef<MapRef>(null);
  const [mapError, setMapError] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [useOsmFallback, setUseOsmFallback] = useState(!mapboxToken);
  const [followMode, setFollowMode] = useState<'auto' | 'manual'>('auto');
  const lastFittedKey = useRef<string>('');

  useEffect(() => {
    if (mapReady || mapError) return;
    const timeout = setTimeout(() => {
      if (!useOsmFallback) {
        setUseOsmFallback(true);
      } else {
        setMapError(true);
      }
    }, 10000);
    return () => clearTimeout(timeout);
  }, [mapReady, mapError, useOsmFallback]);

  // Default to Vizag coords if no user or cab yet
  const centerLat = cabLocation ? cabLocation.lat : userLocation ? userLocation.lat : 17.6868;
  const centerLng = cabLocation ? cabLocation.lng : userLocation ? userLocation.lng : 83.2185;
  const cameraPadding = () => {
    const height = mapRef.current?.getMap().getContainer().clientHeight || window.innerHeight;
    if (window.innerWidth >= 768) return { top: 90, right: 40, bottom: 40, left: 430 };
    return { top: 90, right: 30, bottom: panelExpanded ? Math.round(height * 0.52) : 96, left: 30 };
  };

  const focusMap = (force = false) => {
    if (!mapReady || !mapRef.current) return;
    const points = routeGeometry?.coordinates;
    if (Array.isArray(points) && points.length >= 2) {
      const longitudes = points.map((p: number[]) => p[0]);
      const latitudes = points.map((p: number[]) => p[1]);
      if (cabLocation) {
        longitudes.push(cabLocation.lng);
        latitudes.push(cabLocation.lat);
      }
      mapRef.current.fitBounds(
        [[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]],
        { padding: cameraPadding(), duration: 800, maxZoom: 16 }
      );
      return;
    }
    if (cabLocation && (force || followMode === 'auto')) {
      mapRef.current.flyTo({ center: [cabLocation.lng, cabLocation.lat], zoom: 15, padding: cameraPadding(), duration: 800 });
    } else if (userLocation && (force || followMode === 'auto')) {
      mapRef.current.flyTo({ center: [userLocation.lng, userLocation.lat], zoom: 15, padding: cameraPadding(), duration: 800 });
    }
  };

  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const points = routeGeometry?.coordinates;
    const routeKey = Array.isArray(points) && points.length >= 2
      ? `${points[0][0]},${points[0][1]}->${points[points.length - 1][0]},${points[points.length - 1][1]}:${panelExpanded}`
      : '';
    if (routeKey && routeKey !== lastFittedKey.current) {
      lastFittedKey.current = routeKey;
      focusMap(true);
      return;
    }
    if (!routeKey && followMode === 'auto') {
      if (cabLocation) {
        mapRef.current.flyTo({ center: [cabLocation.lng, cabLocation.lat], padding: cameraPadding(), duration: 800 });
      } else if (userLocation) {
        mapRef.current.flyTo({ center: [userLocation.lng, userLocation.lat], padding: cameraPadding(), duration: 800 });
      }
    }
  }, [cabLocation?.lat, cabLocation?.lng, userLocation?.lat, userLocation?.lng, mapReady, routeGeometry, panelExpanded, followMode]);

  if (mapError) {
    return <div role="status" className="w-full h-full bg-gray-100 flex items-start justify-center pt-24 md:items-center md:pt-0 text-gray-600 px-6 text-center text-sm font-medium">Map tiles unavailable. Your cab booking and trip details remain active below.</div>;
  }

  const routeSource = routeGeometry ? {
    type: 'Feature' as const,
    properties: {},
    geometry: routeGeometry
  } : null;

  return (
    <div className="relative w-full h-full">
      {!mapReady && <div role="status" className="pointer-events-none absolute inset-0 z-10 flex items-start justify-center pt-24 md:items-center md:pt-0 bg-gray-100/90 text-gray-600 text-sm font-medium">Loading map...</div>}
      <Map
        key={useOsmFallback ? 'osm-fallback' : 'mapbox-primary'}
        ref={mapRef}
        mapboxAccessToken={mapboxToken || 'pk.none'}
        onError={() => {
          if (!useOsmFallback) {
            setMapReady(false);
            setUseOsmFallback(true);
          } else {
            setMapError(true);
          }
        }}
        onLoad={() => setMapReady(true)}
        onDragStart={() => setFollowMode('manual')}
        initialViewState={{
          longitude: centerLng,
          latitude: centerLat,
          zoom: 13
        }}
        style={{ width: '100%', height: '100%' }}
        mapStyle={useOsmFallback ? OSM_RASTER_STYLE : 'mapbox://styles/mapbox/streets-v12'}
        attributionControl={false}
      >
        {routeSource && (
          <Source id="route" type="geojson" data={routeSource}>
            <Layer
              id="route"
              type="line"
              source="route"
              layout={{ 'line-join': 'round', 'line-cap': 'round' }}
              paint={{ 'line-color': '#8b5cf6', 'line-width': 5 }}
            />
          </Source>
        )}

        {userLocation && (
          <Marker longitude={userLocation.lng} latitude={userLocation.lat} anchor="bottom">
            <div aria-label="Pickup" className="h-5 w-5 rounded-full border-4 border-white bg-emerald-500 shadow-md" />
          </Marker>
        )}

        {destination && (
          <Marker longitude={destination.lng} latitude={destination.lat} anchor="center">
            <div aria-label="Destination" className="h-5 w-5 rounded border-4 border-white bg-rose-500 shadow-md" />
          </Marker>
        )}

        {cabLocation && (
          <Marker longitude={cabLocation.lng} latitude={cabLocation.lat} anchor="center">
            <div
              aria-label="Cab location"
              className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-violet-700 text-white shadow-lg"
              style={{ transform: typeof cabLocation.heading === 'number' && cabLocation.heading > 0 ? `rotate(${cabLocation.heading}deg)` : undefined }}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
                <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/>
              </svg>
            </div>
          </Marker>
        )}
      </Map>
      {(cabLocation || userLocation || routeSource) && (
        <button
          type="button"
          onClick={() => { setFollowMode('auto'); focusMap(true); }}
          aria-label="Recenter map"
          title="Recenter map"
          className="absolute right-3 top-[calc(4.5rem+env(safe-area-inset-top,0px))] z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white text-violet-700 shadow-md border border-gray-100"
        >
          <i className="fa-solid fa-crosshairs" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
