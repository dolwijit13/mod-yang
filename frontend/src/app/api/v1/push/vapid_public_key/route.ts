import { NextRequest } from "next/server";
import { jsonOk, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { getVapidPublicKey, isVapidConfigured } from "@/server/services/web-push";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async () => {
    return jsonOk(
      {
        configured: isVapidConfigured(),
        public_key: getVapidPublicKey(),
      },
      200
    );
  });
}
