import { z } from 'zod';

/**
 * Zod validation schemas shared between UI forms, mock services, and future DRF HTTP adapters.
 */
export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Indica o teu e-mail.').email('Formato de e-mail inválido.'),
  password: z.string().min(6, 'A palavra-passe deve ter pelo menos 6 caracteres.'),
});

export const registerSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'O nome deve ter pelo menos 2 caracteres.')
    .max(50, 'O nome é demasiado longo.'),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, 'Usa 3 a 20 letras minúsculas, números ou _.'),
  email: z.string().trim().min(1, 'Indica o teu e-mail.').email('Formato de e-mail inválido.'),
  password: z.string().min(6, 'A palavra-passe deve ter pelo menos 6 caracteres.'),
});

export const onboardingSchema = z.object({
  dailyXpGoal: z.number().int().min(20).max(200),
  experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']),
  focusTrack: z.enum(['fundamentals', 'logic_puzzles', 'academic']),
});

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'O nome deve ter pelo menos 2 caracteres.')
    .max(50, 'O nome é demasiado longo.'),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, 'Usa 3 a 20 letras minúsculas, números ou _.'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;
export type RegisterFormValues = z.infer<typeof registerSchema>;
export type OnboardingFormValues = z.infer<typeof onboardingSchema>;
export type UpdateProfileFormValues = z.infer<typeof updateProfileSchema>;
