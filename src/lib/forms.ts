import { z } from 'zod';

/** Rules shared by forms. The server checks the same things and decides. */
export const required = (message: string, max = 120) =>
  z.string().trim().min(1, message).max(max, `Use ${max} characters at most`);

export const email = z.string().trim().email('Enter an email address, such as name@company.com');

export const newPassword = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use 128 characters at most');

/** Without the country code WhatsApp cannot recognise the number. */
export const phoneWithCountry = z
  .string()
  .transform((v) => v.replace(/[\s().-]/g, '').replace(/^(00|\+)?(?=\d)/, '+'))
  .refine(
    (v) => /^\+[1-9]\d{7,14}$/.test(v),
    'Start with the country code, such as +92 300 1234567, without a 0 before it',
  );
