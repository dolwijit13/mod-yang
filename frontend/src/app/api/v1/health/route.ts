import { jsonOk } from "@/server/http";

export async function GET() {
  return jsonOk({ status: "ok" }, 200);
}
