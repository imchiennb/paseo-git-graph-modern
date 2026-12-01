import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** AI models as `provider/model`; null picks the model of the most recently active agent. */
export const aiSettings = defineSettings({
  id: "ai",
  scope: "host",
  version: 1,
  schema: z.object({
    /** Explain, review and summarize. */
    model: z.string().nullable().default(null),
    /** Commit message suggestions; null uses `model`. */
    commitModel: z.string().nullable().default(null),
  }),
});
