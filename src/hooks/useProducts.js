import { useCallback, useState } from "react";
import ProductService from "../services/ProductService";
import useCachedQuery from "./useCachedQuery";
import { invalidate } from "../lib/queryCache";

const EMPTY = [];

function useProducts(options = {}) {
  const {
    vendorId = null,
    category = null,
    search = "",
    featured = false,
    includeUnavailable = false,
    autoLoad = true,
  } = options;

  const key = `products:${JSON.stringify([vendorId, category, search, featured, includeUnavailable])}`;

  const {
    data: products,
    loading: listLoading,
    error: listError,
    refresh,
    mutate,
  } = useCachedQuery(
    key,
    async () =>
      (await ProductService.getProducts({ vendorId, category, search, featured, includeUnavailable })) || [],
    { enabled: autoLoad, initial: EMPTY }
  );

  // used only by getProduct(), so loading one product still shows a spinner as before
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const fetchProducts = useCallback(() => refresh({ force: true }), [refresh]);

  const getProduct = useCallback(async (id) => {
    try {
      setBusy(true);
      setError(null);
      return await ProductService.getProductById(id);
    } catch (err) {
      console.error("Failed to load product:", err);
      setError(err.message || "Failed to load product.");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const createProduct = async (productData, imageUrl) => {
    try {
      return await ProductService.createProduct(productData, imageUrl);
    } finally {
      invalidate("products:");
      await fetchProducts();
    }
  };

  const updateProduct = async (id, updates, imageUrl) => {
    try {
      return await ProductService.updateProduct(id, updates, imageUrl);
    } finally {
      invalidate("products:");
      await fetchProducts();
    }
  };

  const deleteProduct = async (id) => {
    await ProductService.deleteProduct(id);
    invalidate("products:");
    mutate((current) => current.filter((product) => product.id !== id));
  };

  return {
    products,
    loading: listLoading || busy,
    error: error || listError,

    fetchProducts,
    getProduct,
    createProduct,
    updateProduct,
    deleteProduct,
  };
}

export default useProducts;
