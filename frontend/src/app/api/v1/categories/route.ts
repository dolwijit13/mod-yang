import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  requireNestedObject,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { createCategory, listCategories } from "@/server/services/categories";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const categories = await listCategories(user.id);
    return jsonOk({ categories }, 200);
  });
}

export async function POST(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const body = await parseJsonBody(request);
    const input = requireNestedObject(body, "category");
    const category = await createCategory(user.id, input);
    return jsonOk({ category }, 201);
  });
}
