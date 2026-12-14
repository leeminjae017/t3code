import { describe, expect, it } from "vite-plus/test";

import { planTier } from "./ComposerUsageRings";

describe("planTier", () => {
  it("keeps the tier and drops provider and sign-in words", () => {
    expect(planTier("Claude Pro Subscription")).toBe("Pro");
    expect(planTier("ChatGPT Plus Subscription")).toBe("Plus");
    expect(planTier("Max 20x")).toBe("Max 20x");
  });

  it("returns null when only provider or sign-in words remain", () => {
    expect(planTier("Google account")).toBeNull();
    expect(planTier(undefined)).toBeNull();
  });
});
