import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";
import nodemailer from "npm:nodemailer@6.9.16";
import {
  renderAuthEmails,
  type HookEmailData,
  type HookUser,
  type RenderedAuthEmail,
} from "./email-templates.ts";

interface SendEmailHookPayload {
  user: HookUser;
  email_data: HookEmailData;
}

function verifyHookPayload(
  rawBody: string,
  headers: Record<string, string>,
  rawSecret: string
): SendEmailHookPayload {
  const candidates = rawSecret
    .split("|")
    .map((part) => part.trim().replace(/^v1,whsec_/, ""))
    .filter(Boolean);

  if (candidates.length === 0) {
    throw new Error("SEND_EMAIL_HOOK_SECRET is empty or malformed.");
  }

  let lastError: unknown = null;
  for (const secret of candidates) {
    try {
      const wh = new Webhook(secret);
      return wh.verify(rawBody, headers) as SendEmailHookPayload;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Invalid webhook signature.");
}

async function sendViaSmtp(emails: RenderedAuthEmail[]) {
  const host = Deno.env.get("SMTP_HOST")?.trim();
  const user = Deno.env.get("SMTP_USER")?.trim();
  const pass = Deno.env.get("SMTP_PASS");
  const portRaw = Deno.env.get("SMTP_PORT")?.trim();
  const secureEnv = Deno.env.get("SMTP_SECURE")?.trim().toLowerCase();
  const from = Deno.env.get("SMTP_FROM")?.trim() || (user ? `EHub <${user}>` : "");

  if (!host || !user || !pass || !from) {
    throw new Error("Missing SMTP configuration (SMTP_HOST, SMTP_USER, SMTP_PASS).");
  }

  const port = portRaw ? Number(portRaw) : 587;
  const secure = secureEnv ? secureEnv === "true" : port === 465;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });

  for (const email of emails) {
    await transporter.sendMail({
      from,
      to: email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
  }
}

async function sendViaResend(emails: RenderedAuthEmail[]) {
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  const from =
    Deno.env.get("RESEND_FROM")?.trim() ||
    Deno.env.get("SMTP_FROM")?.trim() ||
    "EHub <onboarding@resend.dev>";

  if (!apiKey) {
    throw new Error("Missing RESEND_API_KEY.");
  }

  for (const email of emails) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Resend API error (${res.status}): ${body}`);
    }
  }
}

async function dispatchEmails(emails: RenderedAuthEmail[]) {
  if (Deno.env.get("SMTP_HOST")?.trim()) {
    await sendViaSmtp(emails);
    return;
  }

  if (Deno.env.get("RESEND_API_KEY")?.trim()) {
    await sendViaResend(emails);
    return;
  }

  throw new Error(
    "No email transport configured. Set SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY in Edge Function secrets."
  );
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const hookSecret = Deno.env.get("SEND_EMAIL_HOOK_SECRET")?.trim();
  if (!hookSecret) {
    console.error("[send-email] SEND_EMAIL_HOOK_SECRET is not configured.");
    return new Response(
      JSON.stringify({
        error: {
          http_code: 500,
          message: "SEND_EMAIL_HOOK_SECRET is not configured.",
        },
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  let parsed: SendEmailHookPayload;
  try {
    const rawBody = await req.text();
    const headers = Object.fromEntries(req.headers.entries());
    parsed = verifyHookPayload(rawBody, headers, hookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid webhook signature.";
    console.error("[send-email] Signature verification failed:", message);
    return new Response(
      JSON.stringify({
        error: {
          http_code: 401,
          message,
        },
      }),
      { status: 401, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const emails = renderAuthEmails(parsed.user, parsed.email_data, supabaseUrl);
    if (emails.length > 0) {
      await dispatchEmails(emails);
    }

    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to send auth email.";
    console.error("[send-email] Delivery failed:", message);
    return new Response(
      JSON.stringify({
        error: {
          http_code: 500,
          message,
        },
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
