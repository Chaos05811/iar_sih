import { z } from "zod";
import { ALLOWED_EMAIL_DOMAIN, IAR_EMAIL_ERROR } from "../../config/constants.js";

export const profileSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().transform((email) => email.trim().toLowerCase()).refine(
    (email) => email.endsWith(ALLOWED_EMAIL_DOMAIN),
    IAR_EMAIL_ERROR
  ),
  sem: z.coerce.number().int().min(1).max(12),
  dept: z.string().min(2).max(80),
  gender: z.string().min(1).max(40)
});
