"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useSession } from "./backend-session";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Globe2,
  LayoutDashboard,
  Settings2,
  ShoppingBag,
  ShoppingCart,
  Tags,
  Users,
  WalletCards,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";

const workspaceLinks = [
  [LayoutDashboard, "Overview", "/dashboard"],
  [ShoppingCart, "Orders", "/dashboard/orders"],
  [ShoppingBag, "Products", "/dashboard/products"],
  [Users, "Customers", "/dashboard/customers"],
  [Tags, "Discounts", "/dashboard/discounts"],
  [Globe2, "Online Store", "/dashboard/store"],
  [BarChart3, "Analytics", "/dashboard/analytics"],
] as const;

const settingsLinks = [
  [Settings2, "Store Settings", "/dashboard/settings"],
  [Globe2, "Domains", "/dashboard/domains"],
  [WalletCards, "Billing & Plan", "/dashboard/billing"],
] as const;

function NavigationLink({
  icon,
  label,
  href,
  active,
}: {
  icon: typeof LayoutDashboard;
  label: string;
  href: string;
  active: boolean;
}) {
  const Icon = icon;
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestedAt = useRef<number | null>(null);
  const cancelPrefetch = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const schedulePrefetch = () => {
    if (active || (requestedAt.current !== null && Date.now() - requestedAt.current < 60_000) || timer.current !== null || !["/dashboard/orders", "/dashboard/products"].includes(href)) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      requestedAt.current = Date.now();
      try {
        router.prefetch(href);
      } catch {
        // An optional prefetch failure must never block normal navigation.
        requestedAt.current = null;
      }
    }, 200);
  };

  useEffect(() => cancelPrefetch, [active, href, cancelPrefetch]);

  return (
    <Link
      className={`sidebar-link${active ? " active" : ""}`}
      href={href}
      aria-label={label}
      title={label}
      prefetch={false}
      onMouseEnter={schedulePrefetch}
      onMouseLeave={cancelPrefetch}
      onFocus={schedulePrefetch}
      onBlur={cancelPrefetch}
      onClick={cancelPrefetch}
    >
      <span className="sidebar-icon" aria-hidden="true">
        <Icon size={17} strokeWidth={1.8} />
      </span>
      <span>{label}</span>
    </Link>
  );
}

export function DashboardSidebar() {
  const pathname = usePathname();
  const session = useSession();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside className="dashboard-sidebar" data-collapsed={collapsed}>
      <button
        type="button"
        className="sidebar-collapse-toggle"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        aria-controls="dashboard-sidebar-navigation"
        onClick={() => setCollapsed(value => !value)}
      >
        {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
      </button>
      <Link href="/dashboard" prefetch={false} className="brand" aria-label="ShopKit dashboard">
        <span>shop</span>
        <strong>kit</strong>
      </Link>

      <div className="store-switcher">
        <span className="store-avatar">{session?.tenant?.name?.charAt(0) || "S"}</span>
        <span>
          <strong>{session?.tenant?.name || "Your store"}</strong>
          <small>{session?.tenant?.slug || "Store workspace"}</small>
        </span>
      </div>

      <nav id="dashboard-sidebar-navigation" aria-label="Workspace navigation">
        <p className="nav-heading">WORKSPACE</p>
        {workspaceLinks.map(([icon, label, href]) => (
          <NavigationLink
            key={href}
            icon={icon}
            label={label}
            href={href}
            active={pathname === href}
          />
        ))}
        <div className="nav-divider" />
        <p className="nav-heading settings-heading">SETTINGS</p>
        {settingsLinks.map(([icon, label, href]) => (
          <NavigationLink
            key={href}
            icon={icon}
            label={label}
            href={href}
            active={pathname === href}
          />
        ))}
      </nav>

      <div className="profile-card">
        <Avatar className="profile-avatar">

          <AvatarFallback>{session?.user.name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <span>
          <strong>{session?.user.name}</strong>
          <small>{session?.user.email}</small>
        </span>
      </div>
    </aside>
  );
}
