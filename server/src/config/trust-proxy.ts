import { z } from 'zod';

/** `true`, `false`, un número de saltos de proxy o una lista de IP/redes de confianza separadas por comas. */
export const trustProxy = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((value): boolean | number | string[] => {
      const text = value.trim();
      if (text === 'true' || text === 'false') return text === 'true';
      if (/^\d+$/.test(text)) return Number(text);
      return text.split(',').map((item) => item.trim()).filter(Boolean);
    });
