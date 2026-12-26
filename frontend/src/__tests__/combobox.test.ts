import { describe, expect, it } from "vitest";
import {
  buildSelectionFromInput,
  findExactOptionMatch,
  type ComboboxOption,
} from "@/lib/combobox";

const SAMPLE_OPTIONS: ComboboxOption[] = [
  { id: 1, label: "Fineline" },
  { id: 2, label: "น้ำยาซักผ้า" },
];

describe("combobox helpers", () => {
  it("finds exact match case-insensitively with trimmed spaces", () => {
    expect(findExactOptionMatch(SAMPLE_OPTIONS, "  fineline ")?.id).toBe(1);
    expect(findExactOptionMatch(SAMPLE_OPTIONS, "น้ำยาซักผ้า")?.id).toBe(2);
    expect(findExactOptionMatch(SAMPLE_OPTIONS, "fine")).toBeNull();
    expect(findExactOptionMatch(SAMPLE_OPTIONS, "")).toBeNull();
  });

  it("binds existing id on exact match and sets id null for new values", () => {
    expect(buildSelectionFromInput(SAMPLE_OPTIONS, "FINELINE")).toEqual({
      id: 1,
      label: "Fineline",
      data: undefined,
    });
    expect(buildSelectionFromInput(SAMPLE_OPTIONS, "  Attack 3D ")).toEqual({
      id: null,
      label: "Attack 3D",
    });
    expect(buildSelectionFromInput(SAMPLE_OPTIONS, "   ")).toEqual({
      id: null,
      label: "",
    });
  });
});
