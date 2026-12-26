import { describe, expect, it } from "vitest";
import { urlBase64ToUint8Array } from "@/lib/push-utils";

describe("push-utils", () => {
  it("converts base64url VAPID string to Uint8Array accurately", () => {
    const sample = "SGVsbG8td29ybGRfIQ"; // "Hello-world_!"
    const bytes = urlBase64ToUint8Array(sample);
    expect(new TextDecoder().decode(bytes)).toBe("Hello-world_!");
  });
});
