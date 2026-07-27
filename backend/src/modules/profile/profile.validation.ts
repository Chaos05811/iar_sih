import { z } from "zod";
import {
  ALLOWED_GENDERS,
  ALLOWED_SEMS,
  IAR_EMAIL_ERROR
} from "../../config/constants.js";
import { isAllowedIarEmail } from "../../utils/firestoreRefs.js";

export const profileSchema = z.object({
  name: z.string().min(2).max(120),
  email: z
    .string()
    .email()
    .transform((email) => email.trim().toLowerCase())
    .refine((email) => isAllowedIarEmail(email), IAR_EMAIL_ERROR),
  sem: z.coerce
    .number()
    .int()
    .refine((sem) => (ALLOWED_SEMS as readonly number[]).includes(sem), {
      message: "Semester must be one of 1, 3, 5, or 7."
    }),
  branch: z.string().min(2).max(120),
  gender: z.enum(ALLOWED_GENDERS),
  phone_no: z
    .string()
    .transform((value) => value.replace(/\s+/g, ""))
    .refine((value) => /^\d{10}$/.test(value), "Phone number must be 10 digits.")
});
