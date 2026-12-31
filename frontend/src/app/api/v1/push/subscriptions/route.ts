import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  parsePositiveIntId,
  requireNestedObject,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import {
  deletePushSubscription,
  listPushSubscriptions,
  upsertPushSubscription,
} from "@/server/services/notifications";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const subscriptions = await listPushSubscriptions(user.id);
    return jsonOk({ subscriptions }, 200);
  });
}

export async function POST(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const body = await parseJsonBody(request);
    const subInput = requireNestedObject(body, "subscription");
    const keysObj =
      subInput.keys && typeof subInput.keys === "object" && !Array.isArray(subInput.keys)
        ? (subInput.keys as { p256dh?: unknown; auth?: unknown })
        : null;

    const result = await upsertPushSubscription(user.id, {
      endpoint: subInput.endpoint,
      device_label: subInput.device_label,
      keys: keysObj,
    });

    return jsonOk({ subscription: result.subscription }, result.created ? 201 : 200);
  });
}

export async function DELETE(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const body = await parseJsonBody(request);
    const sp = request.nextUrl.searchParams;
    const endpoint =
      (typeof body.endpoint === "string" ? body.endpoint : null) ?? sp.get("endpoint");
    const rawId =
      body.id !== undefined && body.id !== null ? String(body.id) : sp.get("id");
    const id = rawId && rawId.trim() ? parsePositiveIntId(rawId) : null;

    await deletePushSubscription(user.id, { endpoint, id });
    return jsonOk({ status: "deleted" }, 200);
  });
}
