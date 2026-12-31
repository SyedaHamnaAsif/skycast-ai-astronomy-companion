import { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Compass,
  MapPin,
  Menu,
  MessageSquare,
  Moon,
  Orbit,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { NavPage } from '../types/skycast';

interface TopNavProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  enabledPages?: NavPage[];
  currentLocationName?: string;
  onOpenLocationPicker?: () => void;
}

const ALL_NAV_ITEMS: Array<{ id: NavPage; label: string; shortLabel: string; icon: typeof Moon }> = [
  { id: 'dashboard', label: 'Tonight', shortLabel: 'Tonight', icon: Moon },
  { id: 'sky-map', label: 'Sky Map', shortLabel: 'Sky Map', icon: Compass },
  { id: 'solar-system', label: '3D Sky', shortLabel: '3D Sky', icon: Orbit },
  { id: 'birthday-sky', label: 'Birthday Sky', shortLabel: 'Birthday', icon: Sparkles },
  { id: 'calendar', label: 'Calendar', shortLabel: 'Calendar', icon: Calendar },
  { id: 'assistant', label: 'Ask AI', shortLabel: 'Ask AI', icon: MessageSquare },
  { id: 'planner', label: 'My Journal', shortLabel: 'Journal', icon: BookOpen },
];

export function TopNav({
  activePage,
  onNavigate,
  enabledPages,
  currentLocationName = '',
  onOpenLocationPicker,
}: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = enabledPages
    ? ALL_NAV_ITEMS.filter((item) => enabledPages.includes(item.id))
    : ALL_NAV_ITEMS;

  // Floating bottom dock displays up to 5 primary destinations on mobile
  const mobileDockIds: NavPage[] = ['dashboard', 'sky-map', 'solar-system', 'birthday-sky', 'assistant'];
  const dockItems = navItems.filter((item) => mobileDockIds.includes(item.id)).slice(0, 5);

  const handleSelect = (page: NavPage) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  const shortCityLabel = currentLocationName
    ? currentLocationName.split(',')[0].trim()
    : 'Choose city';

  return (
    <>
      <header className="sticky top-0 z-40 bg-[#05070B]/80 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1400px] mx-auto px-5 md:px-10 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="font-sans text-[14px] font-semibold tracking-[0.28em] text-[#F7F3E9] whitespace-nowrap shrink-0 min-h-[44px] flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] rounded"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF6A]" aria-hidden="true" />
            SKYCAST
          </button>

          {/* Desktop navigation */}
          <nav
            className="hidden lg:flex items-center gap-5 xl:gap-6"
            aria-label="Primary navigation"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                activePage === item.id || (item.id === 'calendar' && activePage === 'event-detail');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`relative inline-flex items-center gap-1.5 min-h-[44px] px-1 text-[13.5px] font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] rounded ${
                    isActive ? 'text-[#F7F3E9]' : 'text-[#A9B2C7] hover:text-white'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#D4AF6A]' : ''}`}
                    strokeWidth={1.75}
                  />
                  <span>{item.label}</span>
                  {isActive ? (
                    <span className="absolute left-0 right-0 -bottom-[10px] h-[2px] bg-[#D4AF6A] rounded-full" />
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0 min-w-0">
            {onOpenLocationPicker ? (
              <button
                type="button"
                onClick={onOpenLocationPicker}
                title={
                  currentLocationName
                    ? `Change location (currently ${currentLocationName})`
                    : 'Choose your city'
                }
                aria-label={
                  currentLocationName
                    ? `Change location, currently ${currentLocationName}`
                    : 'Change location'
                }
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full border border-white/[0.16] hover:border-[#D4AF6A] bg-white/[0.03] hover:bg-white/[0.07] text-[13px] font-medium text-[#F2F4F8] max-w-[170px] sm:max-w-[220px] transition-colors shrink-0"
              >
                <MapPin className="w-3.5 h-3.5 text-[#D4AF6A] shrink-0" strokeWidth={2} />
                <span className="truncate">{shortCityLabel}</span>
                <span className="hidden xl:inline text-[11px] text-[#D4AF6A] shrink-0">
                  · Change
                </span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => handleSelect('settings')}
              aria-label="Settings"
              className={`hidden lg:inline-flex items-center gap-1.5 min-h-[44px] px-2 text-[13.5px] font-medium whitespace-nowrap shrink-0 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] ${
                activePage === 'settings'
                  ? 'text-[#D4AF6A]'
                  : 'text-[#A9B2C7] hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
              <span className="hidden xl:inline">Settings</span>
            </button>

            {/* Compact menu button for tablet & mobile (extra pages + Settings) */}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="lg:hidden inline-flex items-center gap-2 min-h-[40px] px-3 text-sm font-medium text-white border border-white/[0.16] bg-white/[0.03] hover:bg-white/[0.08] rounded-full transition-colors"
            >
              {mobileOpen ? (
                <>
                  <X className="w-4 h-4" strokeWidth={1.8} />
                  <span className="hidden sm:inline">Close</span>
                </>
              ) : (
                <>
                  <Menu className="w-4 h-4" strokeWidth={1.8} />
                  <span className="hidden sm:inline">More</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Expandable drawer for tablet / extra pages */}
        {mobileOpen ? (
          <nav
            aria-label="All pages navigation"
            className="lg:hidden border-t border-white/[0.09] bg-[#070A12]/98 backdrop-blur-xl px-5 py-4 flex flex-col gap-1"
          >
            {onOpenLocationPicker ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenLocationPicker();
                }}
                className="flex items-center justify-between gap-3 px-3.5 min-h-[48px] mb-2 rounded-xl border border-[#D4AF6A]/40 bg-[#D4AF6A]/10 text-left"
              >
                <span className="flex items-center gap-2.5 min-w-0 text-sm text-white">
                  <MapPin className="w-4 h-4 text-[#D4AF6A] shrink-0" />
                  <span className="truncate">
                    {currentLocationName || 'No city selected yet'}
                  </span>
                </span>
                <span className="text-xs font-medium text-[#D4AF6A] shrink-0">
                  Change location
                </span>
              </button>
            ) : null}

            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                activePage === item.id || (item.id === 'calendar' && activePage === 'event-detail');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex items-center gap-3.5 px-3.5 min-h-[48px] rounded-xl text-base font-medium transition-colors ${
                    isActive
                      ? 'bg-[#D4AF6A]/12 text-[#F3D89A]'
                      : 'text-[#DDE2EF] hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" strokeWidth={1.8} />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleSelect('settings')}
              className={`flex items-center gap-3.5 px-3.5 min-h-[48px] rounded-xl text-base font-medium mt-2 pt-3 border-t border-white/[0.09] transition-colors ${
                activePage === 'settings'
                  ? 'text-[#D4AF6A]'
                  : 'text-[#DDE2EF] hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-5 h-5 shrink-0" strokeWidth={1.8} />
              <span>Settings</span>
            </button>
          </nav>
        ) : null}
      </header>

      {/* Floating Bottom Navigation Dock (mobile only) */}
      <nav
        aria-label="Quick mobile navigation"
        className="md:hidden fixed bottom-3 inset-x-3 z-50 mx-auto max-w-md rounded-full bg-[#0A0E19]/92 border border-white/[0.14] shadow-[0_14px_40px_rgba(0,0,0,0.65)] px-2 py-1.5 flex items-center justify-around"
        style={{ paddingBottom: 'max(0.375rem, env(safe-area-inset-bottom))' }}
      >
        {dockItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            activePage === item.id || (item.id === 'calendar' && activePage === 'event-detail');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex-1 min-h-[50px] flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] ${
                isActive ? 'bg-[#D4AF6A]/18 text-[#F5DC9F]' : 'text-[#AEB7CC] hover:text-white'
              }`}
            >
              <Icon className="w-[19px] h-[19px] shrink-0" strokeWidth={isActive ? 2.1 : 1.75} />
              <span className="text-[11px] font-medium leading-none tracking-[0.01em]">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
