import { z } from "zod";

export const profileSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().endsWith("@iar.ac.in"),
  sem: z.coerce.number().int().min(1).max(12),
  dept: z.string().min(2).max(80),
  gender: z.string().min(1).max(40)
});
