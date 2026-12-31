import { NextRequest } from "next/server";
import { jsonOk, parsePositiveIntId, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { listItemBrands } from "@/server/services/items";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const itemId = parsePositiveIntId(id);
    const q = request.nextUrl.searchParams.get("q");
    const brands = await listItemBrands(user.id, itemId, q);
    return jsonOk({ brands }, 200);
  });
}
