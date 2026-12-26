import { useCallback, useEffect, useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import useAuth from "../../hooks/useAuth";
import useUnreadMessages from "../../hooks/useUnreadMessages";
import NotificationBell from "../common/NotificationBell";
import SellProductsCard from "../provider/SellProductsCard";
import OfferServiceCard from "../vendor/OfferServiceCard";
import UniversityEmailCard from "../vendor/UniversityEmailCard";
import SubscriptionService from "../../services/subscriptionService";
import { aiEnabled } from "../../services/aiService";
import PlanPickerModal from "../plans/PlanPickerModal";
import PlanStatusChip from "../plans/PlanStatusChip";
import DashboardNav from "../dashboard/DashboardNav";
import DashboardTopbar from "../dashboard/DashboardTopbar";
import { buildNav, buildActions, dockSecondKey } from "../dashboard/navConfig";

// A vendor or provider must choose Free or a paid plan before the dashboard opens.
// Shoppers without a store or service profile are never asked.
function needsPlanChoice(status) {
  if (!status) return false;
  if (status.choice == null) return true;
  return status.choice === "paid" && !status.subscription && !status.pending;
}

// Pages that only make sense once the account owns that kind of record.
// Everything else (dashboard, messages) is open to every signed-in account.
const NEEDS_STORE = ["products", "orders", "sales", "events"];
const NEEDS_SERVICES = ["services", "requests"];

// ONE sidebar for vendors, service providers and ordinary accounts, so the
// menu is the same wherever you are. /vendor/* and /provider/* both use it.
function SellerDashboardLayout() {
  const { vendor, serviceProvider, profile, isAdmin, signOut, user } = useAuth();

  const sellerRecord = Boolean(vendor || serviceProvider) && !isAdmin;
  const [planStatus, setPlanStatus] = useState(null);
  const [plans, setPlans] = useState([]);
  const [planMenuOpen, setPlanMenuOpen] = useState(false);

  const userId = user?.id;
  const loadPlanStatus = useCallback(async () => {
    if (!userId || !sellerRecord) return;
    try {
      setPlanStatus(await SubscriptionService.getMyPlanStatus(userId));
    } catch {
      // never block the dashboard because of a plan lookup
      setPlanStatus({ choice: "legacy", subscription: null, pending: false, latestPayment: null });
    }
  }, [userId, sellerRecord]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadPlanStatus();
    if (sellerRecord) {
      SubscriptionService.listPlans().then(setPlans).catch(() => setPlans([]));
    }
  }, [loadPlanStatus, sellerRecord]);

  const planLoading = sellerRecord && !planStatus;
  const mustChoosePlan = sellerRecord && needsPlanChoice(planStatus);
  const currentPlanName = plans.find((plan) => plan.id === planStatus?.subscription?.plan_id)?.name;
  const unread = useUnreadMessages(user?.id);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const area = pathname.startsWith("/provider") ? "provider" : "vendor";
  const page = pathname.split("/")[2] || "dashboard";

  const hasStore = Boolean(vendor);
  const hasServices = Boolean(serviceProvider);

  const missingStore = !hasStore && (
    NEEDS_STORE.includes(page) ||
    (area === "vendor" && ["insights", "profile"].includes(page))
  );
  const missingServices = !hasServices && (
    NEEDS_SERVICES.includes(page) ||
    (area === "provider" && ["insights", "profile"].includes(page))
  );

  const label = area === "provider" && hasServices
    ? "SERVICE PROVIDER"
    : hasStore
    ? "VENDOR STORE"
    : hasServices
    ? "SERVICE PROVIDER"
    : "MY ACCOUNT";

  const name =
    (area === "provider" ? serviceProvider?.business_name : vendor?.business_name) ||
    vendor?.business_name ||
    serviceProvider?.business_name ||
    profile?.full_name ||
    "Welcome";

  // Insights and Profile exist for both sides; point at whichever the account has.
  const side = !hasStore && hasServices ? "provider" : "vendor";

  const items = useMemo(
    () => buildNav({ area, side, hasStore, hasServices, unread }),
    [area, side, hasStore, hasServices, unread]
  );
  const actions = useMemo(() => buildActions({ hasStore, hasServices }), [hasStore, hasServices]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toast, setToast] = useState("");

  const handleShare = async () => {
    const useProvider = hasServices && (!hasStore || area === "provider");
    const record = useProvider ? serviceProvider : vendor;
    if (!record?.id) return;

    const origin = window.location.origin;
    const link = useProvider
      ? `${origin}/providers/${record.id}?ref=status`
      : `${origin}/marketplace/vendors/${record.id}?ref=status`;
    const text = `${record.business_name} on MAK MART, Makerere's student marketplace.\n${link}`;

    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
    }

    try {
      await navigator.clipboard.writeText(link);
      setToast("Store link copied");
    } catch {
      setToast("Couldn't copy the link. Open Home to share it.");
    }
    setTimeout(() => setToast(""), 2600);
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  let content = <Outlet />;
  if (planLoading) {
    content = <section className="dashboard-page"><p>Loading your account…</p></section>;
  } else if (!isAdmin) {
    if (missingStore) content = <section className="dashboard-page"><SellProductsCard /></section>;
    else if (missingServices) content = <section className="dashboard-page"><OfferServiceCard /></section>;
  }

  const planChipReady = sellerRecord && planStatus && !mustChoosePlan;
  const planChip = planChipReady ? (
    <PlanStatusChip
      status={planStatus}
      planName={currentPlanName}
      onOpen={() => setPlanMenuOpen(true)}
    />
  ) : null;

  return (
    <div className="dashboard-layout dn-layout">
      <DashboardNav
        items={items}
        actions={actions}
        brandName={name}
        roleLabel={label}
        planSlot={planChip}
        canChangePlan={Boolean(planChipReady)}
        aiOn={aiEnabled}
        dockSecondKey={dockSecondKey({ hasStore, hasServices })}
        paletteOpen={paletteOpen}
        setPaletteOpen={setPaletteOpen}
        onOpenPlans={() => setPlanMenuOpen(true)}
        onShare={handleShare}
        onSignOut={handleSignOut}
      />

      <main className="dashboard-main">
        <DashboardTopbar
          brandName={name}
          roleLabel={label}
          aiOn={aiEnabled}
          onOpenPalette={() => setPaletteOpen(true)}
        >
          {planChip && <span className="dn-phone-only">{planChip}</span>}
          <NotificationBell />
        </DashboardTopbar>

        {sellerRecord && planStatus && (mustChoosePlan || planMenuOpen) && (
          <PlanPickerModal
            mode={mustChoosePlan ? "required" : "browse"}
            status={planStatus}
            onClose={() => setPlanMenuOpen(false)}
            onChanged={async () => {
              setPlanMenuOpen(false);
              await loadPlanStatus();
            }}
          />
        )}

        <section className="dashboard-page dashboard-page--notice">
          <UniversityEmailCard />
        </section>

        {content}
      </main>

      {toast && <div className="dn-toast" role="status">{toast}</div>}
    </div>
  );
}

export default SellerDashboardLayout;
