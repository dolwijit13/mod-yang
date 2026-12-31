import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  parsePositiveIntId,
  requireNestedObject,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { deleteCategory, updateCategory } from "@/server/services/categories";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const categoryId = parsePositiveIntId(id);
    const body = await parseJsonBody(request);
    const input = requireNestedObject(body, "category");
    const category = await updateCategory(user.id, categoryId, input);
    return jsonOk({ category }, 200);
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const categoryId = parsePositiveIntId(id);
    await deleteCategory(user.id, categoryId);
    return jsonOk({ status: "deleted" }, 200);
  });
}
