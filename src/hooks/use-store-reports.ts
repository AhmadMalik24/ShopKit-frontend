"use client";
import { useStoreResource } from "./use-store-resource";
import type { Order, Product } from "@/lib/api";
import { buildStoreReports } from "@/lib/store-reports";
export function useStoreReports(range = "Month") {
  const resource = useStoreResource<Order[]>("/orders", []);
  const catalog = useStoreResource<Product[]>("/products", []);
  return { resource: { ...resource, loading: resource.loading || catalog.loading, error: [resource.error, catalog.error && `Product details: ${catalog.error}`].filter(Boolean).join(" "), reload: async () => { const results = await Promise.all([resource.reload(), catalog.reload()]); return results.every(Boolean); } }, ...buildStoreReports(resource.data, catalog.data, range) };
}
