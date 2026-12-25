/**
 * Savings targets: pure TypeScript, no React or database. A plan becomes a
 * list of periods (plan.ts, one strategy per target type), recorded deposits
 * and pauses are replayed over it (schedule.ts), and the create form previews
 * it (preview.ts, goal.ts).
 */
export * from './plan';
export * from './goal';
export * from './schedule';
export * from './preview';
