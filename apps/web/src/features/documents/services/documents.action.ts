"use server";

import type { OfficialDocumentWithText } from "../types";
import { findCitedDocument } from "./documents.service";

export async function openCitedDocument(
  filename: string,
  version: string,
): Promise<OfficialDocumentWithText | null> {
  try {
    return await findCitedDocument(filename, version);
  } catch {
    return null;
  }
}
