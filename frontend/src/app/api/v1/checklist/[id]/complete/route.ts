import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  parsePositiveIntId,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { completeAlertTask } from "@/server/services/checklist";
import type { StockInInput } from "@/server/services/stock";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const taskId = parsePositiveIntId(id);
    const body = await parseJsonBody(request);
    const rawStockIn =
      body.stock_in && typeof body.stock_in === "object" && !Array.isArray(body.stock_in)
        ? (body.stock_in as StockInInput)
        : null;

    const result = await completeAlertTask(user, taskId, rawStockIn);
    return jsonOk(result, 200);
  });
}
