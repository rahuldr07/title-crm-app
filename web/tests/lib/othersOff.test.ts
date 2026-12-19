import { describe, expect, it } from "vitest";
import type { Leave } from "@/data/types";
import { monthsBetween, othersOff } from "@/shared/editors/requests/othersOff";

const leave = (
  id: string,
  who: string,
  from: string,
  to: string,
  st: Leave["st"],
): Leave => ({
  id,
  who,
  type: "casual",
  from: new Date(`${from}T00:00:00`),
  to: new Date(`${to}T00:00:00`),
  days: 1,
  st,
  reason: "",
  by: null,
  at: null,
});

const book = [
  leave("a", "me", "2026-12-03", "2026-12-03", "approved"),
  leave("b", "near", "2026-12-04", "2026-12-05", "approved"),
  leave("c", "near", "2026-12-10", "2026-12-10", "pending"),
  leave("d", "far", "2026-12-11", "2026-12-11", "approved"),
  leave("e", "near", "2026-12-12", "2026-12-12", "rejected"),
];

describe("othersOff", () => {
  it("leaves out the person asking and leave that was turned down", () => {
    const { list } = othersOff(book, "me", new Date(2026, 11, 1));
    expect(list.map((l) => l.id)).toEqual(["b", "c", "d"]);
  });

  it("shows only the leave the caller may see", () => {
    const seen = (l: Leave) => l.st === "approved" && l.who === "near";
    const { list, days } = othersOff(book, "me", new Date(2026, 11, 1), seen);
    expect(list.map((l) => l.id)).toEqual(["b"]);
    expect(
      days.filter((d) => d && d.off.length > 0).map((d) => d?.day),
    ).toEqual([4, 5]);
  });
});

describe("monthsBetween", () => {
  it("covers every month a request runs into, three at most", () => {
    expect(
      monthsBetween(new Date(2026, 11, 28), new Date(2027, 0, 3)).map((m) =>
        m.getMonth(),
      ),
    ).toEqual([11, 0]);
    expect(
      monthsBetween(new Date(2026, 0, 5), new Date(2026, 6, 1)),
    ).toHaveLength(3);
  });
});
