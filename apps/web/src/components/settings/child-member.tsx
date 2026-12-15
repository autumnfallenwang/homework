"use client";

import type { ChildMember, FamilyChild } from "@homework/shared";
import { Loader2, UserRound } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { getChildMember, getFamilyChildren, linkChild, unlinkChild } from "@/lib/api";

const errorText = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

/**
 * Who is this student profile, on its card in Settings → Children (ADR 0018). Children sign in to the portal; a parent
 * picks, once, which of the people the portal gives homework as a child is this profile. Everyone else is added in
 * the portal.
 */
export function ChildMemberPanel({ childId, childName }: { childId: string; childName: string }) {
  const selectId = useId();
  const [state, setState] = useState<ChildMember | null>(null);
  const [family, setFamily] = useState<FamilyChild[] | null>(null);
  const [familyError, setFamilyError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState("");
  const [confirmingUnlink, setConfirmingUnlink] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await getChildMember(childId));
    } catch {
      setError("Could not load who this is.");
    }
    try {
      setFamily(await getFamilyChildren());
      setFamilyError(null);
    } catch (err) {
      setFamily(null);
      setFamilyError(errorText(err, "The portal's family list can't be read right now."));
    }
  }, [childId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(run: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await run();
      setChoosing(false);
      setConfirmingUnlink(false);
      setPicked("");
      await load();
    } catch (err) {
      setError(errorText(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return (
      <div className="mt-2 pl-11 text-[0.6875rem] text-muted-foreground">
        {error ?? <Loader2 className="h-3 w-3 animate-spin" />}
      </div>
    );
  }

  const member = state.member;
  // Someone the portal no longer gives homework as an active child can't open this profile any more.
  const listed = member?.personId ? family?.find((p) => p.personId === member.personId) : undefined;
  const lostAccess = Boolean(family && member?.personId && !listed?.active);
  const choices = (family ?? []).filter((p) => p.active && p.personId !== member?.personId);
  const profileOf = (p: FamilyChild) =>
    p.childId && p.childId !== childId ? " (now another profile)" : "";

  return (
    <div className="mt-3 space-y-2 border-t pt-3 pl-11" data-testid="child-member">
      <div className="flex flex-wrap items-center gap-2 text-[0.75rem]">
        <UserRound className="h-3.5 w-3.5 text-muted-foreground" />
        {member ? (
          <span>
            Signs in as <span className="font-medium">{member.name}</span>
            {member.personId === null ? (
              <span className="text-muted-foreground">
                {" "}
                · their login from before the portal, linked when they first open homework with the
                same email
              </span>
            ) : lostAccess ? (
              <span className="text-destructive">
                {" "}
                · no longer a child in homework in the portal
              </span>
            ) : null}
          </span>
        ) : (
          <span className="text-muted-foreground">Nobody signs in as {childName} yet.</span>
        )}
      </div>

      {choosing ? (
        <div className="space-y-1.5">
          {familyError ? (
            <p className="text-[0.6875rem] text-destructive">{familyError}</p>
          ) : choices.length === 0 ? (
            <p className="text-[0.6875rem] text-muted-foreground">
              Nobody to pick. Add them in the portal first (Admin → People), with Homework as Child.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <label htmlFor={selectId} className="sr-only">
                Who is {childName}
              </label>
              <select
                id={selectId}
                value={picked}
                onChange={(e) => setPicked(e.target.value)}
                className="h-7 rounded-md border border-input bg-transparent px-2 text-[0.75rem]"
              >
                <option value="">Pick a person…</option>
                {choices.map((p) => (
                  <option key={p.personId} value={p.personId}>
                    {p.name}
                    {profileOf(p)}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                className="h-7 text-[0.6875rem]"
                disabled={!picked || busy}
                onClick={() => void act(() => linkChild(childId, picked), "Could not link them.")}
              >
                Link
              </Button>
            </div>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-[0.6875rem]"
            onClick={() => setChoosing(false)}
          >
            Cancel
          </Button>
        </div>
      ) : confirmingUnlink && member ? (
        <div className="flex flex-wrap items-center gap-2 text-[0.75rem]">
          <span>
            Unlink {member.name}? They can't open {childName}'s homework until someone is linked
            again. Nothing is deleted.
          </span>
          <Button
            size="sm"
            variant="destructive"
            className="h-7"
            disabled={busy}
            onClick={() => void act(() => unlinkChild(childId), "Could not unlink them.")}
          >
            Unlink
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7"
            onClick={() => setConfirmingUnlink(false)}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[0.6875rem]"
            onClick={() => setChoosing(true)}
            disabled={busy}
          >
            {member ? "Change who this is" : `Pick who ${childName} is`}
          </Button>
          {member ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-[0.6875rem] text-destructive"
              onClick={() => setConfirmingUnlink(true)}
              disabled={busy}
            >
              Unlink
            </Button>
          ) : null}
        </div>
      )}
      {error ? <p className="text-[0.6875rem] text-destructive">{error}</p> : null}
    </div>
  );
}
