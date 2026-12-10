"use client";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/store/useAppStore";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import { api } from "@/services/api";
import NotificationBell from "@/components/NotificationBell";

const SEARCH_CATALOG = [
  { title: "Full-Stack Web Development", category: "Academy", icon: "fa-code", href: "/academy" },
  { title: "Data Science & AI/ML", category: "Academy", icon: "fa-database", href: "/academy" },
  { title: "Mobile App Development", category: "Academy", icon: "fa-app-store-ios", href: "/academy" },
  { title: "Digital Marketing", category: "Academy", icon: "fa-bullhorn", href: "/academy" },
  { title: "Premium Villas & Apartments", category: "Realty", icon: "fa-building", href: "/realty" },
  { title: "Commercial Plots", category: "Realty", icon: "fa-map-location-dot", href: "/realty" },
  { title: "Cab Booking", category: "Travel", icon: "fa-taxi", href: "/travels" },
  { title: "Matrimony Prime Plans", category: "Matrimony", icon: "fa-heart", href: "/matrimony" },
  { title: "Charity Foundation", category: "Foundation", icon: "fa-hand-holding-heart", href: "/charity" },
  { title: "Job Portal", category: "Jobs", icon: "fa-briefcase", href: "/jobs" },
  { title: "Store & Groceries", category: "Shop", icon: "fa-store", href: "/store" },
  { title: "APEX TV", category: "YouTube", icon: "fa-tv", href: "/apex-tv" },
];

