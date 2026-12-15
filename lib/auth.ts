import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { getServerSession, type NextAuthOptions, type Session } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { isAllowedAdminEmail } from "@/lib/admin-identity";
import { prisma } from "@/lib/prisma";

const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const googleClientId = process.env.GOOGLE_AUTH_CLIENT_ID ?? process.env.GOOGLE_DRIVE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_AUTH_CLIENT_SECRET ?? process.env.GOOGLE_DRIVE_CLIENT_SECRET;
const googleEnabled = Boolean(googleClientId && googleClientSecret);

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60
  },
  pages: {
    signIn: "/admin/login"
  },
  providers: googleEnabled
    ? [GoogleProvider({ clientId: googleClientId!, clientSecret: googleClientSecret! })]
    : [],
  callbacks: {
    async signIn({ user, account }) {
      return account?.provider === "google" && isAllowedAdminEmail(user.email, adminEmail);
    },
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.role = user.role;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
        session.user.role = typeof token.role === "string" ? token.role : "";
      }
      return session;
    }
  }
};

export function isAdminSession(session: Session | null): boolean {
  return session?.user?.role === "ADMIN";
}

export async function getAdminSession() {
  const session = await getServerSession(authOptions);
  return isAdminSession(session) ? session : null;
}
