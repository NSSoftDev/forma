/** Shared user actions that touch several screens. */
import { router } from 'expo-router';

import { api, ApiError, invalidate } from '../api/client';
import type { Session } from '../api/types';

/** Start (or resume) a workout and open the workout screen. */
export async function startWorkout(dayId: number | null): Promise<void> {
  try {
    await api<Session>('POST', '/sessions', { day_id: dayId });
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 409)) throw e; // one already running → just resume it
  }
  invalidate();
  router.push('/workout');
}
