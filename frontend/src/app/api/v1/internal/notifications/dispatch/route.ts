import { NextRequest } from "next/server";
import {
  handleRouteError,
  jsonError,
  jsonOk,
  parseBooleanParam,
  parseJsonBody,
  verifyCronSecretHeader,
} from "@/server/http";
import { dispatchDailyNotifications } from "@/server/services/notifications";

export async function POST(request: NextRequest) {
  if (!verifyCronSecretHeader(request)) {
    return jsonError(401, "unauthorized", "Unauthorized");
  }

  try {
    const body = await parseJsonBody(request);
    const force =
      parseBooleanParam(request.nextUrl.searchParams.get("force")) ||
      parseBooleanParam(body.force);

    const summary = await dispatchDailyNotifications({ force });
    return jsonOk(summary, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}
