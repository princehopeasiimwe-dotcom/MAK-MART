import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, BriefcaseBusiness, Camera, Laptop, Shirt, Sparkles, Tag, UtensilsCrossed } from "lucide-react";
import useProducts from "../../hooks/useProducts";
import useCategories from "../../hooks/useCategories";
import useEvents from "../../hooks/useEvents";
import ProductSection from "../../components/home/ProductSection";
import CategoryChips from "../../components/home/CategoryChips";
import ServicePreview from "../../components/home/ServicesPreview";
import VendorCTA from "../../components/home/VendorCTA";
import EventsCarousel from "../../components/home/EventsCarousel";
import SponsorsRibbon from "../../components/home/SponsorsRibbon";
import { isOnPromo, sortPromos } from "../../lib/promo";
import usePageSeo from "../../hooks/usePageSeo";

const quickLinks = [
  { label: "Tech & gadgets", icon: Laptop, query: "electronics" },
  { label: "Fashion", icon: Shirt, query: "fashion" },
  { label: "Books & study", icon: BookOpen, query: "books" },
  { label: "Food", icon: UtensilsCrossed, query: "food" },
  { label: "Services", icon: BriefcaseBusiness, to: "/services" },
  { label: "Fresh deals", icon: Tag, to: "/marketplace/products?promo=1" },
];

function Home() {
  usePageSeo({ title: "" });
  const navigate = useNavigate();
  const { products: featured, loading: featuredLoading } = useProducts({ featured: true });
  const { products: allProducts, loading: allLoading } = useProducts({});
  const { events, loading: eventsLoading } = useEvents();
  const { categories: allCategories } = useCategories();
  const categories = useMemo(() => allCategories.filter((category) => !category.parent_id).slice(0, 8), [allCategories]);
  const promos = useMemo(() => sortPromos(allProducts.filter(isOnPromo)).slice(0, 4), [allProducts]);
  const favourites = useMemo(() => (featured.length ? featured : allProducts).slice(0, 4), [featured, allProducts]);
  const recommended = useMemo(() => {
    const shown = new Set(favourites.map((product) => product.id));
    return allProducts.filter((product) => !shown.has(product.id)).slice(0, 4);
  }, [allProducts, favourites]);

  const search = (event) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("q")?.trim();
    navigate(value ? `/marketplace/products?search=${encodeURIComponent(value)}` : "/marketplace/products");
  };

  return (
    <div className="mm-home mm-home-refresh">
      <section className="mm-hero-refresh mm-container">
        <div className="mm-hero-refresh__copy">
          <span className="mm-hero-refresh__eyebrow"><Sparkles size={15}/> MADE FOR MAKERERE</span>
          <h1>Campus life.<br/><span>Sorted.</span></h1>
          <p>Find the good stuff, discover student businesses and make your next campus move.</p>
          <form className="mm-hero-refresh__search" onSubmit={search} role="search">
            <input name="q" type="search" placeholder="What are you looking for today?" aria-label="Search marketplace" />
            <button type="submit">Find it <ArrowRight size={17}/></button>
          </form>
          <div className="mm-hero-refresh__links">
            <span>Popular:</span>
            <button onClick={() => navigate("/marketplace/products?search=phone")}>Phones</button>
            <button onClick={() => navigate("/marketplace/products?search=books")}>Books</button>
            <button onClick={() => navigate("/marketplace/products?promo=1")}>Deals</button>
          </div>
        </div>
        <div className="mm-hero-refresh__visual" aria-label="Campus shopping illustration">
          <div className="mm-hero-refresh__photo"></div>
          <div className="mm-hero-refresh__floating mm-hero-refresh__floating--top"><span className="mm-hero-refresh__float-icon"><Tag size={19}/></span><span><b>Good finds</b><small>All around campus</small></span></div>
          <div className="mm-hero-refresh__floating mm-hero-refresh__floating--bottom"><span className="mm-hero-refresh__float-icon"><BriefcaseBusiness size={19}/></span><span><b>Student sellers</b><small>Support local talent</small></span></div>
          <div className="mm-hero-refresh__orb" aria-hidden="true"></div>
        </div>
      </section>

      <section className="mm-quick-discover mm-container" aria-label="Quick links">
        {quickLinks.map(({ label, icon: Icon, query, to }) => (
          <Link key={label} to={to || `/marketplace/products?search=${encodeURIComponent(query)}`} className="mm-quick-discover__item">
            <span><Icon size={21}/></span><b>{label}</b><ArrowRight className="mm-quick-discover__arrow" size={15}/>
          </Link>
        ))}
      </section>

      <EventsCarousel events={events || []} loading={eventsLoading} />
      <SponsorsRibbon />
      <CategoryChips categories={categories} />

      {promos.length > 0 && <ProductSection title="Deals worth a look" subtitle="REAL SAVINGS, WHEN AVAILABLE" products={promos} loading={false} viewAllTo="/marketplace/products?promo=1" />}
      <ProductSection title="Campus favourites" subtitle="POPULAR ON MAK MART" products={favourites} loading={featuredLoading || allLoading} />
      <ServicePreview />
      {recommended.length > 0 && <ProductSection title="More to discover" subtitle="KEEP EXPLORING" products={recommended} loading={false} />}
      <VendorCTA />
    </div>
  );
}

export default Home;
