import { Suspense } from "react";
import { cookies } from "next/headers";
import { StockWorkspace } from "@/components/stock/StockWorkspace";
import { StockSkeleton } from "@/components/ui/PageSkeletons";
import { backendFetch } from "@/lib/backend";
import { sessionCookieName } from "@/lib/cookies";
import type { Category, ItemsResponse } from "@/lib/types";

async function StockContent() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName())?.value;

  let initialItems: ItemsResponse = {
    items: [],
    meta: { total_active: 0, low_stock_count: 0, out_of_stock_count: 0 },
  };
  let initialCategories: Category[] = [];

  if (token) {
    try {
      const [itemsRes, categoriesRes] = await Promise.all([
        backendFetch("/api/v1/items", { token }),
        backendFetch("/api/v1/categories", { token }),
      ]);

      if (itemsRes.ok) {
        initialItems = (await itemsRes.json()) as ItemsResponse;
      }
      if (categoriesRes.ok) {
        const body = (await categoriesRes.json()) as { categories: Category[] };
        initialCategories = body.categories;
      }
    } catch {
      // Client workspace handles retry and error display
    }
  }

  return (
    <StockWorkspace
      initialItems={initialItems.items}
      initialMeta={initialItems.meta}
      initialCategories={initialCategories}
    />
  );
}

export default function StockPage() {
  return (
    <Suspense fallback={<StockSkeleton />}>
      <StockContent />
    </Suspense>
  );
}
