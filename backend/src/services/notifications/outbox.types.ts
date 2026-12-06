export type RequestMail = {
  id: string;
  requestId: string;
  reference: string;
  recipientEmail: string;
  kind: typeof import("../../db/schema/notificationOutbox.js").notificationOutbox.$inferSelect.kind;
  title?: string;
  description?: string;
  actionLabel?: string;
  path?: string;
  facts?: Array<{ label: string; value: string }>;
  attachments?: Array<{ filename: string; content: Buffer; contentType: string }>;
};
export interface RequestMailer {
  sendRequestNotification(message: RequestMail): Promise<void>;
}
