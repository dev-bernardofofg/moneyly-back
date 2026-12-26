import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { verifyAccessToken } from '@core/helpers/token';
import { db } from '@infra/db';
import { freeBalanceSnapshots } from '@infra/db/schema';
import { freeBalanceSnapshotRepository } from '@modules/overview/repositories/free-balance-snapshot.repository';
import { app } from '../../src/server';

const day = new Date('2026-11-25T03:00:00.000Z');
const later = new Date('2026-11-26T03:00:00.000Z');

describe('free balance snapshots', () => {
  let userId: string;

  beforeAll(async () => {
    const response = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'Test User Free Balance',
        email: `free-balance-${Date.now()}@test.com`,
        password: 'password123',
      });
    userId = verifyAccessToken(response.body.data.accessToken).userId;
  });

  beforeEach(async () => {
    await db.delete(freeBalanceSnapshots).where(eq(freeBalanceSnapshots.userId, userId));
  });

  it('keeps one row per user and day', async () => {
    await freeBalanceSnapshotRepository.upsert({ userId, day, total: 100, confidence: 'high' });
    await freeBalanceSnapshotRepository.upsert({ userId, day, total: 250, confidence: 'medium' });

    const rows = await db
      .select()
      .from(freeBalanceSnapshots)
      .where(eq(freeBalanceSnapshots.userId, userId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ total: 250, confidence: 'medium' });
  });

  it('returns the latest day inside the range', async () => {
    await freeBalanceSnapshotRepository.upsert({ userId, day, total: 250, confidence: 'medium' });
    await freeBalanceSnapshotRepository.upsert({
      userId,
      day: later,
      total: 900,
      confidence: 'high',
    });

    const found = await freeBalanceSnapshotRepository.findLatestBetween(userId, day, later);
    expect(found?.total).toBe(900);
    const sameDay = await freeBalanceSnapshotRepository.findLatestBetween(userId, day, day);
    expect(sameDay?.total).toBe(250);
    const none = await freeBalanceSnapshotRepository.findLatestBetween(
      userId,
      new Date('2026-10-01T03:00:00.000Z'),
      new Date('2026-10-05T03:00:00.000Z')
    );
    expect(none).toBeUndefined();
    const stranger = await freeBalanceSnapshotRepository.findLatestBetween(
      randomUUID(),
      day,
      later
    );
    expect(stranger).toBeUndefined();
  });
});
