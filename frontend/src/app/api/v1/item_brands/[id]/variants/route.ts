import { NextRequest } from "next/server";
import { jsonOk, parsePositiveIntId, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { listItemVariants } from "@/server/services/items";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const brandId = parsePositiveIntId(id);
    const q = request.nextUrl.searchParams.get("q");
    const variants = await listItemVariants(user.id, brandId, q);
    return jsonOk({ variants }, 200);
  });
}
