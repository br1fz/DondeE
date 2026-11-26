import QRCode from "qrcode";

export interface QrTicketInput {
  ticketCode: string;
  reservationId: number | string;
  venueName: string;
  eventTitle: string;
  holderName: string;
  quantity: number;
}

export class QrService {
  /**
   * Generates a real QR PNG buffer (for email attachment) and DataURL (for frontend ticket wallet).
   */
  async generateTicketQr(input: QrTicketInput): Promise<{ buffer: Buffer; dataUrl: string }> {
    const qrPayload = JSON.stringify({
      platform: "DondeE",
      code: input.ticketCode,
      reservationId: input.reservationId,
      venue: input.venueName,
      event: input.eventTitle,
      holder: input.holderName,
      qty: input.quantity,
    });

    const [buffer, dataUrl] = await Promise.all([
      QRCode.toBuffer(qrPayload, {
        type: "png",
        width: 350,
        margin: 2,
        color: { dark: "#110a24", light: "#ffffff" },
      }),
      QRCode.toDataURL(qrPayload, {
        width: 280,
        margin: 2,
        color: { dark: "#110a24", light: "#ffffff" },
      }),
    ]);

    return { buffer, dataUrl };
  }
}
