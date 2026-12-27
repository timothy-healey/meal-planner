import { useEffect, useState } from 'react';
import { usePlanVersion } from '../providers/DatabaseProvider';
import { useProducts } from './useProducts';
import type { ProductRow } from '../types/db';

/** Every product by id, or null until the first read. Reloads when a product is tagged or renamed. */
export function useProductMap(): Map<string, ProductRow> | null {
  const { getAll } = useProducts();
  const { planVersion } = usePlanVersion();
  const [products, setProducts] = useState<Map<string, ProductRow> | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAll()
      .then((all) => { if (!cancelled) setProducts(new Map(all.map((p) => [p.id, p]))); })
      // Only hints and macros use these, and both fall back to what the recipe says.
      .catch(() => { if (!cancelled) setProducts((prev) => prev ?? new Map()); });
    return () => { cancelled = true; };
  }, [getAll, planVersion]);

  return products;
}
