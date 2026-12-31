import { NextRequest } from "next/server";
import { jsonOk, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { listStockTransactions } from "@/server/services/stock";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const sp = request.nextUrl.searchParams;
    const transactions = await listStockTransactions(user.id, {
      item_id: sp.get("item_id"),
      tx_type: sp.get("tx_type"),
      include_undone: sp.get("include_undone"),
      limit: sp.get("limit"),
    });
    return jsonOk({ transactions }, 200);
  });
}
