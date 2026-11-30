import { z } from "zod";

export const documentSchema = z.object({
  id: z.uuid(),
  filename: z.string(),
  title: z.string(),
  version: z.string(),
  validFrom: z.string(),
  validTo: z.string().nullable(),
  format: z.enum(["md", "pdf"]),
  sizeBytes: z.number(),
  active: z.boolean(),
  uploadedIp: z.string().nullable(),
  createdAt: z.string(),
  deactivatedAt: z.string().nullable(),
});

export const documentWithTextSchema = documentSchema.extend({
  text: z.string(),
});

export const documentListSchema = z.object({
  data: z.array(documentSchema),
  meta: z.object({ total: z.number() }),
});

export type OfficialDocument = z.infer<typeof documentSchema>;
export type OfficialDocumentWithText = z.infer<typeof documentWithTextSchema>;
