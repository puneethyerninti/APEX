"use client";
import React, { useState, useEffect, useRef } from 'react';
import { PlaceSuggestion, searchVisakhapatnamPlaces } from '@/services/geocoding';

interface MapboxSearchProps {
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (location: { address: string; lat: number; lng: number }) => void;
  className?: string;
  disabled?: boolean;
  resolved?: boolean;
}

export default function MapboxSearch({ placeholder, value, onChange, onSelect, className, disabled, resolved }: MapboxSearchProps) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [noMatch, setNoMatch] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const selectedValue = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const fetchSuggestions = async () => {
      if (value === selectedValue.current || disabled || resolved) {
        setSuggestions([]); setIsOpen(false); setSearching(false); setNoMatch(false); return;
      }
      if (!value || value.trim().length < 3) {
        setSuggestions([]); setSearching(false); setNoMatch(false);
        return;
      }

      setSearching(true);
      setNoMatch(false);
      try {
        const results = await searchVisakhapatnamPlaces(value, controller.signal);
        if (!controller.signal.aborted) {
          setSuggestions(results);
          setNoMatch(results.length === 0);
          setIsOpen(true);
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.error("Location search error:", err);
          setNoMatch(true);
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    };

    const delayDebounce = setTimeout(() => {
      if (isOpen !== false || value.trim().length >= 3) {
        void fetchSuggestions();
      }
    }, 350);

    return () => { clearTimeout(delayDebounce); controller.abort(); };
  }, [value, disabled, resolved]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (feature: PlaceSuggestion) => {
    setIsOpen(false);
    setSuggestions([]);
    setNoMatch(false);

    const address = feature.place_name;
    selectedValue.current = address;
    const [lng, lat] = feature.center;

    onChange(address);
    onSelect({ address, lat, lng });
  };

  return (
    <div className="relative w-full" ref={wrapperRef}>
      <input
        type="text"
        aria-label={placeholder}
        title={value || placeholder}
        placeholder={placeholder}
        value={value}
        onFocus={() => {
          if (suggestions.length > 0 && !resolved) setIsOpen(true);
        }}
        onChange={(e) => {
          selectedValue.current = null;
          setSuggestions([]);
          setNoMatch(false);
          onChange(e.target.value);
          setIsOpen(true);
        }}
        disabled={disabled}
        className={className || "w-full bg-gray-100 border-none rounded-lg py-2.5 px-4 text-sm font-semibold text-gray-800 outline-none focus:ring-2 focus:ring-apex-purple"}
      />

      {searching && (
        <div className="mt-1 px-2 text-[11px] font-medium text-violet-600 flex items-center gap-1.5">
          <i className="fa-solid fa-circle-notch fa-spin" aria-hidden="true" /> Searching Visakhapatnam locations...
        </div>
      )}

      {isOpen && suggestions.length > 0 && (
        <ul className="relative z-40 w-full bg-white mt-1.5 rounded-xl shadow-lg border border-violet-100 max-h-44 overflow-y-auto divide-y divide-gray-50">
          {suggestions.map((suggestion) => (
            <li key={suggestion.id}>
              <button
                type="button"
                className="block w-full text-left px-3.5 py-2.5 hover:bg-violet-50 active:bg-violet-100 transition-colors"
                onClick={() => handleSelect(suggestion)}
              >
                <div className="font-semibold text-xs text-gray-900 truncate">{suggestion.text}</div>
                <div className="text-[11px] text-gray-500 truncate">{suggestion.place_name}</div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {isOpen && !searching && noMatch && value.trim().length >= 3 && !resolved && (
        <p className="mt-1 px-2 text-[11px] text-amber-700">No matching places found in Visakhapatnam. Try an area name or landmark.</p>
      )}
    </div>
  );
}
