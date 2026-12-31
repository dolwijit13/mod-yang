import { NextRequest } from "next/server";
import { jsonOk, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { getSpendingTrends } from "@/server/services/stats";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const months = request.nextUrl.searchParams.get("months") ?? "6";
    const series = await getSpendingTrends(user, { months });
    return jsonOk(series, 200);
  });
}
