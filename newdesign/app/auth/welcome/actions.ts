"use server";

import { auth, authConfigured, validAccountId } from "../../../server/auth";
import { claimSignupWelcome } from "../../../server/signup-welcome";

export async function claimFirstWelcome(expectedId: string) {
  const session = authConfigured() ? await auth() : null;
  const id = session?.user?.id;
  if (!session?.signupWelcome || !id || id !== expectedId || !validAccountId(id)) return false;
  try {
    return await claimSignupWelcome(id);
  } catch {
    console.warn("[LIGHTER auth] signup welcome receipt unavailable");
    return false;
  }
}
