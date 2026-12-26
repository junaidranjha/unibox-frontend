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

/**
 * Whether a name was typed as it is shown, to confirm a delete. A browser shows repeated spaces as one,
 * and phones type a curly apostrophe.
 */
export const isSameName = (typed: string, name: string): boolean => plain(typed) === plain(name);
export const plain = (v: string): string =>
  v.normalize().trim().replace(/\s+/g, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

/** The email of the person signing in, so the next page need not ask again. Not kept or put in a link. */
let typedEmail = '';
export const rememberEmail = (value: string): void => {
  typedEmail = value;
};
export const rememberedEmail = (): string => typedEmail;
