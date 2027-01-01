import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { nextCookies } from "better-auth/next-js";
import { db } from "../db/index.js";
import * as schema from "../db/schema.js";

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "mysql",
    schema,
  }),
  emailAndPassword: {
    enabled: true,
  },
  user: {
    additionalFields: {
      city: { type: "string", required: false },
      neighborhood: { type: "string", required: false },
      latitude: { type: "number", required: false },
      longitude: { type: "number", required: false },
      ratingAverage: {
        type: "number",
        required: false,
        input: false,
        defaultValue: 0,
      },
      ratingCount: {
        type: "number",
        required: false,
        input: false,
        defaultValue: 0,
      },
    },
  },
  plugins: [nextCookies()],
});
