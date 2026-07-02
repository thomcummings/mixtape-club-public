import { describe, expect, it } from "vitest";
import {
  automaticNextStatus,
  deriveDisplayStatus,
  eligibleVoterIds,
  haveAllEligibleMembersVoted,
  haveAllMembersSubmitted,
} from "./round-logic";

const baseRound = {
  status: "submissions_open" as const,
  submission_closes_at: "2026-01-10T00:00:00.000Z",
  voting_closes_at: "2026-01-20T00:00:00.000Z",
};

const before = new Date("2026-01-05T00:00:00.000Z");
const afterSubmission = new Date("2026-01-11T00:00:00.000Z");
const afterVoting = new Date("2026-01-21T00:00:00.000Z");

describe("haveAllMembersSubmitted", () => {
  it("is false when there are no members", () => {
    expect(haveAllMembersSubmitted([], [], 2)).toBe(false);
  });

  it("is true only when every member meets the per-member limit", () => {
    const members = ["a", "b"];
    expect(haveAllMembersSubmitted(members, ["a", "a", "b"], 2)).toBe(false);
    expect(haveAllMembersSubmitted(members, ["a", "a", "b", "b"], 2)).toBe(true);
  });

  it("ignores extra submissions beyond the limit", () => {
    expect(haveAllMembersSubmitted(["a"], ["a", "a", "a"], 2)).toBe(true);
  });
});

describe("eligibleVoterIds", () => {
  it("excludes a sole submitter (nobody else to vote for)", () => {
    expect(eligibleVoterIds(["a"], ["a"])).toEqual([]);
  });

  it("includes other members but not the sole submitter themselves", () => {
    // Only "a" has submitted, so "a" has nothing else to vote for, while "b"
    // and "c" can both vote for "a".
    expect(eligibleVoterIds(["a", "b", "c"], ["a"]).sort()).toEqual(["b", "c"]);
  });
});

describe("haveAllEligibleMembersVoted", () => {
  it("is false when no members exist", () => {
    expect(haveAllEligibleMembersVoted([], [], [])).toBe(false);
  });

  it("is false when nobody is eligible to vote yet", () => {
    expect(haveAllEligibleMembersVoted(["a"], ["a"], [])).toBe(false);
  });

  it("is false until every eligible voter has voted", () => {
    const members = ["a", "b"];
    const submitters = ["a", "b"];
    expect(haveAllEligibleMembersVoted(members, submitters, ["a"])).toBe(false);
    expect(haveAllEligibleMembersVoted(members, submitters, ["a", "b"])).toBe(
      true,
    );
  });
});

describe("automaticNextStatus", () => {
  it("opens voting once the submission deadline passes", () => {
    expect(
      automaticNextStatus(baseRound, {
        now: afterSubmission,
        allSubmitted: false,
        allVoted: false,
      }),
    ).toBe("listening_voting");
  });

  it("opens voting early once everyone has submitted", () => {
    expect(
      automaticNextStatus(baseRound, {
        now: before,
        allSubmitted: true,
        allVoted: false,
      }),
    ).toBe("listening_voting");
  });

  it("stays in submissions while open and incomplete", () => {
    expect(
      automaticNextStatus(baseRound, {
        now: before,
        allSubmitted: false,
        allVoted: false,
      }),
    ).toBe("submissions_open");
  });

  it("reveals once the voting deadline passes", () => {
    expect(
      automaticNextStatus(
        { ...baseRound, status: "listening_voting" },
        { now: afterVoting, allSubmitted: false, allVoted: false },
      ),
    ).toBe("revealed");
  });

  it("reveals early once everyone has voted", () => {
    expect(
      automaticNextStatus(
        { ...baseRound, status: "listening_voting" },
        { now: before, allSubmitted: false, allVoted: true },
      ),
    ).toBe("revealed");
  });

  it("leaves non-advancing statuses untouched", () => {
    expect(
      automaticNextStatus(
        { ...baseRound, status: "revealed" },
        { now: afterVoting, allSubmitted: true, allVoted: true },
      ),
    ).toBe("revealed");
  });
});

describe("deriveDisplayStatus", () => {
  it("keeps an open round open before its deadline", () => {
    expect(deriveDisplayStatus(baseRound, before)).toBe("submissions_open");
  });

  it("shows voting once the submission deadline passes", () => {
    expect(deriveDisplayStatus(baseRound, afterSubmission)).toBe(
      "listening_voting",
    );
  });

  it("chains straight to revealed when both deadlines have passed", () => {
    // A submissions_open round whose voting deadline has also elapsed (e.g. an
    // abandoned round nobody acted on) should display as fully revealed.
    expect(deriveDisplayStatus(baseRound, afterVoting)).toBe("revealed");
  });

  it("reveals a voting round once its deadline passes", () => {
    expect(
      deriveDisplayStatus(
        { ...baseRound, status: "listening_voting" },
        afterVoting,
      ),
    ).toBe("revealed");
  });

  it("does not auto-advance queued or draft rounds", () => {
    expect(deriveDisplayStatus({ ...baseRound, status: "queued" }, afterVoting)).toBe(
      "queued",
    );
    expect(deriveDisplayStatus({ ...baseRound, status: "draft" }, afterVoting)).toBe(
      "draft",
    );
  });
});
