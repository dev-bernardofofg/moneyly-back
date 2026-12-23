import express from 'express';
import {
  DEFAULT_JSON_BODY_LIMIT,
  IMPORT_JSON_BODY_LIMIT,
  IMPORT_PATH_PATTERN,
} from './json-body.constants';

const defaultParser = express.json({ limit: DEFAULT_JSON_BODY_LIMIT });
const importParser = express.json({ limit: IMPORT_JSON_BODY_LIMIT });

// O limite alto vale só para a importação: o sanitizeData percorre cada string do corpo
// antes de qualquer validação, então um teto global de 10 MB é custo de CPU para qualquer rota.
export const jsonBody: express.RequestHandler = (req, res, next) => {
  if (IMPORT_PATH_PATTERN.test(req.path)) return importParser(req, res, next);
  return defaultParser(req, res, next);
};
