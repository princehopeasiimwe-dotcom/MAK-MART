import {
  LayoutDashboard,
  Package,
  CalendarDays,
  ShoppingCart,
  User,
  Wrench,
  Inbox,
  MessageSquare,
  Receipt,
  BarChart3,
  Tag,
  Share2,
  Store,
  BriefcaseBusiness,
  Star,
  Flag,
  Wallet,
  Settings,
} from "lucide-react";

// The menu groups, in order. The first group has no heading.
export const GROUPS = [
  { id: "main", title: "" },
  { id: "sell", title: "Sell" },
  { id: "grow", title: "Grow" },
  { id: "account", title: "Account" },
];

// The admin menu uses the same pieces with its own groups.
export const ADMIN_GROUPS = [
  { id: "main", title: "" },
  { id: "marketplace", title: "Marketplace" },
  { id: "trust", title: "Trust" },
  { id: "setup", title: "Setup" },
];

export function buildAdminNav({ unread }) {
  return [
    { key: "home", group: "main", to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, keywords: "home overview" },
    { key: "orders", group: "main", to: "/admin/orders", label: "Orders", icon: ShoppingCart, keywords: "purchases customers" },
    { key: "messages", group: "main", to: "/admin/messages", label: "Messages", icon: MessageSquare, badge: unread, keywords: "chat inbox" },
    { key: "vendors", group: "marketplace", to: "/admin/vendors", label: "Vendors", icon: Store, keywords: "stores sellers approve" },
    { key: "products", group: "marketplace", to: "/admin/products", label: "Products", icon: Package, keywords: "items listings" },
    { key: "services", group: "marketplace", to: "/admin/services", label: "Services", icon: BriefcaseBusiness, keywords: "providers" },
    { key: "events", group: "marketplace", to: "/admin/events", label: "Events", icon: CalendarDays, keywords: "adverts upcoming" },
    { key: "reports", group: "trust", to: "/admin/reports", label: "Reports", icon: BarChart3, keywords: "analytics statistics" },
    { key: "complaints", group: "trust", to: "/admin/complaints", label: "Complaints", icon: Flag, keywords: "issues disputes" },
    { key: "reviews", group: "trust", to: "/admin/reviews", label: "Reviews", icon: Star, keywords: "ratings feedback" },
    { key: "categories", group: "setup", to: "/admin/categories", label: "Categories", icon: Tag, keywords: "organise browse" },
    { key: "plans", group: "setup", to: "/admin/plans", label: "Plans & payments", icon: Wallet, keywords: "subscriptions prices approve money exchange rate payee ai" },
    { key: "settings", group: "setup", to: "/admin/settings", label: "Settings", icon: Settings, keywords: "limits platform" },
  ];
}

export function buildAdminActions() {
  return [
    { key: "review-payments", label: "Review payments", icon: Wallet, to: "/admin/plans" },
    { key: "add-category", label: "Add a category", icon: Tag, to: "/admin/categories?new=1" },
  ];
}

// ONE definition of the dashboard menu. The desktop rail, the phone dock,
// the launcher and the jump bar are all built from this list.
export function buildNav({ area, side, hasStore, hasServices, unread }) {
  const both = hasStore && hasServices;

  const items = [
    { key: "home", group: "main", to: `/${area}/dashboard`, label: "Home", icon: LayoutDashboard, keywords: "dashboard overview" },
    { key: "orders", group: "main", to: "/vendor/orders", label: "Orders", icon: ShoppingCart, keywords: "customers buy purchases" },
    { key: "requests", group: "main", to: "/provider/requests", label: "Requests", icon: Inbox, keywords: "bookings service enquiries" },
    { key: "messages", group: "main", to: `/${area}/messages`, label: "Messages", icon: MessageSquare, badge: unread, keywords: "chat inbox" },
    { key: "products", group: "sell", to: "/vendor/products", label: "Products", icon: Package, keywords: "items stock shop" },
    { key: "services", group: "sell", to: "/provider/services", label: "Services", icon: Wrench, keywords: "packages offer" },
    { key: "events", group: "sell", to: "/vendor/events", label: "Events", icon: CalendarDays, keywords: "advertise upcoming" },
    { key: "sales", group: "grow", to: "/vendor/sales", label: "Sales report", icon: Receipt, keywords: "revenue money income" },
    { key: "insights", group: "grow", to: `/${side}/insights`, label: both ? "Store insights" : "Insights", icon: BarChart3, keywords: "analytics views statistics" },
  ];

  if (both) {
    items.push({ key: "insights-service", group: "grow", to: "/provider/insights", label: "Service insights", icon: BarChart3, keywords: "analytics views statistics" });
  }

  items.push({ key: "profile", group: "account", to: `/${side}/profile`, label: both ? "Store profile" : "Profile", icon: User, keywords: "account settings details" });

  if (both) {
    items.push({ key: "profile-service", group: "account", to: "/provider/profile", label: "Service profile", icon: User, keywords: "account settings details" });
  }

  return items;
}

// Things you create. They open the page with the form already showing.
export function buildActions({ hasStore, hasServices }) {
  const sellsProducts = hasStore || !hasServices;
  const sellsServices = hasServices || !hasStore;
  const actions = [];

  if (sellsProducts) actions.push({ key: "add-product", label: "Add a product", icon: Tag, to: "/vendor/products?new=1" });
  if (sellsServices) actions.push({ key: "add-service", label: "Add a service", icon: Wrench, to: "/provider/services?new=1" });
  if (sellsProducts) actions.push({ key: "add-event", label: "Post an event", icon: CalendarDays, to: "/vendor/events?new=1" });
  if (hasStore || hasServices) actions.push({ key: "share-store", label: "Share my store link", icon: Share2, run: "share" });

  return actions;
}

// Orders for sellers of products, Requests for people who only offer services.
export function dockSecondKey({ hasStore, hasServices }) {
  return hasServices && !hasStore ? "requests" : "orders";
}

// Simple, forgiving search over page and action names (and a few keywords).
export function matchEntries(query, entries) {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  const words = q.split(/\s+/);

  return entries
    .map((entry) => {
      const label = entry.label.toLowerCase();
      const haystack = `${label} ${entry.keywords || ""} ${entry.type === "action" ? "create new add" : ""}`.toLowerCase();
      let score = 0;
      for (const word of words) {
        if (label.startsWith(word)) score += 3;
        else if (label.split(" ").some((part) => part.startsWith(word))) score += 2;
        else if (haystack.includes(word)) score += 1;
        else return null;
      }
      return { entry, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .map((row) => row.entry);
}

const RECENT_KEY = "mm_dash_recent";

export function readRecent() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((k) => typeof k === "string").slice(0, 4) : [];
  } catch {
    return [];
  }
}

export function rememberRecent(key) {
  const next = [key, ...readRecent().filter((k) => k !== key)].slice(0, 4);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* recent pages are only a convenience */
  }
  return next;
}
