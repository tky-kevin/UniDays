import { describe, expect, it } from "vitest";
import { aisPublicErrorCode } from "../../application/public-error-code.js";
import {
  AisProtocolError,
  aisProtocolFailureCodes,
  aisProtocolFeatures,
  splitAisProtocolFailureCode,
} from "./protocol-error.js";

describe("AisProtocolError", () => {
  it("keeps the legacy compact code while exposing feature and reason", () => {
    const error = new AisProtocolError("grades_credits_header_changed");
    expect(error).toMatchObject({
      feature: "grades",
      reason: "credits_header_changed",
      code: "grades_credits_header_changed",
    });
    expect(error.message).toBe("grades_credits_header_changed");
  });

  it("builds the same code from a structured failure", () => {
    const error = new AisProtocolError({
      feature: "grades",
      reason: "credits_header_changed",
    });
    expect(error).toMatchObject({
      feature: "grades",
      reason: "credits_header_changed",
      code: "grades_credits_header_changed",
    });
  });

  it("does not duplicate a prefix that is also present in reason", () => {
    const error = new AisProtocolError({
      feature: "grades",
      reason: "grades_credits_header_changed",
    });
    expect(error.code).toBe("grades_credits_header_changed");
    expect(error.reason).toBe("credits_header_changed");
  });

  it("keeps shared envelope reasons feature-free", () => {
    const error = new AisProtocolError("callback_error");
    expect(error).toMatchObject({
      feature: null,
      reason: "callback_error",
      code: "callback_error",
    });
  });

  it("splits every known code into a feature and a non-empty reason", () => {
    for (const code of aisProtocolFailureCodes) {
      const failure = splitAisProtocolFailureCode(code);
      expect(failure.reason.length).toBeGreaterThan(0);
      if (failure.feature !== null) {
        expect(code.startsWith(`${failure.feature}_`)).toBe(true);
      }
    }
  });
});

describe("aisPublicErrorCode", () => {
  it("adds the feature namespace exactly once", () => {
    const error = new AisProtocolError("grades_credits_header_changed");
    expect(aisPublicErrorCode("grades", error)).toBe(
      "AIS_GRADES_CREDITS_HEADER_CHANGED",
    );
  });

  it("produces the same public code for structured and legacy failures", () => {
    const legacy = new AisProtocolError("grades_query_term_not_applied");
    const structured = new AisProtocolError({
      feature: "grades",
      reason: "query_term_not_applied",
    });
    expect(aisPublicErrorCode("grades", structured)).toBe(
      aisPublicErrorCode("grades", legacy),
    );
    expect(aisPublicErrorCode("grades", structured)).toBe(
      "AIS_GRADES_QUERY_TERM_NOT_APPLIED",
    );
  });

  it("keeps a foreign qualifier when a facade catches another feature's error", () => {
    expect(
      aisPublicErrorCode("grades", new AisProtocolError("menu_loader_mismatch")),
    ).toBe("AIS_GRADES_MENU_LOADER_MISMATCH");
  });

  it("uses the error's own namespace when no facade is supplied", () => {
    expect(
      aisPublicErrorCode(null, new AisProtocolError("menu_loader_mismatch")),
    ).toBe("AIS_MENU_LOADER_MISMATCH");
    expect(aisPublicErrorCode(null, new AisProtocolError("callback_error"))).toBe(
      "AIS_CALLBACK_ERROR",
    );
  });

  it("never repeats a feature namespace for any known code and facade", () => {
    for (const facade of aisProtocolFeatures) {
      for (const code of aisProtocolFailureCodes) {
        const publicCode = aisPublicErrorCode(
          facade,
          new AisProtocolError(code),
        );
        const namespace = facade.toUpperCase();
        expect(publicCode.startsWith("AIS_")).toBe(true);
        expect(publicCode).not.toContain(`${namespace}_${namespace}`);
      }
    }
  });
});
