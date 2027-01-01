import "../../styles/pack54.css";
import { Link } from "react-router-dom";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { formatCurrency } from "../../utils/currency";
import { isOnPromo, discountPercent } from "../../lib/promo";

// A sideways-scrolling strip of small product tiles (used for deals and new items).
function HomeTiles({ title, subtitle, products = [], dark = false, viewAllTo = "/marketplace/products" }) {
  if (!products.length) return null;

  return (
    <section className={`mm-tiles ${dark ? "mm-tiles--dark" : ""}`}>
      <div className="mm-container">
        <div className="mm-tiles__head">
          <div>
            {subtitle && <span className="mm-eyebrow">{subtitle}</span>}
            <h2>{title}</h2>
          </div>
          <Link to={viewAllTo} className="mm-viewall">
            See all <ArrowRight size={16} />
          </Link>
        </div>

        <div className="mm-tiles__row">
          {products.map((product) => {
            const image = product.image_url || product.image || "";
            const promo = isOnPromo(product);
            const off = promo ? discountPercent(product) : 0;
            return (
              <Link key={product.id} to={`/marketplace/products/${product.id}`} className="mm-tile">
                <span className="mm-tile__img">
                  {image ? (
                    <img src={image} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <ShoppingBag size={28} aria-hidden="true" />
                  )}
                  {off > 0 && <span className="mm-tile__off">-{off}%</span>}
                </span>
                <span className="mm-tile__price">{formatCurrency(product.price || 0)}</span>
                <span className="mm-tile__name">{product.name}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default HomeTiles;