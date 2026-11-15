import ProductService from "../services/ProductService";
import useCachedQuery from "./useCachedQuery";

const EMPTY = [];

// Categories barely change, so they appear instantly after the first visit.
export default function useCategories() {
  const { data, loading } = useCachedQuery("categories:active", () => ProductService.getCategories(), {
    initial: EMPTY,
  });
  return { categories: data, loading };
}
