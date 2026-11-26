import { Resend } from "resend";
import type {
  IMailProvider,
  MailSendResult,
  QRReservationPayload,
  SystemEmailPayload,
} from "../interfaces/IMailProvider.js";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class ResendMailAdapter implements IMailProvider {
  private readonly resend: Resend | null;
  private readonly fromEmail: string;

  constructor(apiKey?: string, fromEmail?: string) {
    this.resend = apiKey && apiKey.trim().length > 0 ? new Resend(apiKey.trim()) : null;
    this.fromEmail = fromEmail?.trim() || "DondeE Entradas <onboarding@resend.dev>";
  }

  private async dispatchEmail(params: {
    toEmail: string;
    subject: string;
    html: string;
    attachments?: Array<{ filename: string; content: Buffer }>;
    simLog: string;
  }): Promise<MailSendResult> {
    if (!this.resend) {
      const simId = `sim-resend-${Date.now()}`;
      console.log(params.simLog);
      return { success: true, simulated: true, messageId: simId };
    }

    try {
      const response = await this.resend.emails.send({
        from: this.fromEmail,
        to: params.toEmail,
        subject: params.subject,
        html: params.html,
        ...(params.attachments ? { attachments: params.attachments } : {}),
      });

      if (response.error) {
        return { success: false, messageId: "", error: response.error.message };
      }

      return {
        success: true,
        simulated: false,
        messageId: response.data?.id || `resend-${Date.now()}`,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error enviando correo con Resend";
      return { success: false, messageId: "", error: message };
    }
  }

  async sendReservationConfirmation(data: QRReservationPayload): Promise<MailSendResult> {
    const safeUser = escapeHtml(data.userName);
    const safeVenue = escapeHtml(data.venueName);
    const safeEvent = escapeHtml(data.eventTitle);
    const safeDate = escapeHtml(data.date);
    const allCodes = (data.ticketCodes && data.ticketCodes.length > 0 ? data.ticketCodes : [data.ticketCode])
      .map((c) => escapeHtml(c))
      .join(", ");
    const formattedTotal = `$${Math.round(data.totalPaid).toLocaleString("es-CL")} CLP`;

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; background:#080614; color:#f0eeff; padding:28px; border-radius:16px; max-width:540px; margin:auto; border:1px solid #4c1d95;">
        <h2 style="color:#c084fc; margin-top:0;">¡Reserva Confirmada en DondeE!</h2>
        <p style="color:#d4d4d8;">Hola <strong>${safeUser}</strong>, tu acceso está listo.</p>
        <div style="background:#130c2e; padding:16px; border-radius:12px; border:1px solid #6d28d9; margin:16px 0;">
          <p style="margin:4px 0;"><strong>Recinto:</strong> ${safeVenue}</p>
          <p style="margin:4px 0;"><strong>Evento:</strong> ${safeEvent}</p>
          <p style="margin:4px 0;"><strong>Fecha:</strong> ${safeDate}</p>
          <p style="margin:4px 0;"><strong>Cupos:</strong> ${data.quantity}</p>
          <p style="margin:4px 0;"><strong>Total Pagado:</strong> ${formattedTotal}</p>
          <p style="margin:8px 0 0; font-family:monospace; color:#34d399;"><strong>Códigos QR:</strong> ${allCodes}</p>
        </div>
        <p style="color:#a1a1aa; font-size:13px;">Presenta tu código QR adjunto (<code>ticket-qr.png</code>) al Validador en la puerta del recinto.</p>
      </div>
    `;

    return this.dispatchEmail({
      toEmail: data.toEmail,
      subject: `Tu entrada para ${data.venueName} [${data.ticketCode}]`,
      html,
      attachments: [{ filename: "ticket-qr.png", content: data.qrCodeBuffer }],
      simLog: `[Mail:Simulated] Ticket QR ${data.ticketCode} despachado virtualmente para reserva #${data.reservationId}`,
    });
  }

  async sendNotificationEmail(data: SystemEmailPayload): Promise<MailSendResult> {
    const safeUser = escapeHtml(data.userName);
    const safeTitle = escapeHtml(data.title);
    const safeMsg = escapeHtml(data.message);
    const safeFoot = data.footerNote ? `<p style="color:#a1a1aa; font-size:12px; margin-top:16px;">${escapeHtml(data.footerNote)}</p>` : "";

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; background:#080614; color:#f0eeff; padding:28px; border-radius:16px; max-width:540px; margin:auto; border:1px solid #4c1d95;">
        <h2 style="color:#f472b6; margin-top:0;">${safeTitle}</h2>
        <p style="color:#d4d4d8;">Hola <strong>${safeUser}</strong>,</p>
        <div style="background:#130c2e; padding:16px; border-radius:12px; border:1px solid #6d28d9; margin:16px 0;">
          <p style="margin:0; color:#e2e8f0; line-height:1.5;">${safeMsg}</p>
        </div>
        ${safeFoot}
      </div>
    `;

    return this.dispatchEmail({
      toEmail: data.toEmail,
      subject: data.subject,
      html,
      simLog: `[Mail:Simulated] Notificacion '${data.title}' despachada virtualmente.`,
    });
  }
}
