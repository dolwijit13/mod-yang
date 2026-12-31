import { NextRequest } from "next/server";
import { jsonOk, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { getMonthlySummary } from "@/server/services/stats";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const month = request.nextUrl.searchParams.get("month");
    const summary = await getMonthlySummary(user, { month });
    return jsonOk(summary, 200);
  });
}
