"use client";
import { errorMessage } from "@/lib/errors";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
  User,
  X,
} from "lucide-react";
import { useDashboardTheme } from "@/components/dashboard/dashboard-theme";
import { api, setAccessToken } from "@/lib/api";
import { useSession } from "./backend-session";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

const quickResults = [
  { title: "Orders", detail: "Review recent orders", icon: "↗" },
  { title: "Products", detail: "Manage your catalog", icon: "□" },
  { title: "Analytics", detail: "View store performance", icon: "⌁" },
];

export function DashboardHeaderActions() {
  const router = useRouter();
  const session = useSession();
  const [logoutError, setLogoutError] = useState("");
  const { theme, toggleTheme } = useDashboardTheme();
  const [search, setSearch] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        setIsSearchOpen(true);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsSearchOpen(false);
        setIsNotificationsOpen(false);
        setIsProfileOpen(false);
        searchRef.current?.blur();
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setIsSearchOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setIsNotificationsOpen(false);
      }
    };

    window.addEventListener("keydown", handleShortcut);
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleShortcut);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, []);

  const filteredResults = quickResults.filter((result) =>
    `${result.title} ${result.detail}`.toLowerCase().includes(search.toLowerCase()),
  );

  const signOut = async () => {
    try { await api("/auth/logout", { method: "POST" }, false); setAccessToken(null); router.replace("/login"); }
    catch (error) { setLogoutError(errorMessage(error, "Unable to sign out.")); }
  };

  return (
    <div className="header-actions">
      <div className="header-search" ref={searchContainerRef}>
        <label className="search-box">
          <Search size={15} aria-hidden="true" />
          <input
            ref={searchRef}
            value={search}
            aria-label="Search products and orders"
            placeholder="Search anything..."
            onFocus={() => setIsSearchOpen(true)}
            onChange={(event) => {
              setSearch(event.target.value);
              setIsSearchOpen(true);
            }}
          />
          {search ? (
            <button
              type="button"
              className="search-clear"
              aria-label="Clear search"
              onClick={() => setSearch("")}
            >
              <X size={13} />
            </button>
          ) : (
            <kbd>⌘K</kbd>
          )}
        </label>
        {isSearchOpen && (
          <div className="search-popover">
            <p>{search ? "Search results" : "Quick navigation"}</p>
            {filteredResults.length > 0 ? (
              filteredResults.map((result) => (
                <button type="button" className="search-result" key={result.title} onClick={() => { setIsSearchOpen(false); router.push(`/dashboard/${result.title.toLowerCase()}`); }}>
                  <span className="search-result-icon">{result.icon}</span>
                  <span><strong>{result.title}</strong><small>{result.detail}</small></span>
                </button>
              ))
            ) : (
              <span className="search-empty">No matching results</span>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        className={`theme-toggle theme-toggle-icon ${theme === "light" ? "is-light" : ""}`}
        onClick={toggleTheme}
        aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
        title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
      >
        {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
      </button>

      <div className="header-popover-wrap" ref={notificationsRef}>
        <button
          type="button"
          className="icon-button notification-button"
          aria-label="Show notifications"
          aria-expanded={isNotificationsOpen}
          onClick={() => setIsNotificationsOpen((open) => !open)}
        >
          <Bell size={16} />

        </button>
        {isNotificationsOpen && (
          <div className="notification-popover">
            <div className="popover-heading"><strong>Notifications</strong></div>
            <p>No notification feed is available yet.</p>
            <button type="button" onClick={() => setIsNotificationsOpen(false)}>Mark all as read</button>
          </div>
        )}
      </div>

      <div className="header-popover-wrap" ref={profileRef}>
        <button
          type="button"
          className="user-pill avatar-trigger"
          aria-label="Open account menu"
          aria-expanded={isProfileOpen}
          title={`Open ${session?.user.name || "your"} account menu`}
          onClick={() => setIsProfileOpen((open) => !open)}
        >
          <Avatar size="sm" className="mini-avatar">
            <AvatarFallback>{session?.user.name.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="avatar-online" />
        </button>
        {isProfileOpen && (
          <div className="profile-popover">
            <div className="profile-popover-header">
              <Avatar size="lg" className="profile-avatar-large">
                <AvatarFallback>{session?.user.name.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span><strong>{session?.user.name}</strong><small>{session?.user.email}</small></span>
            </div>
            <button type="button" onClick={() => router.push("/dashboard/settings")}><User size={14} /> Profile</button>
            <button type="button" onClick={() => router.push("/dashboard/settings")}><Settings size={14} /> Account settings</button>
            {logoutError && <p role="alert">{logoutError}</p>}
            <button type="button" className="profile-logout" onClick={signOut}><LogOut size={14} /> Sign out</button>
          </div>
        )}
      </div>
    </div>
  );
}
