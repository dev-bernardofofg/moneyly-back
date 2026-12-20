export const PERCENT_BASE = 100;

export const GOAL_MILESTONE_PERCENTAGES = [25, 50, 75, 100];

export const GOAL_STATUS_THRESHOLD = {
  COMPLETED: 100,
  ON_TRACK: 75,
  GOOD_PROGRESS: 50,
  EARLY_STAGE: 25,
} as const;

export const DAY_MS = 24 * 60 * 60 * 1000;

// Meta de longo prazo (aposentadoria de quem começa cedo) cabe em 50 anos; além disso é erro de digitação.
export const GOAL_TARGET_DATE_MAX_YEARS = 50;
