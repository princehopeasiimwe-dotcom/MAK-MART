import "../../styles/pack54.css";
import { useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, Heart, ShoppingBag, ShoppingCart } from "lucide-react";
import { formatCurrency } from "../../utils/currency";
import { useCart } from "../../hooks/useCart";
import useWishlist from "../../hooks/useWishlist";
import useRatings from "../../hooks/useRatings";
import { StarRating } from "../common/Stars";
import { isOnPromo, discountPercent } from "../../lib/promo";

function ProductCard({ product }) {
  const { addToCart } = useCart();
  const { has, toggle } = useWishlist();
  const { productStats, vendorStats } = useRatings();
  const [imageFailed, setImageFailed] = useState(false);
  const [added, setAdded] = useState(false);

  const productId = product?.id;
  const link = productId ? `/marketplace/products/${productId}` : "/marketplace/products";

  const image = product?.image_url || product?.image || "";
  const vendor = product?.vendors || product?.vendor;
  const vendorName = vendor?.business_name || product?.vendor_name || "MAK MART Vendor";
  const location = product?.location || vendor?.location || "Makerere";

  const stock = product?.stock_quantity;
  const soldOut = product?.is_available === false || stock === 0;
  const lowStock = !soldOut && typeof stock === "number" && stock <= 5;

  const onPromo = !soldOut && isOnPromo(product);
  const off = onPromo ? discountPercent(product) : 0;
  const saved = productId ? has(productId) : false;

  const rating = productStats.get(productId)?.rating_avg ?? vendorStats.get(product?.vendor_id)?.rating_avg;
  const ratingCount = productStats.get(productId)?.rating_count ?? vendorStats.get(product?.vendor_id)?.rating_count;

  const handleAdd = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (soldOut) return;
    addToCart(product);
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };

  const handleSave = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (productId) toggle(productId);
  };

  return (
    <article className="mm-card mm-c2">
      <div className="mm-c2__media">
        <Link to={link} className="mm-c2__imagelink" aria-label={product?.name}>
          {image && !imageFailed ? (
            <img
              src={image}
              alt={product?.name || "Product"}
              loading="lazy"
              decoding="async"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <span className="mm-c2__noimage" aria-hidden="true">
              <ShoppingBag size={34} />
            </span>
          )}
        </Link>

        {soldOut ? (
          <span className="mm-c2__badge mm-c2__badge--out">Sold out</span>
        ) : onPromo && off > 0 ? (
          <span className="mm-c2__badge">-{off}%</span>
        ) : null}

        <button
          type="button"
          className={`mm-c2__heart ${saved ? "is-saved" : ""}`}
          onClick={handleSave}
          aria-label={saved ? "Remove from saved" : "Save this item"}
          aria-pressed={saved}
        >
          <Heart size={20} fill={saved ? "currentColor" : "none"} />
        </button>
      </div>

      <div className="mm-c2__body">
        <p className="mm-c2__pricerow">
          <span className={`mm-c2__price ${onPromo ? "is-promo" : ""}`}>
            {formatCurrency(product?.price || 0)}
          </span>
          {onPromo && product?.compare_at_price ? (
            <s className="mm-c2__old" aria-label="Old price">
              {formatCurrency(product.compare_at_price)}
            </s>
          ) : null}
        </p>

        <Link to={link} className="mm-c2__title">
          {product?.name || "Unnamed product"}
        </Link>

        <p className="mm-c2__sub">
          <span className="mm-c2__shop">{vendorName}</span>
          {vendor?.is_verified && (
            <BadgeCheck size={14} className="mm-c2__verified" aria-label="Verified vendor" />
          )}
          <span className="mm-c2__dot" aria-hidden="true">·</span>
          <span className="mm-c2__place">{location}</span>
        </p>

        <div className="mm-c2__meta">
          {rating ? <StarRating value={rating} count={ratingCount} size={13} /> : <span />}
          {lowStock && <span className="mm-c2__low">Only {stock} left</span>}
        </div>

        <div className="mm-c2__actions">
          {soldOut ? (
            <span className="mm-c2__soldout">Out of stock</span>
          ) : (
            <>
              <button
                type="button"
                className={`mm-c2__add ${added ? "is-added" : ""}`}
                onClick={handleAdd}
                aria-label="Add to cart"
              >
                <ShoppingCart size={18} aria-hidden="true" />
                <span>{added ? "Added" : "Add"}</span>
              </button>
              <Link to={`${link}?order=1`} className="mm-c2__order">
                Order
              </Link>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

export default ProductCard;