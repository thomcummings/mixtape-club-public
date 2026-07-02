import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { LinkButton } from "@/components/button";
import { DeleteRoundForm } from "@/components/delete-round-form";
import { RoundForm } from "@/components/round-form";
import { AppShell, Badge } from "@/components/shell";
import { requireAdmin } from "@/lib/auth";
import { getRound } from "@/lib/data";
import { formatStatus, statusTone } from "@/lib/domain";

export default async function EditRoundPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, profile] = await Promise.all([params, requireAdmin()]);
  const round = await getRound(id);

  if (!round) notFound();

  return (
    <AppShell profile={profile}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">Edit round</h1>
            <Badge className={statusTone(round.status)}>
              {formatStatus(round.status)}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted">{round.title}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DeleteRoundForm roundId={round.id} roundTitle={round.title} />
          <LinkButton href="/admin" variant="secondary">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Admin
          </LinkButton>
        </div>
      </div>

      <RoundForm round={round} />
    </AppShell>
  );
}
