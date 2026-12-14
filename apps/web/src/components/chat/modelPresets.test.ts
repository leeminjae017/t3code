import { ProviderInstanceId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  MODEL_PRESETS,
  applyModelPreset,
  findActiveModelPreset,
  modelPresetGroupIndex,
} from "./modelPresets";

const claude = ProviderInstanceId.make("claudeAgent");

describe("applyModelPreset", () => {
  it("sets the preset option and keeps the others", () => {
    const selection = applyModelPreset(
      claude,
      "claude-opus-5-5",
      [
        { id: "effort", value: "medium" },
        { id: "other", value: "keep" },
      ],
      { id: "effort", value: "high" },
    );
    expect(selection.options).toEqual([
      { id: "other", value: "keep" },
      { id: "effort", value: "high" },
    ]);
  });

  it("works without prior options", () => {
    expect(
      applyModelPreset(claude, "m", undefined, { id: "effort", value: "low" }).options,
    ).toEqual([{ id: "effort", value: "low" }]);
  });
});

describe("findActiveModelPreset", () => {
  it("matches model and option value exactly", () => {
    const index = findActiveModelPreset({
      instanceId: claude,
      model: "claude-opus-5-5",
      options: [{ id: "effort", value: "high" }],
    });
    expect(MODEL_PRESETS[index]?.option.value).toBe("high");
    expect(
      findActiveModelPreset({
        instanceId: claude,
        model: "claude-opus-5-5",
        options: [{ id: "effort", value: "max" }],
      }),
    ).toBe(-1);
  });
});

describe("modelPresetGroupIndex", () => {
  it("maps presets to their rail group", () => {
    expect(MODEL_PRESETS.map((_, index) => modelPresetGroupIndex(index))).toEqual([
      0, 1, 1, 2, 2, 3, 3,
    ]);
  });
});
