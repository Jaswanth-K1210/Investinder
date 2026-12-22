import {
  CONSENT_DOCUMENTS,
  type Account,
  type InvestorProfile,
  type Role,
} from '@investinder/contracts';
import type { Db, Prisma } from '@investinder/db';

const include = {
  consents: { select: { document: true, version: true } },
  memberships: { include: { startup: { select: { id: true, slug: true } } } },
  investor: { include: { pastInvestments: { orderBy: { year: 'desc' } } } },
} satisfies Prisma.UserInclude;
type Row = Prisma.UserGetPayload<{ include: typeof include }>;

export interface AccountRecord extends Account {
  status: 'active' | 'suspended';
  createdAt: Date;
}

type InvestorRow = NonNullable<Row['investor']>;
export function toInvestorProfile(investor: InvestorRow, name: string): InvestorProfile {
  return {
    id: investor.id,
    name,
    bio: investor.bio,
    thesis: investor.thesis,
    linkedinUrl: investor.linkedinUrl,
    sectors: investor.sectors as InvestorProfile['sectors'],
    stages: investor.stages,
    verification: investor.verification,
    // Evidence links are for admins only, so they are not copied here.
    pastInvestments: investor.pastInvestments.map(({ id, company, year, checked }) => ({
      id,
      company,
      year,
      checked,
    })),
    joinedAt: investor.createdAt.toISOString(),
  };
}

export async function loadAccount(
  db: Db,
  userId: string,
  consentVersion: string,
): Promise<AccountRecord | null> {
  const user = await db.user.findUnique({ where: { id: userId }, include });
  return user && toAccount(user, consentVersion);
}

function toAccount(user: Row, consentVersion: string): AccountRecord {
  const requiredConsents = CONSENT_DOCUMENTS.map((document) => ({
    document,
    version: consentVersion,
  })).filter(
    (needed) =>
      !user.consents.some(
        (given) => given.document === needed.document && given.version === needed.version,
      ),
  );
  const membership = user.memberships[0];
  const role: Role | null = user.role;
  const missing: Account['missing'] = [];
  if (!user.adultConfirmedAt) missing.push('age');
  if (requiredConsents.length > 0) missing.push('consent');
  if (!role) missing.push('role');
  if (
    !user.name ||
    !role ||
    (role === 'startup' && !membership) ||
    (role === 'investor' && !user.investor)
  )
    missing.push('profile');
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role,
    missing,
    requiredConsents,
    startup: membership
      ? { id: membership.startup.id, slug: membership.startup.slug, role: membership.role }
      : null,
    investor: user.investor ? toInvestorProfile(user.investor, user.name) : null,
    status: user.status,
    createdAt: user.createdAt,
  };
}

/** The part that is sent to the person it belongs to. */
export function publicAccount({
  status: _status,
  createdAt: _createdAt,
  ...account
}: AccountRecord): Account {
  return account;
}
