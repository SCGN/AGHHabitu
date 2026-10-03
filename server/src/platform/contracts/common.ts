import { z } from 'zod';

export const idSchema = z.string().min(1);

export const userRefSchema = z.object({
  id: idSchema,
  email: z.string().email(),
  fullName: z.string().optional(),
  avatarUrl: z.string().nullable().optional(),
});

export const orgRefSchema = z.object({
  id: idSchema,
  slug: z.string().min(1),
});

export type UserRef = z.infer<typeof userRefSchema>;
export type OrgRef = z.infer<typeof orgRefSchema>;
