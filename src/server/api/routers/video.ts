import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { getDescription } from "~/lib/concerts";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";

export const videoRouter = createTRPCRouter({
  description: publicProcedure
    .input(z.object({ id: z.string().length(11) }))
    .query(async ({ input }) => {
      const description = await getDescription(input.id);
      if (description === null) throw new TRPCError({ code: "NOT_FOUND" });
      return description;
    }),
});
