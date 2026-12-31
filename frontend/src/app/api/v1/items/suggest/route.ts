import { NextRequest } from "next/server";
import { jsonOk, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { suggestItems } from "@/server/services/items";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const q = request.nextUrl.searchParams.get("q");
    const items = await suggestItems(user.id, q);
    return jsonOk({ items }, 200);
  });
}
