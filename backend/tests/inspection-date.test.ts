import { describe, expect, it } from "vitest";
import { savedInspectionDate, serviceDate } from "../src/modules/assignments/inspection-date.js";
import { createAssignmentReads } from "../src/modules/assignments/assignments.read.repository.js";
import { queryDatabase } from "./query-db.helpers.js";
import { makePrincipal } from "./requests.helpers.js";

describe("date-only inspection compatibility", () => {
  it("uses the stored date directly and derives old appointments in their original timezone", () => {
    expect(
      savedInspectionDate({ inspectionDate: "2026-11-03", startsAt: null, timezone: null }),
    ).toBe("2026-11-03");
    expect(
      savedInspectionDate({
        inspectionDate: null,
        startsAt: new Date("2026-11-04T03:00:00Z"),
        timezone: "America/Chicago",
      }),
    ).toBe("2026-11-03");
    expect(
      savedInspectionDate({
        inspectionDate: null,
        startsAt: new Date("2026-11-04T03:00:00Z"),
        timezone: "Asia/Kathmandu",
      }),
    ).toBe("2026-11-04");
  });
  it("uses the service area's date around midnight and daylight saving changes", () => {
    expect(serviceDate(new Date("2026-11-04T03:00:00Z"))).toBe("2026-11-03");
    expect(serviceDate(new Date("2026-03-08T05:30:00Z"))).toBe("2026-03-07");
    expect(serviceDate(new Date("2026-03-08T08:30:00Z"))).toBe("2026-03-08");
  });
  it("loads both old and date-only visits with inclusive filters and a date-only response", async () => {
    const principal = makePrincipal("staff"),
      q = queryDatabase([
        {
          match: /from "service_appointments"/,
          rows: [
            [
              "visit",
              "assignment",
              "active",
              "request",
              "1",
              "San Antonio",
              "Technician",
              "2026-11-03",
              "scheduled",
              1,
              3,
            ],
          ],
        },
      ]);
    const result = await createAssignmentReads(q.db).appointments(principal, {
      from: "2026-11-03",
      to: "2026-11-03",
      page: 1,
      limit: 20,
    });
    expect(result.appointments[0]).toMatchObject({
      inspectionDate: "2026-11-03",
      reference: "AV-000001",
    });
    expect(result.appointments[0]).not.toHaveProperty("startsAt");
    expect(result.appointments[0]).not.toHaveProperty("endsAt");
    const query = q.queries[0];
    expect(query.text).toContain(
      'coalesce("service_appointments"."inspection_date", ("service_appointments"."starts_at" at time zone "service_appointments"."timezone")::date)',
    );
    expect(query.text).toContain(">=");
    expect(query.text).toContain("<=");
    expect(query.params.filter((param) => param === "2026-11-03")).toHaveLength(2);
  });
});
