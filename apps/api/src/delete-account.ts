import type { AccountRecord } from './accounts';
import type { Services } from './services';

/**
 * Removes the person and everything that belongs to them, at once. An owner takes the startup
 * along unless ownership was handed over first. The audit entry has no name or address.
 */
export async function deleteAccount({ db, now }: Services, account: AccountRecord): Promise<void> {
  await db.$transaction(async (tx) => {
    if (account.startup?.role === 'owner')
      await tx.startup.delete({ where: { id: account.startup.id } });
    await tx.emailCode.deleteMany({ where: { email: account.email } });
    await tx.user.delete({ where: { id: account.id } });
    await tx.auditLog.create({
      data: {
        action: 'account.deleted',
        targetType: 'user',
        targetId: account.id,
        details: { role: account.role },
        createdAt: now(),
      },
    });
  });
}
