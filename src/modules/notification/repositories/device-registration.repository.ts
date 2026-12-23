import { and, eq, gt, inArray, lt, notExists } from 'drizzle-orm';
import { db } from '@infra/db';
import { deviceRegistrations, refreshTokens } from '@infra/db/schema';
import type { DeviceRegistration } from '@infra/db/schema.types';
import type { IDeviceRegistrationRepository } from './IDeviceRegistrationRepository';

export const deviceRegistrationRepository = {
  /**
   * Registra o device. Como `fid` é unique, um mesmo browser que troque de
   * usuário tem o registro transferido em vez de duplicado.
   */
  async upsert(userId: string, fid: string, userAgent?: string): Promise<DeviceRegistration> {
    let storedUserAgent: string | null = null;
    if (userAgent != null) storedUserAgent = userAgent;

    const [saved] = await db
      .insert(deviceRegistrations)
      .values({ userId, fid, userAgent: storedUserAgent })
      .onConflictDoUpdate({
        target: deviceRegistrations.fid,
        set: { userId, userAgent: storedUserAgent, lastSeenAt: new Date() },
      })
      .returning();

    if (!saved) throw new Error('Falha ao registrar dispositivo');
    return saved;
  },

  async findByUser(userId: string): Promise<DeviceRegistration[]> {
    return db.select().from(deviceRegistrations).where(eq(deviceRegistrations.userId, userId));
  },

  /** Escopado por usuário: ninguém apaga o device de outro conhecendo o FID. */
  async deleteByFid(userId: string, fid: string): Promise<void> {
    await db
      .delete(deviceRegistrations)
      .where(and(eq(deviceRegistrations.userId, userId), eq(deviceRegistrations.fid, fid)));
  },

  async deleteMany(fids: string[]): Promise<void> {
    if (fids.length === 0) return;
    await db.delete(deviceRegistrations).where(inArray(deviceRegistrations.fid, fids));
  },

  async deleteNotSeenSince(cutoff: Date): Promise<number> {
    const result = await db
      .delete(deviceRegistrations)
      .where(lt(deviceRegistrations.lastSeenAt, cutoff))
      .returning({ id: deviceRegistrations.id });
    return result.length;
  },

  /** Aparelho de quem não tem sessão ativa: o refresh token venceu ou foi revogado no logout. */
  async deleteWithoutActiveSession(now: Date): Promise<number> {
    const activeSession = db
      .select({ id: refreshTokens.id })
      .from(refreshTokens)
      .where(
        and(eq(refreshTokens.userId, deviceRegistrations.userId), gt(refreshTokens.expiresAt, now))
      );
    const result = await db
      .delete(deviceRegistrations)
      .where(notExists(activeSession))
      .returning({ id: deviceRegistrations.id });
    return result.length;
  },
} satisfies IDeviceRegistrationRepository;

export type { IDeviceRegistrationRepository };
