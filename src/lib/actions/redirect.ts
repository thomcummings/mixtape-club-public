import { redirect } from "next/navigation";

/**
 * Redirect to a path with a user-facing `message` query param. Centralizes the
 * `encodeURIComponent` dance that every server action otherwise repeats.
 *
 * Like `redirect`, this throws and never returns.
 */
export function redirectWithMessage(path: string, message: string): never {
  redirect(`${path}?message=${encodeURIComponent(message)}`);
}
