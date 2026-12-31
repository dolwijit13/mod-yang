import { NextRequest } from "next/server";
import { getDb } from "@/server/db/client";
import {
  jsonOk,
  parseJsonBody,
  parsePositiveIntId,
  withAuthenticatedRequest,
} from "@/server/http";
import { getPendingChecklistCount } from "@/server/services/alerts-sync";
import { authenticateSession } from "@/server/services/auth";
import { recordStockIn } from "@/server/services/stock";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const itemId = parsePositiveIntId(id);
    const body = await parseJsonBody(request);
    const result = await recordStockIn(user.id, itemId, body);
    const pendingChecklistCount = await getPendingChecklistCount(getDb(), user);
    return jsonOk(
      {
        item: result.item,
        transaction: result.transaction,
        pending_checklist_count: pendingChecklistCount,
      },
      201
    );
  });
}
