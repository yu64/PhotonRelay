import { describe, it, expect } from "vitest";
import * as Base64 from "photon-core/util/Base64";
import * as TestUtil from "photon-core/tests/TestUtil";

describe("Base64", () => {
  it("往復する", () => {
    const data = TestUtil.fillBytes(300, 5);

    const encoded = Base64.encode(data);
    const decoded = Base64.decode(encoded);

    expect(decoded).toEqual(data);
  });

  it("base64url で往復し、URL に使えない文字を含まない", () => {
    const data = TestUtil.fillBytes(300, 8);

    const text = Base64.encodeUrl(data);
    const decoded = Base64.decodeUrl(text);

    expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
    expect(decoded).toEqual(data);
  });

  it("base64url で戻せないものは null", () => {
    expect(Base64.decodeUrl("ab+c")).toBeNull();
    expect(Base64.decodeUrl("a")).toBeNull();
  });

  it("空でも往復する", () => {
    expect(Base64.decode(Base64.encode(new Uint8Array(0))).length).toBe(0);
  });
});
