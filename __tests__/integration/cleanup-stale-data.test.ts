import { eq } from 'drizzle-orm';
import { db } from '@infra/db';
import { deviceRegistrations, notifications, refreshTokens, users } from '@infra/db/schema';
import { cleanupStaleData } from '../../src/jobs/cleanup-stale-data';
import {
  DEVICE_STALE_DAYS,
  NOTIFICATION_RETENTION_DAYS,
} from '../../src/jobs/cleanup-stale-data.constants';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
const SUFFIX = `${Date.now()}`;

describe('cleanupStaleData', () => {
  let userId: string;

  beforeAll(async () => {
    const [user] = await db
      .insert(users)
      .values({ name: 'Fulano Limpeza', email: `cleanup-${SUFFIX}@example.com` })
      .returning();
    userId = user!.id;
  });

  afterAll(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  it('removes expired refresh tokens and keeps the valid ones', async () => {
    await db.insert(refreshTokens).values([
      { userId, token: `expired-${SUFFIX}`, expiresAt: daysAgo(1) },
      { userId, token: `valid-${SUFFIX}`, expiresAt: new Date(Date.now() + DAY_MS) },
    ]);

    await cleanupStaleData();

    const rows = await db.select().from(refreshTokens).where(eq(refreshTokens.userId, userId));
    expect(rows.map((row) => row.token)).toEqual([`valid-${SUFFIX}`]);
  });

  it('removes notifications older than the retention window and keeps the recent ones', async () => {
    const base = {
      userId,
      type: 'bill_reminder' as const,
      severity: 'info' as const,
      title: 'Conta',
      message: 'Texto inventado',
    };
    await db.insert(notifications).values([
      {
        ...base,
        dedupeKey: `old-${SUFFIX}`,
        createdAt: daysAgo(NOTIFICATION_RETENTION_DAYS + 1),
      },
      {
        ...base,
        dedupeKey: `recent-${SUFFIX}`,
        createdAt: daysAgo(NOTIFICATION_RETENTION_DAYS - 1),
      },
    ]);

    await cleanupStaleData();

    const rows = await db.select().from(notifications).where(eq(notifications.userId, userId));
    expect(rows.map((row) => row.dedupeKey)).toEqual([`recent-${SUFFIX}`]);
  });

  it('removes devices not seen within the stale window and keeps the active ones', async () => {
    await db.insert(deviceRegistrations).values([
      { userId, fid: `stale-${SUFFIX}`, lastSeenAt: daysAgo(DEVICE_STALE_DAYS + 1) },
      { userId, fid: `active-${SUFFIX}`, lastSeenAt: daysAgo(DEVICE_STALE_DAYS - 1) },
    ]);

    await cleanupStaleData();

    const rows = await db
      .select()
      .from(deviceRegistrations)
      .where(eq(deviceRegistrations.userId, userId));
    expect(rows.map((row) => row.fid)).toEqual([`active-${SUFFIX}`]);
  });

  it('removes the devices of a user whose sessions all expired', async () => {
    const [other] = await db
      .insert(users)
      .values({ name: 'Sem sessão', email: `cleanup-nosession-${SUFFIX}@example.com` })
      .returning();
    const otherId = other!.id;
    await db.insert(refreshTokens).values({
      userId: otherId,
      token: `other-expired-${SUFFIX}`,
      expiresAt: daysAgo(1),
    });
    await db.insert(deviceRegistrations).values({ userId: otherId, fid: `orphan-${SUFFIX}` });

    const result = await cleanupStaleData();

    const rows = await db
      .select()
      .from(deviceRegistrations)
      .where(eq(deviceRegistrations.userId, otherId));
    expect(rows).toEqual([]);
    expect(result.devicesWithoutSession).toBeGreaterThanOrEqual(1);
    await db.delete(users).where(eq(users.id, otherId));
  });

  it('removes the devices of a user that never had a refresh token', async () => {
    const [other] = await db
      .insert(users)
      .values({ name: 'Sem token', email: `cleanup-notoken-${SUFFIX}@example.com` })
      .returning();
    const otherId = other!.id;
    await db.insert(deviceRegistrations).values({ userId: otherId, fid: `never-${SUFFIX}` });

    await cleanupStaleData();

    const rows = await db
      .select()
      .from(deviceRegistrations)
      .where(eq(deviceRegistrations.userId, otherId));
    expect(rows).toEqual([]);
    await db.delete(users).where(eq(users.id, otherId));
  });

  it('keeps the devices of a user with a valid session', async () => {
    await db.insert(refreshTokens).values({
      userId,
      token: `session-${SUFFIX}`,
      expiresAt: new Date(Date.now() + DAY_MS),
    });
    await db.insert(deviceRegistrations).values({ userId, fid: `kept-${SUFFIX}` });

    await cleanupStaleData();

    const rows = await db
      .select()
      .from(deviceRegistrations)
      .where(eq(deviceRegistrations.userId, userId));
    expect(rows.map((row) => row.fid)).toContain(`kept-${SUFFIX}`);
  });
});
