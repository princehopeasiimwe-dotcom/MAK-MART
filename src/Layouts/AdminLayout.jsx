import { useMemo, useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import useAuth from "../hooks/useAuth";
import useUnreadMessages from "../hooks/useUnreadMessages";
import NotificationBell from "../components/common/NotificationBell";
import DashboardNav from "../components/dashboard/DashboardNav";
import DashboardTopbar from "../components/dashboard/DashboardTopbar";
import { ADMIN_GROUPS, buildAdminNav, buildAdminActions } from "../components/dashboard/navConfig";

// Admins get the same navigation as sellers: the menu rail on desktop, the dock,
// Create button and menu sheet on phones, and the Ctrl K jump bar.
function AdminLayout() {
  const { signOut, user } = useAuth();
  const unread = useUnreadMessages(user?.id);
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);

  const items = useMemo(() => buildAdminNav({ unread }), [unread]);
  const actions = useMemo(() => buildAdminActions(), []);

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  return (
    <div className="dashboard-layout dn-layout admin-layout">
      <DashboardNav
        items={items}
        actions={actions}
        groups={ADMIN_GROUPS}
        BrandIcon={ShieldCheck}
        brandName="MAK MART Admin"
        roleLabel="CONTROL CENTRE"
        canChangePlan={false}
        aiOn={false}
        dockSecondKey="orders"
        paletteOpen={paletteOpen}
        setPaletteOpen={setPaletteOpen}
        onOpenPlans={() => {}}
        onShare={() => {}}
        onSignOut={handleSignOut}
      />

      <main className="dashboard-main">
        <DashboardTopbar
          brandName="MAK MART Admin"
          roleLabel="CONTROL CENTRE"
          BrandIcon={ShieldCheck}
          aiOn={false}
          placeholder="Jump to anything: vendors, payments, settings…"
          onOpenPalette={() => setPaletteOpen(true)}
        >
          <NotificationBell />
        </DashboardTopbar>

        <Outlet />
      </main>
    </div>
  );
}

export default AdminLayout;
