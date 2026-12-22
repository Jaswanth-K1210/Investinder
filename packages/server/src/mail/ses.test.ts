import type { SendEmailCommand } from '@aws-sdk/client-sesv2';
import { expect, it } from 'vitest';
import { createSesMailer } from './ses';

/** Tested with a fake client: this shows what we ask SES to send, not that SES delivers it. */
it('asks SES to send plain text with attachments', async () => {
  const asked: SendEmailCommand[] = [];
  const mailer = createSesMailer({
    region: 'ap-south-1',
    from: 'hello@example.com',
    client: {
      send: async (command: unknown) => void asked.push(command as SendEmailCommand),
    } as never,
  });
  await mailer.send({
    to: 'asha@example.com',
    subject: 'Meeting',
    text: 'See you there',
    attachments: [{ filename: 'meeting.ics', contentType: 'text/calendar', content: 'BEGIN' }],
  });
  expect(asked).toHaveLength(1);
  expect(asked[0]!.input).toMatchObject({
    FromEmailAddress: 'hello@example.com',
    Destination: { ToAddresses: ['asha@example.com'] },
    Content: {
      Simple: {
        Subject: { Data: 'Meeting' },
        Body: { Text: { Data: 'See you there' } },
        Attachments: [{ FileName: 'meeting.ics', RawContent: new TextEncoder().encode('BEGIN') }],
      },
    },
  });
});
