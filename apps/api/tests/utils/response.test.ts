import { describe, expect, it } from "bun:test";
import { fail, ok } from "@/utils/response";

describe("response utils", () => {
  it("ok() wraps data in a success envelope", () => {
    expect(ok({ foo: "bar" })).toEqual({ success: true, data: { foo: "bar" } });
  });

  it("fail() wraps a message in an error envelope", () => {
    expect(fail("broken", "CODE")).toEqual({
      success: false,
      error: { message: "broken", code: "CODE" },
    });
  });
});
