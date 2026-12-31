import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  requireNestedObject,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { createItem, listItems } from "@/server/services/items";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const sp = request.nextUrl.searchParams;
    const data = await listItems(user.id, {
      archived: sp.get("archived"),
      category_id: sp.get("category_id"),
      low_stock: sp.get("low_stock"),
      q: sp.get("q"),
    });
    return jsonOk(data, 200);
  });
}

export async function POST(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const body = await parseJsonBody(request);
    const rawItem = requireNestedObject(body, "item");
    const item = await createItem(user.id, rawItem);
    return jsonOk({ item }, 201);
  });
}
