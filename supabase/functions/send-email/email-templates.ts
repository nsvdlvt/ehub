export interface HookUser {
  id?: string;
  email: string;
  new_email?: string;
  user_metadata?: {
    full_name?: string;
    intended_role?: string;
  };
}

export interface HookEmailData {
  token: string;
  token_hash: string;
  redirect_to: string;
  email_action_type: string;
  site_url: string;
  token_new: string;
  token_hash_new: string;
  old_email?: string;
}

export interface RenderedAuthEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildEmailLayout({
  preheader,
  badge,
  heading,
  greeting,
  intro,
  otpCode,
  codeLabel,
  expiresNote,
  actionUrl,
  actionLabel,
  securityNote,
}: {
  preheader: string;
  badge: string;
  heading: string;
  greeting: string;
  intro: string;
  otpCode?: string;
  codeLabel?: string;
  expiresNote?: string;
  actionUrl?: string;
  actionLabel?: string;
  securityNote: string;
}): string {
  const safePreheader = escapeHtml(preheader);
  const safeBadge = escapeHtml(badge);
  const safeHeading = escapeHtml(heading);
  const safeGreeting = escapeHtml(greeting);
  const safeIntro = escapeHtml(intro);
  const safeCode = otpCode ? escapeHtml(otpCode) : "";
  const safeCodeLabel = codeLabel ? escapeHtml(codeLabel) : "Mã xác nhận";
  const safeExpiresNote = expiresNote ? escapeHtml(expiresNote) : "";
  const safeActionUrl = actionUrl ? escapeHtml(actionUrl) : "";
  const safeActionLabel = actionLabel ? escapeHtml(actionLabel) : "";
  const safeSecurityNote = escapeHtml(securityNote);

  const otpSection = safeCode
    ? `
      <tr>
        <td style="padding: 8px 0 20px 0;">
          <div style="background-color: #EFF6FF; border: 1px solid #BFDBFE; border-radius: 14px; padding: 20px 16px; text-align: center;">
            <div style="font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #1D4ED8; margin-bottom: 10px;">
              ${safeCodeLabel}
            </div>
            <div style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; font-size: 34px; font-weight: 800; letter-spacing: 10px; color: #0F172A; line-height: 1.2; padding-left: 10px;">
              ${safeCode}
            </div>
            ${
              safeExpiresNote
                ? `<div style="font-size: 12px; color: #475569; margin-top: 10px;">${safeExpiresNote}</div>`
                : ""
            }
          </div>
        </td>
      </tr>`
    : "";

  const buttonSection =
    safeActionUrl && safeActionLabel
      ? `
      <tr>
        <td style="padding: 4px 0 20px 0; text-align: center;">
          <a href="${safeActionUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #2563EB; color: #FFFFFF; font-size: 14px; font-weight: 600; text-decoration: none; padding: 12px 24px; border-radius: 10px;">
            ${safeActionLabel}
          </a>
        </td>
      </tr>`
      : "";

  return `<!DOCTYPE html>
<html lang="vi">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeHeading}</title>
  </head>
  <body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0F172A;">
    <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; mso-hide: all;">
      ${safePreheader}
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #F8FAFC; padding: 32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 520px; background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);">
            <tr>
              <td style="padding: 24px 32px; border-bottom: 1px solid #F1F5F9; background-color: #FFFFFF;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td>
                      <span style="display: inline-block; background-color: #2563EB; color: #FFFFFF; font-weight: 800; font-size: 14px; padding: 6px 10px; border-radius: 8px; letter-spacing: 0.02em;">EHub</span>
                      <span style="font-size: 13px; color: #64748B; margin-left: 8px; font-weight: 500;">Nền tảng Học tập &amp; Thi trực tuyến</span>
                    </td>
                    <td align="right">
                      <span style="display: inline-block; background-color: #F1F5F9; color: #334155; font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 999px;">
                        ${safeBadge}
                      </span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding: 28px 32px 12px 32px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="font-size: 22px; font-weight: 700; color: #0F172A; line-height: 1.3; padding-bottom: 12px;">
                      ${safeHeading}
                    </td>
                  </tr>
                  <tr>
                    <td style="font-size: 15px; line-height: 1.6; color: #334155; padding-bottom: 10px;">
                      ${safeGreeting}
                    </td>
                  </tr>
                  <tr>
                    <td style="font-size: 15px; line-height: 1.6; color: #475569; padding-bottom: 18px;">
                      ${safeIntro}
                    </td>
                  </tr>
                  ${otpSection}
                  ${buttonSection}
                  <tr>
                    <td style="font-size: 13px; line-height: 1.6; color: #64748B; border-top: 1px solid #F1F5F9; padding-top: 18px;">
                      ${safeSecurityNote}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding: 16px 32px 24px 32px; font-size: 12px; color: #94A3B8; text-align: center;">
                Email được gửi tự động từ hệ thống xác thực EHub. Vui lòng không chia sẻ mã xác nhận cho bất kỳ ai.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function getDisplayName(user: HookUser): string {
  const name = user.user_metadata?.full_name?.trim();
  return name ? `Xin chào ${name},` : "Xin chào,";
}

function buildConfirmLink(
  supabaseUrl: string,
  tokenHash: string,
  actionType: string,
  redirectTo: string
): string | undefined {
  if (!supabaseUrl || !tokenHash) return undefined;
  const base = supabaseUrl.replace(/\/+$/, "");
  const params = new URLSearchParams({
    token: tokenHash,
    type: actionType,
  });
  if (redirectTo) {
    params.set("redirect_to", redirectTo);
  }
  return `${base}/auth/v1/verify?${params.toString()}`;
}

export function renderAuthEmails(
  user: HookUser,
  emailData: HookEmailData,
  supabaseUrl: string
): RenderedAuthEmail[] {
  const greeting = getDisplayName(user);
  const actionType = emailData.email_action_type;

  if (actionType === "email_change") {
    const messages: RenderedAuthEmail[] = [];
    const hasCurrentEmailToken = Boolean(user.email && emailData.token && emailData.token_hash_new);
    const hasNewEmailToken = Boolean(user.new_email && (emailData.token_new || emailData.token));

    if (hasCurrentEmailToken && user.new_email && emailData.token_new) {
      messages.push({
        to: user.email,
        subject: `${emailData.token} là mã xác nhận đổi email EHub của bạn`,
        html: buildEmailLayout({
          preheader: `Mã xác nhận EHub của bạn là ${emailData.token}`,
          badge: "Đổi email",
          heading: "Xác nhận từ email hiện tại",
          greeting,
          intro: `Chúng tôi nhận được yêu cầu đổi email EHub sang ${user.new_email}. Nhập mã xác nhận bên dưới để phê duyệt thay đổi từ địa chỉ email hiện tại.`,
          otpCode: emailData.token,
          codeLabel: "Mã xác nhận email hiện tại",
          expiresNote: "Mã có hiệu lực trong 1 giờ và chỉ sử dụng được một lần.",
          securityNote:
            "Nếu bạn không yêu cầu đổi địa chỉ email, vui lòng bỏ qua email này và đổi mật khẩu ngay lập tức.",
        }),
        text: `${greeting}\n\nMã xác nhận EHub để đồng ý đổi sang ${user.new_email} là: ${emailData.token}`,
      });

      messages.push({
        to: user.new_email,
        subject: `${emailData.token_new} là mã xác nhận email mới trên EHub`,
        html: buildEmailLayout({
          preheader: `Mã xác nhận EHub của bạn là ${emailData.token_new}`,
          badge: "Đổi email",
          heading: "Xác minh địa chỉ email mới",
          greeting,
          intro: `Nhập mã xác nhận bên dưới để hoàn tất liên kết địa chỉ ${user.new_email} với tài khoản EHub của bạn.`,
          otpCode: emailData.token_new,
          codeLabel: "Mã xác nhận email mới",
          expiresNote: "Mã có hiệu lực trong 1 giờ và chỉ sử dụng được một lần.",
          securityNote:
            "Nếu bạn không yêu cầu liên kết email này với tài khoản EHub, bạn có thể bỏ qua thư này.",
        }),
        text: `${greeting}\n\nMã xác nhận EHub cho địa chỉ ${user.new_email} là: ${emailData.token_new}`,
      });
      return messages;
    }

    if (hasNewEmailToken || user.email) {
      const targetEmail = user.new_email || user.email;
      const code = emailData.token_new || emailData.token;
      messages.push({
        to: targetEmail,
        subject: `${code} là mã xác nhận đổi email EHub`,
        html: buildEmailLayout({
          preheader: `Mã xác nhận EHub của bạn là ${code}`,
          badge: "Đổi email",
          heading: "Xác minh địa chỉ email mới",
          greeting,
          intro: `Nhập mã xác nhận bên dưới để xác nhận ${targetEmail} cho tài khoản EHub của bạn.`,
          otpCode: code,
          codeLabel: "Mã xác nhận",
          expiresNote: "Mã có hiệu lực trong 1 giờ và chỉ sử dụng được một lần.",
          securityNote:
            "Nếu bạn không yêu cầu thay đổi này, bạn có thể bỏ qua email.",
        }),
        text: `${greeting}\n\nMã xác nhận EHub của bạn là: ${code}`,
      });
      return messages;
    }
  }

  switch (actionType) {
    case "signup":
      return [
        {
          to: user.email,
          subject: `${emailData.token} là mã xác nhận tài khoản EHub của bạn`,
          html: buildEmailLayout({
            preheader: `Nhập mã ${emailData.token} để xác minh tài khoản EHub`,
            badge: "Xác minh tài khoản",
            heading: "Xác minh tài khoản EHub",
            greeting,
            intro:
              "Chào mừng bạn đến với EHub! Hãy nhập mã xác nhận bên dưới trên màn hình đăng ký để xác thực địa chỉ email và kích hoạt không gian làm việc.",
            otpCode: emailData.token,
            codeLabel: "Mã xác nhận",
            expiresNote: "Mã có hiệu lực trong 1 giờ và chỉ sử dụng được một lần.",
            securityNote:
              "Nếu bạn không đăng ký tài khoản EHub, bạn có thể bỏ qua email này.",
          }),
          text: `${greeting}\n\nChào mừng bạn đến với EHub!\nMã xác nhận của bạn là: ${emailData.token}`,
        },
      ];

    case "recovery":
      return [
        {
          to: user.email,
          subject: `${emailData.token} là mã đặt lại mật khẩu EHub của bạn`,
          html: buildEmailLayout({
            preheader: `Dùng mã ${emailData.token} để đặt lại mật khẩu EHub`,
            badge: "Khôi phục mật khẩu",
            heading: "Đặt lại mật khẩu EHub",
            greeting,
            intro:
              "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản EHub của bạn. Nhập mã khôi phục bên dưới để xác minh và chọn mật khẩu mới.",
            otpCode: emailData.token,
            codeLabel: "Mã khôi phục",
            expiresNote: "Mã có hiệu lực trong 1 giờ và chỉ sử dụng được một lần.",
            securityNote:
              "Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này. Mật khẩu hiện tại vẫn giữ nguyên.",
          }),
          text: `${greeting}\n\nMã khôi phục mật khẩu EHub của bạn là: ${emailData.token}`,
        },
      ];

    case "magiclink":
      return [
        {
          to: user.email,
          subject: `${emailData.token} là mã đăng nhập EHub của bạn`,
          html: buildEmailLayout({
            preheader: `Mã đăng nhập EHub của bạn là ${emailData.token}`,
            badge: "Đăng nhập",
            heading: "Mã đăng nhập EHub",
            greeting,
            intro:
              "Sử dụng mã xác nhận bên dưới để đăng nhập vào không gian làm việc EHub của bạn.",
            otpCode: emailData.token,
            codeLabel: "Mã đăng nhập",
            expiresNote: "Mã chỉ có hiệu lực trong thời gian ngắn và dùng một lần.",
            securityNote:
              "Nếu bạn không yêu cầu mã đăng nhập này, bạn có thể bỏ qua email.",
          }),
          text: `${greeting}\n\nMã đăng nhập EHub của bạn là: ${emailData.token}`,
        },
      ];

    case "invite": {
      const inviteUrl = buildConfirmLink(
        supabaseUrl,
        emailData.token_hash,
        actionType,
        emailData.redirect_to
      );
      return [
        {
          to: user.email,
          subject: "Lời mời tham gia nền tảng EHub",
          html: buildEmailLayout({
            preheader: "Chấp nhận lời mời tham gia EHub",
            badge: "Lời mời",
            heading: "Bạn được mời tham gia EHub",
            greeting,
            intro:
              "Nhà trường hoặc giáo viên đã mời bạn tham gia EHub. Sử dụng nút hoặc mã bên dưới để hoàn tất thiết lập tài khoản.",
            otpCode: emailData.token || undefined,
            codeLabel: "Mã lời mời",
            actionUrl: inviteUrl,
            actionLabel: "Chấp nhận lời mời",
            securityNote:
              "Nếu bạn không mong đợi lời mời này, bạn có thể bỏ qua email.",
          }),
          text: `${greeting}\n\nBạn được mời tham gia EHub.${
            emailData.token ? `\nMã xác nhận: ${emailData.token}` : ""
          }${inviteUrl ? `\nLiên kết: ${inviteUrl}` : ""}`,
        },
      ];
    }

    case "reauthentication":
      return [
        {
          to: user.email,
          subject: `${emailData.token} là mã xác thực bảo mật EHub`,
          html: buildEmailLayout({
            preheader: `Mã bảo mật EHub của bạn là ${emailData.token}`,
            badge: "Kiểm tra bảo mật",
            heading: "Xác nhận thao tác bảo mật",
            greeting,
            intro:
              "Nhập mã xác thực bảo mật bên dưới để xác nhận thao tác quan trọng trên tài khoản EHub của bạn.",
            otpCode: emailData.token,
            codeLabel: "Mã xác thực bảo mật",
            expiresNote: "Mã có hiệu lực trong thời gian ngắn và chỉ dùng một lần.",
            securityNote:
              "Nếu bạn không thực hiện yêu cầu này, hãy kiểm tra tài khoản và đổi mật khẩu ngay.",
          }),
          text: `${greeting}\n\nMã xác thực bảo mật EHub của bạn là: ${emailData.token}`,
        },
      ];

    default: {
      const readableEvent = actionType.replace(/_/g, " ");
      return [
        {
          to: user.email,
          subject: emailData.token
            ? `${emailData.token} là mã xác nhận EHub của bạn`
            : "Thông báo bảo mật tài khoản EHub",
          html: buildEmailLayout({
            preheader: emailData.token
              ? `Mã EHub của bạn là ${emailData.token}`
              : "Cập nhật quan trọng về tài khoản EHub của bạn",
            badge: "Thông báo bảo mật",
            heading: "Thông báo hoạt động tài khoản",
            greeting,
            intro: `Email này thông báo về một sự kiện xác thực gần đây (${readableEvent}) trên tài khoản EHub của bạn.`,
            otpCode: emailData.token || undefined,
            securityNote:
              "Nếu bạn không nhận ra hoạt động này, vui lòng đặt lại mật khẩu ngay lập tức hoặc liên hệ quản trị viên nhà trường.",
          }),
          text: `${greeting}\n\nThông báo hoạt động tài khoản (${readableEvent}).${
            emailData.token ? ` Mã xác nhận: ${emailData.token}` : ""
          }`,
        },
      ];
    }
  }
}
