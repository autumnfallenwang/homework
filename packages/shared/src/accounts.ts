// People and roles (ADR 0004, ADR 0018). Everyone signs in to homeportal, which says whether they are a `parent` or
// a `child` here. A PERSON is not a PROFILE (`ChildRecord`): a parent links each child, once, to the student profile
// they are, and the profile keeps the student's name, grade and data sources.

import { z } from "zod";

export const roleSchema = z.enum(["parent", "child"]);
export type Role = z.infer<typeof roleSchema>;

// --- Requests ---

/** `PUT /api/children/:id/member` — this portal person is the student profile from now on. */
export const linkChildSchema = z.object({ personId: z.string().uuid() });
export type LinkChildInput = z.infer<typeof linkChildSchema>;

// --- Responses ---

/** `GET /api/me` — who is signed in, from the portal, and (for a child) which profile they are. */
export interface Me {
  user: { id: string; name: string; email: string; role: Role };
  /** Null for a parent, and for a child no parent has linked yet. */
  child: { id: string; displayName: string } | null;
  /** The portal's web address: its account page changes name, email and password. */
  portalUrl: string;
}

/** `GET /api/children/:id/member` — who is this profile. `personId` null: a login from before the portal. */
export interface ChildMember {
  member: { personId: string | null; name: string } | null;
}

/** `GET /api/family` — the people the portal gives homework as a child, for the picker. */
export interface FamilyChild {
  personId: string;
  name: string;
  /** False: paused in the portal. */
  active: boolean;
  /** The profile they are now, if any. */
  childId: string | null;
}

/** `GET /api/child/profile` — what a child may read about their own profile. */
export interface ChildProfile {
  displayName: string;
  grade: string | null;
  school: string | null;
  /** The parent turned on "Child enters homework" for this profile (ADR 0006). */
  homeworkEntry: boolean;
}
