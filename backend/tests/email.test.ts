import { describe, expect, it, vi } from "vitest";
import { testConfig } from "./helpers.js";

const mocks = vi.hoisted(() => ({ sendMail: vi.fn(), createTransport: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.createTransport } }));
import { createEmailService } from "../src/services/email/email.service.js";

describe("verification code email", () => {
  it("emails temporary staff credentials without a verification step and escapes HTML", async () => {
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
    mocks.sendMail.mockResolvedValue({ accepted: ["staff@av.test"] });
    await createEmailService(testConfig()).sendStaffCredentials(
      "staff@av.test",
      "<script>Staff</script>",
      "TempStaff1234",
    );
    const message = mocks.sendMail.mock.calls.at(-1)![0];
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("&lt;script&gt;");
    expect(message.text).toContain("TempStaff1234");
    expect(message.text).toContain("expires in 24 hours");
    expect(message.text).toContain("12 characters");
    expect(message.html).toContain('href="http://localhost:5173/login"');
    expect(message.html).not.toContain("?password=");
  });
  it("sends a password reset code without putting it in the URL", async () => {
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
    mocks.sendMail.mockResolvedValue({ accepted: ["user@av.test"] });
    await createEmailService(testConfig()).sendPasswordReset("user@av.test", "AB2CD3EF");
    const message = mocks.sendMail.mock.calls.at(-1)![0];
    expect(message.subject).toBe("Reset your AV Services password");
    expect(message.text).toContain("AB2CD3EF");
    expect(message.html).toContain('href="http://localhost:5173/reset-password"');
    expect(message.text).toContain("10 minutes");
  });
  it("sends a readable code and a generic verification-page URL without secrets in the URL", async () => {
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
    mocks.sendMail.mockResolvedValue({ accepted: ["user@av.test"] });
    await createEmailService(testConfig()).sendVerification("user@av.test", "AB2CD3EF");
    const message = mocks.sendMail.mock.calls.at(-1)![0];
    expect(message.to).toBe("user@av.test");
    expect(message.text).toContain("AB2CD3EF");
    expect(message.html).toContain("AB2CD3EF");
    expect(message.text).toContain("10 minutes");
    expect(message.html).toContain('href="http://localhost:5173/verify-email"');
    expect(message.html).not.toContain("#token=");
    expect(message.html).not.toContain("?code=");
    expect(mocks.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ requireTLS: true, secure: false }),
    );
  });
});
