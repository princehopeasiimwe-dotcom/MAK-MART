import { useEffect, useState } from "react";
import {
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  MessageCircle,
  Store,
  ShoppingCart,
} from "lucide-react";

import useProducts from "../../hooks/useProducts";
import { peek } from "../../lib/queryCache";
import { useCart } from "../../hooks/useCart";
import Loader from "../../components/common/loader";
import ErrorMessage from "../../components/common/ErrorMessage";
import OrderModal from "../../components/marketplace/OrderModal";
import SignInToOrder from "../../components/marketplace/SignInToOrder";
import useAuth from "../../hooks/useAuth";
import MoreCampusFinds from "../../components/marketplace/MoreCampusFinds";
import { formatCurrency } from "../../utils/currency";
import { isOnPromo, discountPercent, promoEndsLabel } from "../../lib/promo";

import usePageSeo from "../../hooks/usePageSeo";
import useRatings from "../../hooks/useRatings";
import { StarRating } from "../../components/common/Stars";
import { trackProductView } from "../../lib/analytics";
import ReportButton from "../../components/common/ReportButton";

function ProductDetails() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const { getProduct, loading, error } =
    useProducts({ autoLoad: false });

  const { addToCart } = useCart();
  const { user, loading: authLoading } = useAuth();

  const [signInOpen, setSignInOpen] = useState(false);

  // If the product is already in a list we loaded, show it straight away
  // and refresh it in the background.
  const [product, setProduct] = useState(() => {
    for (const key of [
      'products:[null,null,"",false,false]',
      'products:[null,null,"",true,false]',
    ]) {
      const hit = (peek(key) || []).find((item) => String(item.id) === String(productId));
      if (hit) return hit;
    }
    return null;
  });

  const [orderModalOpen, setOrderModalOpen] =
    useState(false);

  usePageSeo({ title: product?.name || "Product", description: product?.description || (product?.name ? `Buy ${product.name} on MAK MART, Makerere University's student marketplace.` : undefined), image: product?.image_url });

  const { productStats } = useRatings();

  useEffect(() => {
    getProduct(productId).then((result) => {
      if (result) setProduct(result);
      if (result?.id) trackProductView(result.id);
    });
  }, [productId, getProduct]);

  // The "Order" button on a product card opens this page with ?order=1:
  // go straight to the order form (or the sign-in prompt).
  const wantsOrder = searchParams.get("order") === "1";
  useEffect(() => {
    if (!wantsOrder || !product || authLoading) return;
    const timer = setTimeout(() => {
      setSearchParams({}, { replace: true });
      if (user) setOrderModalOpen(true);
      else setSignInOpen(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [wantsOrder, product, authLoading, user, setSearchParams]);

  if (loading && !product) {
    return <Loader message="Loading product..." />;
  }

  if (error && !product) {
    return (
      <ErrorMessage
        message={error}
      />
    );
  }

  if (!product) {
    return null;
  }

  const image =
    product.image_url ||
    product.images?.[0] ||
    product.images?.[0]?.url;

  const vendor =
    product.vendor ||
    product.vendors;

  const vendorName =
    vendor?.business_name ||
    product.vendor_name ||
    "MAK MART Vendor";

  return (
    <section className="page product-details-page">
      <button
        className="back-button"
        onClick={() => navigate(-1)}
      >
        <ArrowLeft size={18} />
        Back
      </button>

      <div className="product-details">
        <div className="product-details__image">
          {image ? (
            <img
              src={image}
              alt={product.name}
            />
          ) : (
            <div className="image-placeholder">
              No image available
            </div>
          )}
        </div>

        <div className="product-details__content">
          <span className="eyebrow">
            {product.categories?.name || "MARKETPLACE"}
          </span>

          <h1>{product.name}</h1>

          <StarRating
            value={productStats.get(product.id)?.rating_avg}
            count={productStats.get(product.id)?.rating_count}
            size={18}
            showEmpty
          />

          {isOnPromo(product) ? (
            <div className="promo-price">
              <span className="promo-price__tag">
                -{discountPercent(product)}% promotion
                {promoEndsLabel(product) ? ` · ${promoEndsLabel(product)}` : ""}
              </span>
              <s className="promo-price__old">
                {formatCurrency(product.compare_at_price)}
              </s>
              <h2>{formatCurrency(product.price || 0)}</h2>
            </div>
          ) : (
            <h2>
              {formatCurrency(product.price || 0)}
            </h2>
          )}

          <p>
            {product.description ||
              "No description provided."}
          </p>

          <div className="seller-box">
            <Store size={22} />

            <div>
              <small>SOLD BY</small>
              <strong>{vendorName}</strong>
            </div>
          </div>

          <div className="product-details__actions">
            <button
              className="primary-button"
              disabled={authLoading}
              onClick={() =>
                user ? setOrderModalOpen(true) : setSignInOpen(true)
              }
            >
              <MessageCircle size={18} />
              Order on WhatsApp
            </button>

            <button
              className="secondary-button"
              onClick={() => addToCart(product)}
            >
              <ShoppingCart size={18} />
              Add to cart
            </button>
          </div>

          <ReportButton type="product" id={product.id} label="Report this product" />
        </div>
      </div>

      <SignInToOrder isOpen={signInOpen} onClose={() => setSignInOpen(false)} />

      <OrderModal
        product={product}
        isOpen={orderModalOpen && Boolean(user)}
        onClose={() => setOrderModalOpen(false)}
      />

      <MoreCampusFinds
        currentId={product.id}
        categoryId={product.category_id}
      />
    </section>
  );
}

export default ProductDetails;