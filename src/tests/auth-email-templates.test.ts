import { describe, expect, it } from "vitest";
import { renderAuthEmails } from "../../supabase/functions/send-email/email-templates";

const user = { email: "current@example.com", new_email: "new@example.com" };
const payload = {
  email_action_type: "signup",
  token: "012345",
  token_new: "",
  token_hash_new: "",
};

describe("authentication email codes", () => {
  it.each(["signup", "recovery", "magiclink", "invite", "reauthentication"])(
    "sends the %s code in HTML and plain text without a verification link",
    (email_action_type) => {
      const [message] = renderAuthEmails(user, { ...payload, email_action_type });
      expect(message.to).toBe(user.email);
      expect(message.html).toContain(payload.token);
      expect(message.text).toContain(payload.token);
      expect(message.html).not.toContain("href=");
      expect(message.text).not.toContain("/auth/v1/verify");
    }
  );

  it("sends each secure email change code to its corresponding inbox", () => {
    const messages = renderAuthEmails(user, {
      ...payload,
      email_action_type: "email_change",
      token_new: "987654",
      token_hash_new: "example-hash",
    });
    expect(messages.map(({ to }) => to)).toEqual([user.email, user.new_email]);
    expect(messages[0].text).toContain(payload.token);
    expect(messages[0].text).not.toContain("987654");
    expect(messages[1].text).toContain("987654");
    expect(messages[1].text).not.toContain(payload.token);
  });

  it("sends a single confirmation code only to the new inbox", () => {
    const messages = renderAuthEmails(user, { ...payload, email_action_type: "email_change" });
    expect(messages).toHaveLength(1);
    expect(messages[0].to).toBe(user.new_email);
    expect(messages[0].text).toContain(payload.token);
  });
});
