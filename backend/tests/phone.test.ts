import { describe, expect, it } from "vitest";
import { phoneNumber } from "../src/modules/users/phone.validation.js";
import { registerSchema } from "../src/modules/auth/auth.validation.js";

describe("international phone validation", () => {
  it.each([
    [" +1 (512) 555-0123 ", "+15125550123"],
    ["+44 20 7946 0018", "+442079460018"],
    ["+977 984-1234567", "+9779841234567"],
    ["+1 416 555 0123", "+14165550123"],
  ])("normalizes %s to a single international value", (input, expected) => {
    expect(phoneNumber.parse(input)).toBe(expected);
  });
  it.each([
    "5125550123",
    "+1",
    "+1 111 111 1111",
    "+99912345678",
    "+15125550123456789",
    "Call +15125550123",
    "+15125550123 ext. 12",
    "+15125550123<script>",
    "",
    " ",
    "+1++5125550123",
  ])("rejects malformed, invalid, or unsupported input %j", (input) => {
    expect(phoneNumber.safeParse(input).success).toBe(false);
  });
  it("keeps omitted registration phones optional and does not accept objects", () => {
    const registration = {
      fullName: "Member",
      email: "member@example.test",
      password: "SafePassword123",
      role: "customer",
    };
    expect(registerSchema.parse(registration).phone).toBeUndefined();
    expect(
      registerSchema.safeParse({ ...registration, phone: { country: "US", number: "5125550123" } })
        .success,
    ).toBe(false);
  });
});
