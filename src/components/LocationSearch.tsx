import { useState, useEffect, useRef } from 'react';
import { LocateFixed, MapPin, Search, Loader2 } from 'lucide-react';
import type { GeocodeResult } from '../types/skycast';

interface LocationSearchProps {
  currentLocationName: string;
  onSelect: (loc: { label: string; latitude: number; longitude: number; timezone: string }) => void;
  autoFocus?: boolean;
}

export function LocationSearch({
  currentLocationName,
  onSelect,
  autoFocus = false,
}: LocationSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noMatches, setNoMatches] = useState(false);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setNoMatches(false);
      setError(null);
      return;
    }

    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }

    debounceRef.current = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      setNoMatches(false);
      const controller = new AbortController();
      const timeoutTimer = window.setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not search cities right now.');
        }
        const list = Array.isArray(data.results) ? data.results : [];
        setResults(list);
        setNoMatches(list.length === 0);
        setOpen(true);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          setError('City search took too long. Please try again.');
        } else {
          setError(err instanceof Error ? err.message : 'City search isn’t available right now.');
        }
        setResults([]);
      } finally {
        window.clearTimeout(timeoutTimer);
        setLoading(false);
      }
    }, 320);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [query]);

  const handleUseBrowserLocation = () => {
    if (!navigator.geolocation) {
      setError('This browser can’t share your location. Type your city below instead.');
      inputRef.current?.focus();
      return;
    }
    setGeoLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        onSelect({
          label: `My location (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`,
          latitude: lat,
          longitude: lon,
          timezone: tz,
        });
        setQuery('');
        setOpen(false);
        setGeoLoading(false);
      },
      () => {
        setError('No problem — location access is off. Type your city below to see your sky.');
        setGeoLoading(false);
        window.setTimeout(() => inputRef.current?.focus(), 60);
      },
      { timeout: 8000 }
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 bg-[#0B101C] border border-white/[0.16] focus-within:border-[#D4AF6A] rounded-lg transition-colors">
          <Search className="w-4 h-4 text-[#9AA3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            autoFocus={autoFocus}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && query.trim().length < 2) {
                e.preventDefault();
                setError('Please type at least 2 letters of a city name.');
              }
            }}
            onFocus={() => (results.length > 0 || noMatches) && setOpen(true)}
            placeholder="Type your city (for example: London, Austin, Tokyo)..."
            aria-label="Search for your city"
            className="w-full bg-transparent pl-10 pr-10 min-h-[46px] text-base text-white placeholder:text-[#778096] outline-none"
          />
          {loading ? (
            <Loader2 className="w-4 h-4 text-[#B8B3E6] animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
          ) : null}
        </div>
        <button
          type="button"
          onClick={handleUseBrowserLocation}
          disabled={geoLoading}
          className="inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-lg border border-white/[0.18] hover:border-[#D4AF6A] text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
        >
          {geoLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <LocateFixed className="w-4 h-4 text-[#D4AF6A]" />
          )}
          Use my location
        </button>
      </div>

      {open && results.length > 0 ? (
        <div className="bg-[#0B101C] border border-white/[0.16] rounded-lg divide-y divide-white/[0.08] max-h-60 overflow-y-auto">
          {results.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect({
                  label: item.label,
                  latitude: item.latitude,
                  longitude: item.longitude,
                  timezone: item.timezone,
                });
                setQuery('');
                setResults([]);
                setNoMatches(false);
                setOpen(false);
              }}
              className="w-full text-left px-4 py-3 hover:bg-white/[0.06] transition-colors flex items-center justify-between gap-3 min-h-[48px]"
            >
              <span className="text-base text-white truncate">{item.label}</span>
              <MapPin className="w-4 h-4 text-[#D4AF6A] shrink-0" />
            </button>
          ))}
        </div>
      ) : null}

      {open && noMatches && !loading ? (
        <p className="text-sm text-[#B2B9CC]">
          No cities matched “{query.trim()}”. Try a larger nearby city or town.
        </p>
      ) : null}

      {error ? (
        <p className="text-sm text-[#F0CC83] bg-[#D4AF6A]/10 border border-[#D4AF6A]/30 rounded-lg px-3.5 py-2.5">
          {error}
        </p>
      ) : null}

      <p className="text-sm text-[#98A1B8]">
        {currentLocationName ? (
          <>
            Showing the sky for:{' '}
            <span className="text-white font-medium">{currentLocationName}</span>
          </>
        ) : (
          'No city chosen yet — search above or use your device location.'
        )}
      </p>
    </div>
  );
}