export default function Header() {
  const router = useRouter();
  const user = useAppStore((state) => state.user);
  const { isLoading: authLoading } = useAuth();
  const { socket } = useSocket();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState(SEARCH_CATALOG);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const query = searchQuery.toLowerCase();
    const results = SEARCH_CATALOG.filter(
      item => item.title.toLowerCase().includes(query) || item.category.toLowerCase().includes(query)
    );
    setSearchResults(results);
  }, [searchQuery]);

  // Close dropdown if clicked outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelectResult = (href: string) => {
    setIsSearchOpen(false);
    setSearchQuery("");
    router.push(href);
  };

  const showToast = (message: string) => {
    const toast = document.createElement("div");
    toast.className =
      "fixed top-10 left-1/2 -translate-x-1/2 bg-gray-900 text-white px-4 py-2 rounded-full text-xs font-bold shadow-lg z-[100] transform transition-all duration-300 opacity-0 translate-y-[-20px]";
    toast.innerHTML = `<i class="fa-solid fa-circle-info mr-2 text-apex-purple"></i>${message}`;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.classList.remove("opacity-0", "translate-y-[-20px]");
      toast.classList.add("opacity-100", "translate-y-0");
    }, 10);

    setTimeout(() => {
      toast.classList.remove("opacity-100", "translate-y-0");
      toast.classList.add("opacity-0", "translate-y-[-20px]");
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  };

  return (
    <div className="sticky top-0 z-50 bg-violet-700 border-b border-violet-800 shadow-sm pt-[env(safe-area-inset-top,0px)]" id="navbar">
      {/* Top Row */}
      <div className="flex items-center justify-between px-4 py-2.5">
        <Link href="/" className="flex items-center gap-2 cursor-pointer group">
          <Image
            src="/APEX logo.jpeg"
            alt="APEX"
            width={32}
            height={32}
            className="h-8 w-8 object-contain rounded-lg shadow-sm border border-violet-400 group-hover:scale-105 transition-transform"
          />
          <div className="flex items-center">
            <svg width="120" height="32" viewBox="0 0 120 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="relative z-10 transition-transform group-hover:scale-[1.02]">
              <defs>
                <linearGradient id="apexGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="100%" stopColor="#e2e8f0" />
                </linearGradient>
                {/* Premium Gold Gradient for the monogram */}
                <linearGradient id="tcGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fde047" /> {/* Yellow-300 */}
                  <stop offset="50%" stopColor="#f59e0b" /> {/* Amber-500 */}
                  <stop offset="100%" stopColor="#d97706" /> {/* Amber-600 */}
                </linearGradient>
              </defs>

              {/* APEX Text - Sleek & Premium to match the monogram */}
              <text x="0" y="23" fill="url(#apexGrad)" fontFamily="'Outfit', 'Montserrat', 'Helvetica Neue', sans-serif" fontWeight="600" fontSize="20" letterSpacing="2.5">
                APEX
              </text>

              {/* tc Logo - Vector Path matching user's requested monogram */}
              <g transform="translate(72, 0)">
                <path
                  d="M 2 8 L 2 24 M 2 16 L 16 16 M 26 8 A 8 8 0 0 0 16 16 A 8 8 0 0 0 26 24"
                  stroke="url(#apexGrad)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </g>
            </svg>
          </div>
        </Link>

        {/* Desktop Navigation Links */}
        <div className="hidden md:flex items-center gap-4 lg:gap-8 absolute left-1/2 -translate-x-1/2">
          <Link href="/matrimony" className="text-violet-100 hover:text-white font-bold text-sm flex items-center gap-2 transition-colors">
            <i className="fa-solid fa-heart text-pink-400"></i> Matrimony
          </Link>
          <Link href="/academy" className="text-violet-100 hover:text-white font-bold text-sm flex items-center gap-2 transition-colors">
            <i className="fa-solid fa-graduation-cap text-yellow-400"></i> Academy
          </Link>
          <Link href="/charity" className="text-violet-100 hover:text-white font-bold text-sm flex items-center gap-2 transition-colors">
            <i className="fa-solid fa-hand-holding-heart text-green-400"></i> Charity
          </Link>
          <Link href="/apex-tv" className="text-violet-100 hover:text-white font-bold text-sm flex items-center gap-2 transition-colors">
            <i className="fa-solid fa-tv text-red-300"></i> APEX TV
          </Link>
        </div>

        <div className="flex items-center gap-3.5">
          <a
            href="https://wa.me/919494273763"
            className="text-green-300 hover:scale-110 transition-transform text-lg"
            aria-label="WhatsApp"
          >
            <i className="fa-brands fa-whatsapp"></i>
          </a>

          <NotificationBell className="text-violet-100 hover:text-white" />

          {/* Profile Button */}
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('openModal', { detail: 'account' }))}
            className="w-7 h-7 rounded-full bg-white text-violet-700 flex items-center justify-center text-[10px] font-bold shadow-sm overflow-hidden border border-violet-200"
            aria-label="Profile"
          >
            {user?.profilePicture ? (
              <img src={user.profilePicture} alt="Profile" className="w-full h-full object-cover" />
            ) : user?.name ? (
              user.name.substring(0, 2).toUpperCase()
            ) : authLoading ? (
              <span className="w-full h-full bg-violet-200 animate-pulse block" aria-label="Loading profile" />
            ) : (
              <i className="fa-solid fa-user"></i>
            )}
          </button>
        </div>
      </div>

      {/* Search Bar Row */}
      <div className="px-4 pb-2.5">
        <div className="relative flex items-center" ref={searchRef}>
          <i className="fa-solid fa-search absolute left-3 top-1/2 -translate-y-1/2 text-violet-300 text-sm"></i>
          <input
            type="text"
            id="global-search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => setIsSearchOpen(true)}
            placeholder="Search for Products, Realty, Courses..."
            className="w-full pl-9 pr-20 py-2 bg-violet-800/50 border border-violet-600 rounded-xl text-xs focus:outline-none focus:border-white focus:ring-1 focus:ring-white/20 transition-all text-white placeholder-violet-300 shadow-inner"
          />
          <div className="absolute right-2.5 flex items-center gap-2.5 text-violet-300 text-xs bg-transparent">
            <i
              className="fa-solid fa-microphone hover:text-white cursor-pointer"
              onClick={() => showToast("Voice search activated")}
            ></i>
            <i
              className="fa-solid fa-camera hover:text-white cursor-pointer"
              onClick={() => showToast("Camera search activated")}
            ></i>
          </div>

          {/* Intelligent Search Dropdown */}
          {isSearchOpen && searchQuery.trim().length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden z-[60] max-h-64 overflow-y-auto animate-[fadeIn_0.2s_ease-out]">
              {searchResults.length > 0 ? (
                searchResults.map((item, idx) => (
                  <div
                    key={idx}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectResult(item.href)}
                    className="w-full text-left px-4 py-3 border-b border-gray-50 hover:bg-violet-50 flex items-center gap-3 transition-colors last:border-0 group cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-violet-100 flex items-center justify-center text-violet-600 group-hover:bg-violet-600 group-hover:text-white transition-colors">
                      <i className={`fa-solid ${item.icon}`}></i>
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-gray-900 leading-tight mb-0.5">{item.title}</h4>
                      <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">{item.category}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="px-4 py-6 text-center">
                  <i className="fa-solid fa-ghost text-3xl text-gray-300 mb-2"></i>
                  <p className="text-xs font-bold text-gray-500">No results found for &quot;{searchQuery}&quot;</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
