import { NextRequest } from "next/server";
import { jsonOk, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { sendTestPush } from "@/server/services/notifications";

export async function POST(request: NextRequest) {
  return withAuthenticatedRequest(
    request,
    authenticateSession,
    async ({ user }) => {
      const result = await sendTestPush(user);
      return jsonOk(result, 200);
    },
    { rateLimitBucket: "push_test", rateLimitMax: 5 }
  );
}
