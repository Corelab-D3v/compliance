import { z } from "zod";
import type { answerActionSchema } from "@/features/assistant/types";
import { interactionSchema } from "@/features/handoffs/types";

export const interactionPageSchema = z.object({
  data: z.array(interactionSchema),
  meta: z.object({
    total: z.number(),
    page: z.number(),
    limit: z.number(),
    totalPages: z.number(),
  }),
});

export type AnswerAction = z.infer<typeof answerActionSchema>;
export type Interaction = z.infer<typeof interactionSchema>;
