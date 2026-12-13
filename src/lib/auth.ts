import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import FacebookProvider from "next-auth/providers/facebook";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { AdapterUser } from "next-auth/adapters";
import { prisma } from "@/lib/db";

function generateUsername(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
  const suffix = Math.floor(100 + Math.random() * 900).toString();
  return `${slug}-${suffix}`;
}

const baseAdapter = PrismaAdapter(prisma);

// Providers are registered conditionally on their env vars so the app boots
// cleanly in any environment. Add new OAuth providers (Apple, X, GitHub, etc.)
// by following the same pattern: import, guard on env vars, push onto
// `providers`. Then add a matching button block in
// `src/app/auth/signin/signin-form.tsx` keyed by the provider id.
//
// All OAuth providers here set `allowDangerousEmailAccountLinking: true`
// so that a user who first signs in with, say, Google and later tries
// Facebook with the same email is linked to their existing account
// instead of creating a duplicate. This is safe only with providers
// that verify email ownership (Google, Apple, Facebook, GitHub, X — all do).
// Do NOT enable this for any provider that doesn't verify emails.
const providers: NextAuthOptions["providers"] = [];

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      allowDangerousEmailAccountLinking: true,
    })
  );
} else {
  console.warn(
    "[auth] Google sign-in disabled: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET not set"
  );
}

if (process.env.FACEBOOK_CLIENT_ID && process.env.FACEBOOK_CLIENT_SECRET) {
  providers.push(
    FacebookProvider({
      clientId: process.env.FACEBOOK_CLIENT_ID,
      clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
      allowDangerousEmailAccountLinking: true,
    })
  );
} else {
  console.warn(
    "[auth] Facebook sign-in disabled: FACEBOOK_CLIENT_ID or FACEBOOK_CLIENT_SECRET not set"
  );
}

export const authOptions: NextAuthOptions = {
  adapter: {
    ...baseAdapter,
    createUser: async (data: Omit<AdapterUser, "id">) => {
      const username = generateUsername(data.name ?? "user");
      const user = await prisma.user.create({
        data: {
          email: data.email,
          name: data.name ?? data.email.split("@")[0],
          image: data.image,
          username,
        },
      });
      return { ...user, emailVerified: data.emailVerified ?? null } as AdapterUser;
    },
  },
  providers,
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/auth/signin",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        const dbUser = await prisma.user.findUnique({
          where: { id: user.id as string },
          select: { role: true, username: true },
        });
        if (dbUser) {
          token.role = dbUser.role;
          token.username = dbUser.username;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
        session.user.username = token.username as string;
      }
      return session;
    },
  },
};
