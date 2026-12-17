"use client";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import type { ResponseOf } from "@c4y/shared";
import { api } from "@/lib/api";
import { useSession } from "@/lib/auth-client";
import { errorMessage } from "@/lib/errors";
import { BrandMark } from "@/components/BrandedLogo";
import { Alert, Button, ButtonLink, Card, Spinner } from "@/components/ui";

/** Landing page for a team invite link: sign in (or sign up) with the invited email, then join. */
export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const session = useSession();
  const [invite, setInvite] = useState<ResponseOf<"getInvite"> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    api
      .getInvite({ params: { token } })
      .then(setInvite)
      .catch(() => setError("This invite link isn't valid. Ask for a new one."));
  }, [token]);

  async function join() {
    setJoining(true);
    setError(null);
    try {
      await api.acceptInvite({ body: { token } });
      router.push("/dashboard");
    } catch (e) {
      setError(errorMessage(e));
      setJoining(false);
    }
  }

  const back = encodeURIComponent(`/invite/${token}`);
  const signedInAs = session.data?.user.email;
  const q = invite ? `?next=${back}&email=${encodeURIComponent(invite.email)}` : `?next=${back}`;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md p-8">
        <div className="mb-6">
          <BrandMark branding={invite?.branding ?? null} />
        </div>
        {!invite && !error && (
          <div className="flex justify-center py-6 text-zinc-500">
            <Spinner />
          </div>
        )}
        {error && <Alert>{error}</Alert>}
        {invite && (
          <>
            <h1 className="text-xl font-semibold">Join {invite.workspaceName}</h1>
            <p className="mt-2 text-sm text-zinc-400">
              You&apos;ve been invited as {invite.role === "admin" ? "an admin" : `a ${invite.role}`} with <span className="text-zinc-200">{invite.email}</span>.
            </p>
            {invite.expired ? (
              <Alert>This invite has expired or was already used. Ask for a new one.</Alert>
            ) : session.isPending ? (
              <div className="mt-6 flex justify-center text-zinc-500">
                <Spinner />
              </div>
            ) : signedInAs ? (
              <div className="mt-6 flex flex-col gap-3">
                {signedInAs.toLowerCase() !== invite.email.toLowerCase() && (
                  <p className="text-sm text-amber-300">
                    You&apos;re signed in as {signedInAs}. This invite is for {invite.email}, so sign out and sign in with that email.
                  </p>
                )}
                <Button onClick={join} loading={joining}>
                  Join workspace
                </Button>
              </div>
            ) : (
              <div className="mt-6 grid gap-2">
                <ButtonLink href={`/signup${q}`}>Create an account</ButtonLink>
                <ButtonLink href={`/login${q}`} variant="secondary">
                  I already have an account
                </ButtonLink>
              </div>
            )}
          </>
        )}
      </Card>
    </main>
  );
}
