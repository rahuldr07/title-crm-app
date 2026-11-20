import { useSearch } from "@tanstack/react-router";
import { useGo } from "@/shared/hooks/useGo";
import { TabPanel, Tabs } from "@/shared/ui/Tabs";
import { useSlaBook } from "@/domain/sla/slaBook";
import { Note } from "@/shared/ui/Layout";
import { RequireCap } from "@/shared/ui/RequireCap";
import { SettingsSection } from "@/shared/ui/SettingsLayout";
import { ClientPromise } from "./ClientPromise";
import { ClockRuns } from "./ClockRuns";
import { StageBudgets } from "./StageBudgets";
import { useTurnaroundDraft } from "./useTurnaroundDraft";
import { DraftBar } from "@/shared/ui/DraftBar";

const PARTS = ["Promises", "Stage budgets", "Clock"] as const;
type Part = (typeof PARTS)[number];
const OLD: Record<string, Part> = {
  "Client promise": "Promises",
  "How the clock runs": "Clock",
};
const partOf = (sub: unknown): Part =>
  typeof sub === "string"
    ? (OLD[sub] ?? PARTS.find((p) => p === sub) ?? "Promises")
    : "Promises";

function Turnaround() {
  const { sub } = useSearch({ strict: false });
  const go = useGo();
  const part = partOf(sub);
  const pick = (next: Part) =>
    go({
      to: "/settings/$section",
      params: { section: "turnaround" },
      search: next === "Promises" ? {} : { sub: next },
      replace: true,
    });
  const sla = useSlaBook();
  const draft = useTurnaroundDraft();
  const locked = sla.server && !sla.settings;
  const unread = locked ? (
    <Note margin={0}>
      {sla.caps.view
        ? "These settings could not be read from the server, so they are seed values and locked. Reload to try again."
        : "Your account cannot view workflow settings on the server, so these are seed values and locked."}
    </Note>
  ) : null;

  return (
    <>
      <Tabs id="sla" tabs={[...PARTS]} value={part} onChange={pick} />
      <TabPanel id="sla" index={PARTS.indexOf(part)}>
        {part === "Promises" ? (
          <ClientPromise id="set-promise" draft={draft} />
        ) : null}
        {part === "Stage budgets" ? (
          <SettingsSection
            id="set-budgets"
            title="Stage budgets"
            sub="The share of the promise each stage may use. An order that goes over its share is flagged for the lead."
          >
            {unread}
            {sla.server && sla.settings && sla.unread.includes("holidays") ? (
              <Note margin={0}>
                The holidays could not be read from the server, so they are not
                shown. Reload to try again.
              </Note>
            ) : null}
            {sla.server && sla.settings && sla.tierSplits ? (
              <Note margin={0}>
                {sla.tierSplits} split{sla.tierSplits === 1 ? "" : "s"} by tier
                (priority or rush) exist on the server. They are applied to
                orders but not editable here yet.
              </Note>
            ) : null}
            <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
              <StageBudgets draft={draft} />
            </fieldset>
          </SettingsSection>
        ) : null}
        {part === "Clock" ? (
          <SettingsSection
            id="set-clock"
            title="How the clock runs"
            sub="When the clock starts, when it runs and when it pauses."
          >
            {unread}
            <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
              <ClockRuns />
            </fieldset>
          </SettingsSection>
        ) : null}
      </TabPanel>
      <DraftBar drafts={[draft.handle]} busy={draft.saving} />
    </>
  );
}

export default function TurnaroundSection() {
  return (
    <RequireCap cap="people">
      <Turnaround />
    </RequireCap>
  );
}
