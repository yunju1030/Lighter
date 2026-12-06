import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { authorizePassword } from "./password-auth";
import { saveGoogleAccount } from "./signup-welcome";
import type { LoginMethods } from "../lib/auth-return";

declare module "next-auth" {
  interface Session { signupWelcome?: boolean }
}

export const googleConfigured = () => Boolean(process.env.AUTH_SECRET && process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
export function availableLoginMethods(): LoginMethods {
  const email = Boolean(process.env.AUTH_SECRET && process.env.DATABASE_URL);
  return { email, google: email && googleConfigured() };
}
export const authConfigured = () => Boolean(process.env.AUTH_SECRET && (googleConfigured() || process.env.DATABASE_URL));
export const validAccountId = (id: string | undefined) => Boolean(id && /^(google:|email:).+/.test(id));
export const authConfig = (): NextAuthConfig => ({
  providers: [
    ...(googleConfigured() ? [Google({ clientId:process.env.AUTH_GOOGLE_ID!, clientSecret:process.env.AUTH_GOOGLE_SECRET! })] : []),
    ...(process.env.AUTH_SECRET && process.env.DATABASE_URL ? [Credentials({
      credentials:{ email:{type:"email"},password:{type:"password"},mode:{} },
      authorize:authorizePassword,
    })] : []),
  ],
  basePath: "/api/auth",
  pages: { signIn: "/auth", error: "/auth" },
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  // Local apps on different ports still share cookies for the same hostname.
  ...(process.env.NODE_ENV === "development" ? {
    cookies: {
      sessionToken: {
        name: (process.env.AUTH_URL?.startsWith("https:") ? "__Secure-" : "") + "lighter-robot.authjs.session-token",
      },
    },
  } : {}),
  session: { strategy: "jwt" },
  logger: {
    error(error) {
      const detail = (error as { cause?: { err?: { message?: unknown; code?: unknown; cause?: { code?: unknown } }; provider?: unknown } }).cause;
      const code = detail?.err?.code ?? detail?.err?.cause?.code;
      const safeCode = typeof code === "string" && (/^[0-9A-Z]{5}$/.test(code) ||
        /^(?:EACCES|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|OAUTH_[A-Z_]+)$/.test(code)) ? code : undefined;
      const cause = detail?.err?.message === "no matching decryption secret" ? "JWT_KEY_MISMATCH" : safeCode;
      const provider = detail?.provider === "google" ? " provider=google" : "";
      console.error(`[LIGHTER auth] ${error.name}${provider}${cause ? " cause=" + cause : ""}`);
    },
  },
  callbacks: {
    async jwt({ token, account, user }) {
      if (account?.provider === "google") {
        if (!process.env.DATABASE_URL) throw new Error("Database unavailable");
        token.sub = "google:" + account.providerAccountId;
        if (await saveGoogleAccount(token.sub, user.name, user.email)) token.signupAt = Date.now();
      } else if (account?.provider === "credentials" && user && "justRegistered" in user && user.justRegistered === true) {
        token.signupAt = Date.now();
      }
      return token;
    },
    async session({ session, token }) {
      const signupWelcome = typeof token.signupAt === "number" && token.signupAt + 15 * 60_000 > Date.now();
      return { ...session, signupWelcome, user: { ...session.user, id: token.sub ?? "" } };
    },
  },
});
export const { auth, handlers, signOut } = NextAuth(authConfig);

export async function signedInAccountId() {
  const id = authConfigured() ? (await auth())?.user?.id : undefined;
  return validAccountId(id) ? id : undefined;
}

