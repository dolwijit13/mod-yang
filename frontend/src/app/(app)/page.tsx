import { Suspense } from "react";
import { StockWorkspace } from "@/components/stock/StockWorkspace";
import { StockSkeleton } from "@/components/ui/PageSkeletons";
import { getServerAuth } from "@/lib/server-auth";
import type { Category, ItemsResponse } from "@/lib/types";
import { listCategories } from "@/server/services/categories";
import { listItems } from "@/server/services/items";

async function StockContent() {
  const { userRow } = await getServerAuth();

  let initialItems: ItemsResponse = {
    items: [],
    meta: { total_active: 0, low_stock_count: 0, out_of_stock_count: 0 },
  };
  let initialCategories: Category[] = [];

  try {
    const [itemsData, categoriesData] = await Promise.all([
      listItems(userRow.id),
      listCategories(userRow.id),
    ]);
    initialItems = itemsData;
    initialCategories = categoriesData;
  } catch (err) {
    console.error(
      "[stock/page] load_failed",
      err instanceof Error ? err.message : String(err)
    );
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
