import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { EmailEventType, Round } from "@/lib/domain";
import { formatDateTime } from "@/lib/domain";

export function RoundLifecycleEmail({
  appUrl,
  round,
  type,
  recipientName,
}: {
  appUrl: string;
  round: Round;
  type: EmailEventType;
  recipientName: string;
}) {
  const subject = notificationSubject(type, round);

  return (
    <Html>
      <Head />
      <Preview>{subject}</Preview>
      <Body
        style={{
          backgroundColor: "#f7edda",
          color: "#151419",
          fontFamily: "Arial, sans-serif",
          margin: 0,
        }}
      >
        <Container
          style={{
            margin: "0 auto",
            maxWidth: "560px",
            padding: "36px 20px",
          }}
        >
          <Text
            style={{
              color: "#1f908a",
              fontSize: "13px",
              fontWeight: 700,
              margin: "0 0 12px",
            }}
          >
            Mixtape Club
          </Text>
          <Section
            style={{
              backgroundColor: "#fffaf0",
              border: "1px solid #dfd0bd",
              borderRadius: "8px",
              padding: "28px",
            }}
          >
            <Text
              style={{
                color: "#70665d",
                fontSize: "12px",
                fontWeight: 700,
                margin: "0 0 8px",
                textTransform: "uppercase",
              }}
            >
              {round.title}
            </Text>
            <Heading
              style={{
                color: "#151419",
                fontSize: "30px",
                lineHeight: "34px",
                margin: "0 0 18px",
              }}
            >
              {subject}
            </Heading>
            <Text
              style={{
                color: "#3d352f",
                fontSize: "16px",
                lineHeight: "24px",
                margin: "0 0 12px",
              }}
            >
              Hi {recipientName},
            </Text>
            <Text
              style={{
                color: "#3d352f",
                fontSize: "16px",
                lineHeight: "24px",
                margin: "0 0 20px",
              }}
            >
              {notificationBody(type, round)}
            </Text>
            <Section
              style={{
                backgroundColor: "#f7edda",
                border: "1px solid #dfd0bd",
                borderRadius: "6px",
                margin: "0 0 22px",
                padding: "14px 16px",
              }}
            >
              <Text style={{ color: "#70665d", fontSize: "14px", margin: "0 0 6px" }}>
                Submission deadline:{" "}
                <strong style={{ color: "#151419" }}>
                  {formatDateTime(round.submission_closes_at)}
                </strong>
              </Text>
              <Text style={{ color: "#70665d", fontSize: "14px", margin: 0 }}>
                Voting deadline:{" "}
                <strong style={{ color: "#151419" }}>
                  {formatDateTime(round.voting_closes_at)}
                </strong>
              </Text>
            </Section>
            <Link
              href={`${appUrl}/rounds/${round.id}`}
              style={{
                backgroundColor: "#df5f4f",
                borderRadius: "6px",
                color: "#ffffff",
                display: "inline-block",
                fontSize: "14px",
                fontWeight: 700,
                padding: "12px 16px",
                textDecoration: "none",
              }}
            >
              Open round
            </Link>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function notificationSubject(type: EmailEventType, round: Round) {
  return {
    round_opened: `${round.title} is open for submissions`,
    submission_deadline_reminder: `${round.title} submission deadline is soon`,
    voting_opened: `${round.title} is ready for voting`,
    voting_deadline_reminder: `${round.title} voting deadline is soon`,
    results_revealed: `${round.title} results are revealed`,
  }[type];
}

function notificationBody(type: EmailEventType, round: Round) {
  return {
    round_opened: `The new theme is "${round.prompt}"`,
    submission_deadline_reminder: "Last call for tracks before the playlist is locked.",
    voting_opened: "The playlist is ready. Listen through and place your points.",
    voting_deadline_reminder: "Finish or adjust your ballot before voting closes.",
    results_revealed: "The scoreboard is live, including submitters and individual ballots.",
  }[type];
}
