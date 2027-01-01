import { useMemo } from "react";

import useProducts from "../../hooks/useProducts";
import useCategories from "../../hooks/useCategories";
import useEvents from "../../hooks/useEvents";
import ProductSection from "../../components/home/ProductSection";
import CategoryChips from "../../components/home/CategoryChips";
import ServicePreview from "../../components/home/ServicesPreview";
import VendorCTA from "../../components/home/VendorCTA";
import EventsCarousel from "../../components/home/EventsCarousel";
import HomeTiles from "../../components/home/HomeTiles";
import SponsorsRibbon from "../../components/home/SponsorsRibbon";
import { isOnPromo, sortPromos } from "../../lib/promo";

import usePageSeo from "../../hooks/usePageSeo";

function Home() {
  usePageSeo({ title: "" });

  const { products: featured, loading: featuredLoading } = useProducts({ featured: true });
  const { products: allProducts, loading: allLoading } = useProducts({});
  const { events, loading: eventsLoading } = useEvents();

  const { categories: allCategories } = useCategories();
  const categories = useMemo(
    () => allCategories.filter((category) => !category.parent_id).slice(0, 8),
    [allCategories]
  );

  // products on promotion come first on the home page
  const promos = useMemo(
    () => sortPromos(allProducts.filter(isOnPromo)).slice(0, 8),
    [allProducts]
  );

  // newest items in the last 2 weeks (or just the newest few)
  const fresh = useMemo(() => {
    const sorted = [...allProducts].sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );
    return sorted.slice(0, 8);
  }, [allProducts]);

  // "Campus favourites" = featured products; if none are featured yet,
  // fall back to the newest products so the section is never empty.
  const favourites = useMemo(
    () => (featured.length ? featured : allProducts).slice(0, 4),
    [featured, allProducts]
  );

  // "Recommended for you" = other products not already shown above.
  const recommended = useMemo(() => {
    const shown = new Set(favourites.map((product) => product.id));
    return allProducts.filter((product) => !shown.has(product.id)).slice(0, 4);
  }, [allProducts, favourites]);

  return (
    <div className="mm-home">
      <EventsCarousel events={events || []} loading={eventsLoading} />

      <SponsorsRibbon />

      <CategoryChips categories={categories} />

      <HomeTiles
        title="Deals this week"
        subtitle="SPECIAL DEALS"
        products={promos}
        dark
        viewAllTo="/marketplace/products?promo=1"
      />

      <HomeTiles title="New this week" subtitle="JUST ADDED" products={fresh} />

      <ProductSection
        title="Campus favourites"
        subtitle="TRENDING ON MAK MART"
        products={favourites}
        loading={featuredLoading || allLoading}
      />

      <ServicePreview />

      {recommended.length > 0 && (
        <ProductSection
          title="Recommended for you"
          subtitle="PICKED FOR YOU"
          products={recommended}
          loading={false}
        />
      )}

      <VendorCTA />
    </div>
  );
}

export default Home;