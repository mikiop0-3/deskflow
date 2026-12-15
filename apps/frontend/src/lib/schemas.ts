import { z } from "zod";
import { priorities, roles, statuses } from "./types";
const password = z
  .string()
  .refine((v) => [...v].length >= 6, "Use at least 6 characters.")
  .refine(
    (v) => new TextEncoder().encode(v).length <= 72,
    "Use at most 72 UTF-8 bytes.",
  );
export const loginSchema = z.object({
  email: z.email("Enter a valid email.").max(254),
  password,
});
export const registerSchema = loginSchema.extend({
  password: password.regex(
    /^(?=.*\p{Lu})(?=.*[0-9])(?=.*[\p{P}\p{S}])/su,
    "Include an uppercase letter, a number and a symbol.",
  ),
  name: z.string().trim().min(1, "Enter your name.").max(120),
});
export const ticketSchema = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(200),
  description: z.string().trim().min(1, "Describe the issue.").max(20000),
  categoryId: z.uuid("Choose a category."),
  priority: z.enum(priorities),
});
export const commentSchema = z.object({
  body: z.string().trim().min(1, "Write a comment.").max(10000),
});
export const updateSchema = z.object({
  assigneeId: z.string(),
  status: z.enum(statuses),
  priority: z.enum(priorities),
});
export const roleSchema = z.object({ role: z.enum(roles) });
