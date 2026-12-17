import "server-only";
import nodemailer from "nodemailer";

/** Envia per correu si hi ha un servidor SMTP configurat. Els avisos sempre surten també al tauler. */
export async function sendMail(to: string[], subject: string, text: string): Promise<"enviat" | "no_configurat" | "error"> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, PUBLIC_URL } = process.env;
  if (!SMTP_HOST || !to.length) return "no_configurat";
  try {
    const port = Number(SMTP_PORT || 587);
    const t = nodemailer.createTransport({
      host: SMTP_HOST, port, secure: port === 465,
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined, connectionTimeout: 8000,
    });
    await t.sendMail({ from: SMTP_FROM || SMTP_USER, bcc: to, subject, text: `${text}\n\n${PUBLIC_URL ?? ""}`.trim() });
    return "enviat";
  } catch (e) {
    console.error("[correu]", e instanceof Error ? e.message : e);
    return "error";
  }
}