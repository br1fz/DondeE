export interface QRReservationPayload {
  toEmail: string;
  userName: string;
  venueName: string;
  eventTitle: string;
  reservationId: string;
  ticketCode: string;
  ticketCodes?: string[];
  quantity: number;
  totalPaid: number;
  date: string;
  qrCodeBuffer: Buffer;
}

export interface SystemEmailPayload {
  toEmail: string;
  userName: string;
  subject: string;
  title: string;
  message: string;
  footerNote?: string;
}

export interface MailSendResult {
  success: boolean;
  messageId: string;
  simulated?: boolean;
  error?: string;
}

export interface IMailProvider {
  sendReservationConfirmation(data: QRReservationPayload): Promise<MailSendResult>;
  sendNotificationEmail(data: SystemEmailPayload): Promise<MailSendResult>;
}
