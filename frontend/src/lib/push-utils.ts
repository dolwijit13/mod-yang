export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputBuffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(outputBuffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function detectDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Browser";
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "Android Chrome";
  if (/iPhone|iPad/i.test(ua)) return "iOS Safari";
  if (/Mac/i.test(ua)) return "macOS Browser";
  return "Web Browser";
}

export function notifyChecklistChanged(pendingCount?: number): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<{ pendingCount?: number }>("mod-yang:checklist-changed", {
        detail: { pendingCount },
      })
    );
  }
}
