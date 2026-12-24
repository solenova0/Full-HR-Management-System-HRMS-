import { afterEach, describe, expect, it } from "vitest";
import { ApiError, errorMessage, fieldErrors, getAccessToken, setAccessToken } from "./client";

describe("api client helpers", () => {
  afterEach(() => {
    setAccessToken(null);
  });

  it("stores and clears the in-memory access token", () => {
    expect(getAccessToken()).toBeNull();
    setAccessToken("token-123");
    expect(getAccessToken()).toBe("token-123");
    setAccessToken(null);
    expect(getAccessToken()).toBeNull();
  });

  it("exposes ApiError details and flattens field errors", () => {
    const error = new ApiError(
      400,
      {
        code: "VALIDATION_ERROR",
        detail: "Invalid input",
        requestId: "req-1",
        errors: { email: ["Email is required", "Email is invalid"], name: [] },
      },
      "Fallback",
    );
    expect(error.message).toBe("Invalid input");
    expect(error.status).toBe(400);
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.requestId).toBe("req-1");
    expect(errorMessage(error)).toBe("Invalid input");
    expect(fieldErrors(error)).toEqual({ email: "Email is required" });
  });

  it("handles generic errors and fallback messages", () => {
    expect(errorMessage(new Error("Network down"))).toBe("Network down");
    expect(errorMessage("nope")).toBe("Something went wrong. Please try again.");
    expect(fieldErrors(new Error("Network down"))).toEqual({});
    const fallback = new ApiError(500, null, "Server error");
    expect(errorMessage(fallback)).toBe("Server error");
    expect(fieldErrors(fallback)).toEqual({});
  });
});
