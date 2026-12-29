import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

let resendClient = null;
let smtpTransport = null;

function getResend() {
  if (!resendClient) {
    if (!env.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY is missing in .env');
    }
    resendClient = new Resend(env.RESEND_API_KEY);
  }
  return resendClient;
}

function getSmtp() {
  if (!smtpTransport) {
    if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
      throw new Error('SMTP credentials are missing in .env');
    }
    smtpTransport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return smtpTransport;
}

function getSenderAddress() {
  const raw = (env.MAIL_FROM || env.EMAIL_FROM || '').trim();
  const match = raw.match(/^([^<]+)<([^>]+)>$/);
  if (match) {
    return { name: match[1].trim(), address: match[2].trim() };
  }
  return raw;
}

function buildOtpHtml(otp, minutes) {
  return `
    <div style="font-family:Inter,Arial,sans-serif;background:#0a0b0f;color:#f4f4f5;padding:32px;border-radius:16px;max-width:480px;margin:auto;">
      <h2 style="margin:0 0 8px;color:#8b5cf6;">🔒 DRC Secure Chat</h2>
      <p style="margin:0 0 24px;color:#a1a1aa;font-size:14px;">Your one-time verification code:</p>
      <div style="background:#18181b;border:1px solid #27272a;border-radius:12px;padding:18px;text-align:center;letter-spacing:8px;font-size:32px;font-weight:700;color:#10b981;">
        ${otp}
      </div>
      <p style="margin:24px 0 0;color:#a1a1aa;font-size:13px;">
        This code expires in <strong>${minutes} minutes</strong>. Never share it with anyone.
      </p>
    </div>
  `;
}

export async function sendOtpEmail(email, otp) {
  const subject = `Your DRC Login Code: ${otp}`;
  const html = buildOtpHtml(otp, env.OTP_EXPIRES_MINUTES);
  const text = `Your DRC Secure Chat login OTP is ${otp}. It expires in ${env.OTP_EXPIRES_MINUTES} minutes.`;

  if (env.EMAIL_PROVIDER === 'console') {
    console.log(
      `\n========================================\n🔑 DEV OTP for ${email}: ${otp} (expires in ${env.OTP_EXPIRES_MINUTES}m)\n========================================\n`
    );
    return;
  }

  if (env.EMAIL_PROVIDER === 'brevo') {
    if (!env.BREVO_API_KEY) {
      throw new Error('BREVO_API_KEY is missing in environment variables');
    }
    const sender = getSenderAddress();
    const senderObj = typeof sender === 'string' ? { email: sender } : { name: sender.name, email: sender.address };
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'content-type': 'application/json',
        'api-key': env.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: senderObj,
        to: [{ email }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Brevo API failed (${res.status}): ${errText}`);
    }

    const data = await res.json().catch(() => ({}));
    logger.info({ provider: 'brevo-api', messageId: data.messageId }, 'Brevo API OTP email sent');
    return;
  }

  if (env.EMAIL_PROVIDER === 'resend') {
    const { error } = await getResend().emails.send({
      from: getSenderAddress(),
      to: [email],
      subject,
      html,
      text,
    });
    if (error) {
      throw new Error(`Resend failed: ${error.message}`);
    }
    return;
  }

  const info = await getSmtp().sendMail({
    from: getSenderAddress(),
    to: email,
    subject,
    html,
    text,
  });

  logger.info(
    {
      provider: 'smtp',
      messageId: info.messageId,
      accepted: info.accepted,
      rejected: info.rejected,
      response: info.response,
    },
    'SMTP OTP email submitted'
  );
}

export async function sendAdminNotification(subject, text) {
  if (!env.ADMIN_NOTIFY_EMAIL || env.EMAIL_PROVIDER === 'console') return;
  try {
    if (env.EMAIL_PROVIDER === 'smtp') {
      await getSmtp().sendMail({
        from: getSenderAddress(),
        to: env.ADMIN_NOTIFY_EMAIL,
        subject,
        text,
      });
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Admin notification email failed');
  }
}
