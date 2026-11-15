// Loads the main pages and the data they show in the background, once the
// browser is idle, so tapping a link feels instant. Never blocks anything and
// quietly gives up on slow or data-saver connections.
import { prefetchData } from "./queryCache";
import ProductService from "../services/ProductService";
import EventService from "../services/eventService";
import ServiceService from "../services/services";
import { supabase } from "./supabase";

const pages = [
  () => import("../pages/marketplace/products"),
  () => import("../pages/marketplace/productDetails"),
  () => import("../pages/marketplace/vendors"),
  () => import("../pages/services/services"),
  () => import("../pages/events/Events"),
  () => import("../pages/marketplace/Cart"),
  () => import("../pages/account/Account"),
];

let started = false;

export function warmUp() {
  if (started || typeof window === "undefined") return;
  const connection = navigator.connection;
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || "")) return;
  started = true;

  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));

  idle(() => {
    prefetchData('products:[null,null,"",false,false]', async () => (await ProductService.getProducts({})) || []);
    prefetchData("categories:active", () => ProductService.getCategories());
    prefetchData("services:{}", async () => (await ServiceService.getServices({})) || []);
    prefetchData("vendors:active", async () => {
      const { data, error } = await supabase
        .from("vendors")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    });
    prefetchData("events:[null,false]", async () => (await EventService.getEvents({})) || []);
    prefetchData("events:[null,true]", async () => (await EventService.getEvents({ upcomingOnly: true })) || []);

    // page code, one at a time so the phone is never overloaded
    pages.forEach((load, index) => setTimeout(() => load().catch(() => {}), 400 * (index + 1)));
  });
}
