import { getT } from "@/lib/i18n/server";
import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { db, schema } from "@/lib/db";
import { signupOpen } from "./owner";

export const auth = betterAuth({
  baseURL: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  // Passwords are never stored: only a salted scrypt hash, which cannot be turned back into the password.
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
  },
  // A personal tool on your own machine: stay signed in for 30 days, renewed on each day of use.
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  databaseHooks: {
    user: {
      create: {
        // Self-hosted default: only the first account (the owner) can sign up.
        before: async () => {
          const t = await getT();
          if (!(await signupOpen())) {
            throw new APIError("FORBIDDEN", { message: t("Les inscriptions sont fermées sur cette instance.") });
          }
        },
      },
    },
  },
  telemetry: { enabled: false },
  plugins: [nextCookies()],
});
