import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  parsePositiveIntId,
  requireNestedObject,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { deleteOrArchiveItem, getItemDetail, updateItem } from "@/server/services/items";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const itemId = parsePositiveIntId(id);
    const detail = await getItemDetail(user.id, itemId);
    return jsonOk(detail, 200);
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const itemId = parsePositiveIntId(id);
    const body = await parseJsonBody(request);
    const rawItem = requireNestedObject(body, "item");
    const item = await updateItem(user.id, itemId, rawItem);
    return jsonOk({ item }, 200);
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const itemId = parsePositiveIntId(id);
    const permanent = request.nextUrl.searchParams.get("permanent");
    const result = await deleteOrArchiveItem(user.id, itemId, permanent);
    return jsonOk(result, 200);
  });
}
