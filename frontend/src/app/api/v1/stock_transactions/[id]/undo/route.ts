import { NextRequest } from "next/server";
import { getDb } from "@/server/db/client";
import { jsonOk, parsePositiveIntId, withAuthenticatedRequest } from "@/server/http";
import { getPendingChecklistCount } from "@/server/services/alerts-sync";
import { authenticateSession } from "@/server/services/auth";
import { undoTransaction } from "@/server/services/stock";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const txId = parsePositiveIntId(id);
    const result = await undoTransaction(user.id, txId);
    const pendingChecklistCount = await getPendingChecklistCount(getDb(), user);
    return jsonOk(
      {
        item: result.item,
        transaction: result.transaction,
        pending_checklist_count: pendingChecklistCount,
      },
      200
    );
  });
}
