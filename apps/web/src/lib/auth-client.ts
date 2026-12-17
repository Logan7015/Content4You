"use client";
import { createAuthClient } from "better-auth/react";

/** Talks to /api/auth/* on the same origin (proxied to the API). */
export const authClient = createAuthClient();
export const { signIn, signUp, signOut, useSession } = authClient;
