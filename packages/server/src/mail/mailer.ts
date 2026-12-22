export interface Email {
  to: string;
  subject: string;
  text: string;
  attachments?: { filename: string; contentType: string; content: string }[];
}
export interface Mailer {
  send(email: Email): Promise<void>;
}

export interface MemoryMailer extends Mailer {
  sent: Email[];
}
/** Keeps email in memory. For tests. */
export function createMemoryMailer(): MemoryMailer {
  const sent: Email[] = [];
  return { sent, send: async (email) => void sent.push(email) };
}

/** Prints email to the terminal. For local development only: it shows sign-in codes. */
export function createConsoleMailer(write: (line: string) => void): Mailer {
  return { send: async ({ to, subject, text }) => write(`Email to ${to}: ${subject}\n${text}`) };
}
