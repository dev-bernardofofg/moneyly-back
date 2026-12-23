// Maior valor que a coluna integer guarda; acima disso o Postgres responde 500.
export const GOAL_MAX_CURRENT_AMOUNT = 2_147_483_647;

export const GOAL_MILESTONE_PERCENTAGES = [25, 50, 75, 100];

// Meta de longo prazo (aposentadoria de quem começa cedo) cabe em 50 anos; além disso é erro de digitação.
export const GOAL_TARGET_DATE_MAX_YEARS = 50;
