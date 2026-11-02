import { Field } from "@/shared/ui/Form";
import { Checkbox, Input } from "@/shared/ui/Controls";
import { useStageName } from "@/domain/company/naming";
import { Card, Label } from "@/shared/ui/Card";
import { SecHead } from "@/shared/ui/PageHead";
import { Seg } from "@/shared/ui/Tabs";
import {
  setSlaClock,
  setPause,
  useClock,
} from "@/domain/assignment/turnaround";
import { useSession } from "@/domain/auth/SessionProvider";
import { useRefusal } from "@/shared/hooks/useRefusal";
import { Fault } from "@/shared/ui/Fault";
import { Inline, Note } from "@/shared/ui/Layout";
import { Holidays } from "@/features/configure/company/Holidays";
import { slaRefusal, useSlaBook } from "@/domain/sla/slaBook";
import { useSlaWrites, useSlaWritesPending } from "@/domain/sla/useSlaServer";
import { modeFrom, runFrom, toBps, WEEKDAYS } from "@/domain/sla/sla.map";
import { bookRefusal, useBook } from "@/domain/clients/clientBook";
import { useBookWrites, useBookWritesPending } from "@/domain/clients/useBookServer";

export function ClockRuns() {
  const { me } = useSession();
  const [fault, refuse] = useRefusal();
  const clock = useClock();
  const stageName = useStageName();
  const sla = useSlaBook();
  const writes = useSlaWrites();
  const settings = sla.server ? sla.settings : null;
  const book = useBook();
  const bookWrites = useBookWrites();
  const slaPending = useSlaWritesPending();
  const bookPending = useBookWritesPending();
  const serverPause = book.server
    ? Object.values(book.statusDetail)
        .filter((s) => s.kind !== "terminal")
        .map((s) => ({ id: s.id, name: s.name, on: s.pauses_clock }))
    : null;
  const pauseUnreadable = (book.server || settings !== null) && !(serverPause && serverPause.length > 0);
  const pauseRows: { key: string; name: string; on: boolean }[] = serverPause
    ? serverPause.map((s) => ({ key: s.id, name: s.name, on: s.on }))
    : settings
      ? []
      : Object.entries(clock.pause).map(([k, v]) => ({ key: k, name: k, on: v }));
  const togglePause = async (key: string, on: boolean) => {
    const row = serverPause?.find((s) => s.id === key);
    if (!row) return refuse(setPause(me, key, on));
    refuse(
      bookRefusal("manageWorkflow", "settings.workflow.manage", "Changing which statuses pause the clock") ??
        (await bookWrites.saveStatus(row.id, { pauses_clock: on })),
    );
  };
  const mayManage = () =>
    slaRefusal(
      "manage",
      "settings.workflow.manage",
      "Changing how the clock runs",
    );
  const save = async (body: Parameters<typeof writes.change>[0]) =>
    refuse(mayManage() ?? (await writes.change(body)));
  const saveDay = async (day: number, on: boolean) =>
    refuse(mayManage() ?? (await writes.setWeekday(day, on)));
  const paused = pauseRows.filter((r) => r.on).length;

  const field = (
    key: "start" | "run" | "tz",
    label: string,
    opts: [string, string][],
    hint: string,
  ) => (
    <Field
      label={label}
      as="group"
      hint={
        settings && key !== "run"
          ? `${hint} The server does not store this yet, so it stays as shown.`
          : hint
      }
    >
      <fieldset
        disabled={settings !== null && key !== "run"}
        className="m-0 min-w-0 border-0 p-0"
      >
        <Seg
          field
          options={opts}
          value={settings && key === "run" ? runFrom(settings.clock_mode) : clock[key]}
          onChange={(v) =>
            settings
              ? key === "run"
                ? void save({ clock_mode: modeFrom(v) })
                : undefined
              : refuse(setSlaClock(me, key, v))
          }
        />
      </fieldset>
    </Field>
  );

  return (
    <>
      <Fault text={fault} />
      <SecHead sub="Where due dates come from. Change a number here and every new order moves with it." />

      <div className="two">
        <Card padded>
          <Label>How the clock runs</Label>
          <div className="grid gap-3.5">
            {field(
              "start",
              "Clock starts",
              [
                ["email", "When the email arrives"],
                ["created", "When the order is created"],
              ],
              clock.start === "email"
                ? "Starting at arrival is stricter and matches what the client experienced."
                : "Starting at creation forgives the gap between the email landing and someone opening it — and hides it from your own reporting.",
            )}
            {field(
              "run",
              "Runs",
              [
                ["247", "24/7 including weekends"],
                ["biz", "Business hours only"],
              ],
              (settings ? runFrom(settings.clock_mode) : clock.run) === "247"
                ? "You advertise weekend work, so the clock should not stop on Saturday."
                : "A Friday 4pm order now waits out the weekend: a 4-hour job lands Monday at noon. Check that is what you sell.",
            )}
            {field(
              "tz",
              "Deadline stated in",
              [
                ["ET", "Eastern (client)"],
                ["IST", "IST (team)"],
              ],
              clock.tz === "ET"
                ? "Both are shown everywhere; this picks which one is the promise."
                : "The team reads its own clock, but the client’s breach is judged in theirs. Stating it in IST invites an argument you will lose.",
            )}
          </div>
          {settings ? (
            <fieldset disabled={slaPending} className="m-0 mt-4 grid min-w-0 gap-3.5 border-0 p-0">
              {settings.clock_mode === "business_hours" ? (
                <>
                  <Field
                    label="Business day"
                    as="group"
                    hint={`Times are in ${settings.zone}.`}
                  >
                    <Inline gap={8}>
                      <Input
                        field
                        type="time"
                        label="Business day starts"
                        defaultValue={settings.business_start}
                        key={`s-${settings.business_start}`}
                        onBlur={(e) =>
                          e.target.value &&
                          e.target.value !== settings.business_start &&
                          void save({ business_start: e.target.value })
                        }
                      />
                      <span className="gr text-small">to</span>
                      <Input
                        field
                        type="time"
                        label="Business day ends"
                        defaultValue={settings.business_end}
                        key={`e-${settings.business_end}`}
                        onBlur={(e) =>
                          e.target.value &&
                          e.target.value !== settings.business_end &&
                          void save({ business_end: e.target.value })
                        }
                      />
                    </Inline>
                  </Field>
                  <Field
                    label="Working days"
                    as="group"
                    hint="The clock stops outside these days."
                  >
                    <Inline gap={10} wrap>
                      {WEEKDAYS.map(([d, text]) => (
                        <Field
                          key={d}
                          layout="wrap"
                          label={text}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <Checkbox
                            field
                            checked={settings.business_weekdays.includes(d)}
                            onChange={(e) =>
                              void saveDay(d, e.target.checked)
                            }
                          />
                        </Field>
                      ))}
                    </Inline>
                  </Field>
                </>
              ) : null}
              <Field
                label="Buffer held back at the end"
                hint="A share of every promise kept in reserve before the client deadline."
              >
                <Inline gap={9}>
                  <Input
                    field
                    mono
                    type="number"
                    min={0}
                    max={50}
                    style={{ width: 80 }}
                    defaultValue={settings.buffer_bps / 100}
                    key={`b-${settings.buffer_bps}`}
                    onBlur={(e) => {
                      const n = parseFloat(e.target.value);
                      if (!Number.isFinite(n) || n < 0 || n > 50)
                        return refuse("The buffer is a number from 0 to 50.");
                      if (toBps(n) !== settings.buffer_bps)
                        void save({ buffer_bps: toBps(n) });
                    }}
                  />
                  <span className="gr text-small">%</span>
                </Inline>
              </Field>
              <Field
                label="At-risk threshold"
                hint="An order is flagged at risk once this share of its time has gone."
              >
                <Inline gap={9}>
                  <Input
                    field
                    mono
                    type="number"
                    min={1}
                    max={100}
                    style={{ width: 80 }}
                    defaultValue={settings.at_risk_bps / 100}
                    key={`a-${settings.at_risk_bps}`}
                    onBlur={(e) => {
                      const n = parseFloat(e.target.value);
                      if (!Number.isFinite(n) || n < 1 || n > 100)
                        return refuse(
                          "The at-risk threshold is a number from 1 to 100.",
                        );
                      if (toBps(n) !== settings.at_risk_bps)
                        void save({ at_risk_bps: toBps(n) });
                    }}
                  />
                  <span className="gr text-small">%</span>
                </Inline>
              </Field>
            </fieldset>
          ) : null}
          <Note top={12}>
            {settings?.clock_mode === "business_hours" ||
            (!settings && clock.run === "biz")
              ? "In business hours mode deadlines skip nights, weekends and US client holidays. India staff holidays never move a deadline."
              : "In 24/7 mode the clock never stops. Switch to business hours and deadlines skip nights, weekends and US client holidays, while India staff holidays still never move a deadline."}
          </Note>
        </Card>

        <Card padded>
          <Label>Pause the clock while waiting on the client</Label>
          {settings && !pauseUnreadable ? (
            <Note margin="0 0 10px">
              Each status keeps its own setting. A change here applies to the
              next move into or out of that status.
            </Note>
          ) : null}
          {pauseUnreadable ? (
            <Note margin="0 0 10px">
              {book.caps.viewWorkflow
                ? "The statuses could not be read from the server, so which of them pause the clock is not shown and cannot be changed. Reload to try again."
                : "Your account cannot view workflow settings on the server, so which statuses pause the clock is not shown."}
            </Note>
          ) : null}
          <fieldset
            disabled={bookPending || (serverPause !== null && !book.caps.manageWorkflow) || pauseUnreadable}
            className="m-0 min-w-0 border-0 p-0"
          >
            <div className="grid gap-2">
              {pauseRows.map(({ key: k, name, on: v }) => (
                <Field
                  key={k}
                  layout="wrap"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    fontSize: "var(--t-body)",
                    padding: "9px 12px",
                    border: "1px solid var(--hair)",
                    borderRadius: "var(--r-md)",
                    background: v ? "var(--tint)" : "var(--card)",
                  }}
                  label={
                    <>
                      {" "}
                      <b>{name}</b>
                      <span className="gr ml-auto text-label">
                        {v
                          ? "time here is not counted"
                          : "counts against the SLA"}
                      </span>
                    </>
                  }
                >
                  <Checkbox
                    field
                    checked={v}
                    onChange={(e) => void togglePause(k, e.target.checked)}
                  />
                </Field>
              ))}
            </div>
          </fieldset>
          <Note top={12}>
            A paused order still shows on the board — it just stops burning the
            promise.{" "}
            {paused === 0 && !pauseUnreadable ? (
              <b className="warn">
                Nothing is paused, so time spent waiting on the client counts
                against you.
              </b>
            ) : null}
          </Note>
        </Card>
      </div>

      <Holidays />

      <Card padded top={18}>
        <Label>What this produces</Label>
        <div className="rows">
          {[
            [
              "A due date on every order",
              "Computed at creation from client, product and arrival time — never typed by hand",
            ],
            [
              "Past due and due-within-4h counts",
              "On the dashboard and in the sidebar badge",
            ],
            [
              "Age in stage",
              `So an order sitting 11 hours in ${stageName("Doc Req")} is visible before it is late`,
            ],
            [
              "On-time reporting that means something",
              "Measured against a promise, not a feeling",
            ],
          ].map(([t, d]) => (
            <div className="rw" key={t}>
              <span className="ok">✓</span>
              <span>
                <b>{t}</b>
                <div className="sd">{d}</div>
              </span>
              <span />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
