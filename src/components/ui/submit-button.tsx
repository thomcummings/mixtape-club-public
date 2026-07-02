"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps } from "react";
import { Button } from "@/components/button";
import { TapeLoader } from "@/components/ui/tape-loader";

/**
 * Submit button that reflects the enclosing form's pending state. When
 * `loader` is set, the themed tape-reel loader replaces the label while the
 * server action runs (e.g. playlist sync, sending notifications).
 */
export function SubmitButton({
  children,
  loader = false,
  disabled,
  ...props
}: ComponentProps<typeof Button> & { loader?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button disabled={pending || disabled} {...props}>
      {pending && loader ? (
        <TapeLoader size={22} className="text-current" />
      ) : (
        children
      )}
    </Button>
  );
}
