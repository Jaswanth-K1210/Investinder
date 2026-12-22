import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import type { Mailer } from './mailer';

/** Sends through Amazon SES. Keys come from the server's own role, never from settings here. */
export function createSesMailer(options: {
  region: string;
  from: string;
  client?: Pick<SESv2Client, 'send'>;
}): Mailer {
  const client = options.client ?? new SESv2Client({ region: options.region });
  const utf8 = (Data: string) => ({ Data, Charset: 'UTF-8' });
  return {
    async send({ to, subject, text, attachments = [] }) {
      await client.send(
        new SendEmailCommand({
          FromEmailAddress: options.from,
          Destination: { ToAddresses: [to] },
          Content: {
            Simple: {
              Subject: utf8(subject),
              Body: { Text: utf8(text) },
              ...(attachments.length > 0
                ? {
                    Attachments: attachments.map((file) => ({
                      FileName: file.filename,
                      ContentType: file.contentType,
                      ContentDisposition: 'ATTACHMENT' as const,
                      RawContent: new TextEncoder().encode(file.content),
                    })),
                  }
                : {}),
            },
          },
        }),
      );
    },
  };
}
