/**
 * Response types are derived from the TypeScript port of the backend views, so the app,
 * the offline demo and the FastAPI responses share one definition (enforced by the
 * golden contract test).
 */
import type * as V from '../demo/views';

export type Today = ReturnType<typeof V.todayView>;
export type Week = ReturnType<typeof V.weekView>;
export type ProgramList = ReturnType<typeof V.programsView>;
export type ProgramDetail = ReturnType<typeof V.programView>;
export type PlanWeek = ReturnType<typeof V.planWeekView>;
export type Session = ReturnType<typeof V.sessionView>;
export type SessionSummary = ReturnType<typeof V.sessionSummary>;
export type FinishReport = ReturnType<typeof V.finishReport>;
export type Progress = ReturnType<typeof V.progressView>;
export type Coach = ReturnType<typeof V.coachView>;
export type NutritionToday = ReturnType<typeof V.nutritionView>;
export type Me = ReturnType<typeof V.meView>;
export type SessionPage = { total: number; items: SessionSummary[] };
