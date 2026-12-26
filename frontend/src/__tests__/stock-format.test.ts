import { describe, expect, it } from "vitest";
import {
  computeRestockPreview,
  formatBaht,
  formatQuantity,
} from "@/lib/stock-format";

describe("stock-format helpers", () => {
  it("formats quantities cleanly without trailing .00", () => {
    expect(formatQuantity(5)).toBe("5");
    expect(formatQuantity(5.0)).toBe("5");
    expect(formatQuantity(1.5)).toBe("1.5");
    expect(formatQuantity(2.25)).toBe("2.25");
  });

  it("formats Thai Baht prices and N/A", () => {
    expect(formatBaht(null)).toBe("N/A");
    expect(formatBaht(0)).toBe("฿0");
    expect(formatBaht(180)).toBe("฿180");
    expect(formatBaht(15.5)).toBe("฿15.50");
  });

  it("computes pack conversion and unit price previews accurately", () => {
    expect(computeRestockPreview(2, 6, "known", "180")).toEqual({
      baseQty: 12,
      unitPrice: 15,
    });
    expect(computeRestockPreview(2, 6, "unknown", "180")).toEqual({
      baseQty: 12,
      unitPrice: null,
    });
    expect(computeRestockPreview(1, 6, "free", "99")).toEqual({
      baseQty: 6,
      unitPrice: 0,
    });
    expect(computeRestockPreview(2, 1, "known", "")).toEqual({
      baseQty: 2,
      unitPrice: null,
    });
  });
});
