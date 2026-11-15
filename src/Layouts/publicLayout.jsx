import { Outlet, useLocation } from "react-router-dom";
import { Suspense, useEffect } from "react";
import Navbar from "../components/layout/Navbar";
import Footer from "../components/layout/Footer";
import MobileTabBar from "../components/layout/MobileTabBar";
import { trackVisit } from "../lib/analytics";
import { warmUp } from "../lib/prefetch";

function PublicLayout() {
  const { pathname } = useLocation();

  // Count this visitor once per browser session.
  useEffect(() => {
    trackVisit();
    warmUp();
  }, []);

  // Start every page at the top when navigating.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="public-layout mm-shell">
      <Navbar />

      <main className="public-layout__main">
        {/* The page area has its own loading state, so the menu and tab bar
            stay on screen while the next page arrives. */}
        <Suspense
          fallback={
            <div className="mm-page-skeleton" aria-busy="true" aria-label="Loading">
              <span className="mm-skel mm-skel--title" />
              <span className="mm-skel mm-skel--bar" />
              <div className="mm-skel-grid">
                {Array.from({ length: 6 }).map((_, i) => (
                  <span key={i} className="mm-skel mm-skel--card" />
                ))}
              </div>
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>

      <Footer />
      <MobileTabBar />
    </div>
  );
}

export default PublicLayout;