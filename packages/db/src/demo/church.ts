// Sample data of the Church demo, Corex Community Church: 486 members in families and nine
// departments, a year of services, counted offerings, pledges, expenses, follow-up, events,
// messages and certificates. Visitors open the page of one member, Grace Toe, through the
// demo layer (church-demo/0001_visitors).
import { randomBytes, randomUUID } from "node:crypto";
import { DEMOS } from "@corex/core/demo";
import { address, firstName, person, phone, type Sex } from "./people.ts";
import type { Random } from "./random.ts";
import { addDays, day, insert, type Row, type SeedContext, userId } from "./seed.ts";

const ACTIVE = 486;
/** Of everybody who ever joined, these left or died. */
const GONE = 20;
/** Grace Toe: her number is printed on the approved screens and used by `demo_member`. */
const GRACE = 214;
const GRACE_JOINED = "2019-04-07";
const SUNDAYS = 52;
const CODE = [..."23456789ABCDEFGHJKLMNPQRSTUVWXYZ"];
const PASTOR = "Pastor Emmanuel Sumo";

type Currency = "USD" | "LRD";

type Member = {
  id: string;
  number: number;
  first: string;
  last: string;
  sex: Sex;
  joined: string;
  family: string | null;
  phone: string | null;
  silent: boolean;
  status: "active" | "left" | "deceased";
  source: "added" | "import" | "guest";
  /** How often they come, from 0 to 1. */
  comes: number;
  /** First main service they no longer came to. */
  stopped: string | null;
  excuse: { reason: string; note: string | null; from: string } | null;
};

const name = (m: Member) => `${m.first} ${m.last}`;
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const pad = (n: number, size = 2) => String(n).padStart(size, "0");
/** A moment on a day, some minutes after `from` ("08:20"). */
function at(random: Random, date: string, from: string, minutes: number): string {
  const [h = 0, m = 0] = from.split(":").map(Number);
  const total = h * 60 + m + random.int(0, minutes);
  return `${date}T${pad(Math.floor(total / 60))}:${pad(total % 60)}:${pad(random.int(0, 59))}Z`;
}

/** Name, when it meets, members, and the parts people have in it. */
const DEPARTMENTS: [string, string, number, string[]][] = [
  ["Choir", "Thursdays, 5:00 pm", 34, ["Singer"]],
  ["Ushers", "Sundays, 8:00 am", 28, []],
  ["Deacons", "First Saturday, 10:00 am", 12, []],
  ["Evangelism", "Saturdays, 3:00 pm", 26, ["Team leader", "Visits", "Prayer"]],
  ["Youth", "Fridays, 5:00 pm", 71, []],
  ["Women", "Second Saturday, 2:00 pm", 124, []],
  ["Men", "Third Saturday, 4:00 pm", 83, []],
  ["Sunday school", "Sundays, 8:00 am", 17, ["Teacher", "Helper"]],
  ["Media", "Sundays, 8:00 am", 9, ["Sound", "Projector", "Camera"]],
];

const VISIT_NOTES = [
  "Prayed with the family. They want us to come again.",
  "Not at home. The neighbour says they are back on Friday.",
  "Has many questions about baptism. Gave the first lesson.",
  "Lost a brother last month. Please keep them in prayer.",
  "Works on Sundays, so only the Wednesday service is possible.",
  "Two children who would like to join the Sunday school.",
  "Happy that we came. Promised to come on Sunday.",
];
const CALL_NOTES = [
  "Did not answer. Will try again in the evening.",
  "Spoke for ten minutes. Would like a visit.",
  "Travelling until next week.",
  "Thanked us for the call. Coming on Sunday with a friend.",
];
const OUTREACH = [
  "Market outreach, Red Light",
  "Hospital visit",
  "House visits, ELWA Junction",
  "Youth football day",
  "Open-air service, Duport Road",
];

/** What it is for, detail, department, currency, lowest and highest amount in full units. */
const SPENDING: [string, string | null, string | null, Currency, number, number][] = [
  ["Generator fuel", null, null, "LRD", 8_000, 21_000],
  ["Electricity", "LEC prepaid", null, "USD", 25, 60],
  ["Drinking water", "Sachet water for Sunday", "Ushers", "LRD", 2_000, 4_500],
  ["Cleaning", "Soap, brooms and one cleaner", null, "LRD", 4_000, 9_000],
  ["Transport for visits", null, "Evangelism", "LRD", 3_000, 8_500],
  ["Printing", "Programs and forms", null, "USD", 15, 45],
  ["Help for a family", "Agreed with the deacons", "Deacons", "USD", 50, 150],
  ["Microphone batteries", null, "Media", "USD", 8, 20],
  ["Sunday school books", null, "Sunday school", "USD", 20, 70],
  ["Choir robes repair", null, "Choir", "USD", 30, 90],
];

export async function seedChurch(ctx: SeedContext): Promise<void> {
  const { tx, schema: s, random } = ctx;
  const today = day();
  const org = DEMOS.church.orgName;
  const staff = (slug: string) => userId(ctx, slug);
  const [pastor, secretary, treasurer] = [staff("pastor"), staff("secretary"), staff("treasurer")];
  const branch = randomUUID();

  await insert(ctx, "settings", [
    {
      org_name: org,
      address: "ELWA Junction, Paynesville",
      phone: "+231 770 000 300",
      email: "office@church.demo.corex.test",
      base_currency: "USD",
    },
  ]);
  await insert(ctx, "plan", [{ max_branches: 1 }]);
  // The Sunday service comes with the branch.
  await insert(ctx, "branches", [
    { id: branch, name: "Main church", address: "ELWA Junction, Paynesville", is_main: true },
  ]);
  await insert(
    ctx,
    "staff_branches",
    Object.values(ctx.users).map((user_id) => ({ user_id, branch_id: branch })),
  );
  const types = { Tithes: "", Offering: "", Thanksgiving: "", "Building fund": "" };
  type Kind = keyof typeof types;
  for (const kind of Object.keys(types) as Kind[]) types[kind] = randomUUID();
  await insert(
    ctx,
    "giving_types",
    Object.entries(types).map(([kind, id], i) => ({ id, name: kind, position: i + 1 })),
  );

  // Services ---------------------------------------------------------------------------
  // Today's service has not begun, so the last Sunday is always a day before today.
  const lastSunday = addDays(today, -(weekday(today) || 7));
  const sundays = Array.from({ length: SUNDAYS }, (_, i) =>
    addDays(lastSunday, -7 * (SUNDAYS - 1 - i)),
  );
  const lastWednesday = addDays(today, -((weekday(today) + 4) % 7 || 7));
  const wednesdays = Array.from({ length: SUNDAYS }, (_, i) =>
    addDays(lastWednesday, -7 * (SUNDAYS - 1 - i)),
  );
  const [sundayTime] = await tx.unsafe<{ id: string }[]>(`select id from ${s}.service_times`);
  if (!sundayTime) throw new Error("The branch has no Sunday service.");
  const study = randomUUID();
  await insert(ctx, "service_times", [
    {
      id: study,
      branch_id: branch,
      name: "Bible study",
      weekday: 3,
      starts_at: "18:00",
      is_main: false,
    },
  ]);
  const service = (date: string, time: string | null, title: string, hour: string) => ({
    id: randomUUID(),
    branch_id: branch,
    service_time_id: time,
    name: title,
    service_date: date,
    starts_at: hour,
    is_main: time === sundayTime.id,
    created_by: secretary,
    created_at: `${addDays(date, -1)}T10:00:00Z`,
  });
  const mains = sundays.map((date) => service(date, sundayTime.id, "Sunday service", "09:00"));
  const studies = wednesdays.map((date) => service(date, study, "Bible study", "18:00"));
  // An usher finds a service on every day of the week.
  const extra = [today, addDays(today, 1)]
    .filter((date) => ![0, 3].includes(weekday(date)))
    .map((date) => service(date, null, "Prayer hour", "18:00"));
  await insert(ctx, "services", [...mains, ...studies, ...extra]);

  // People -----------------------------------------------------------------------------
  const names = new Set([
    "Grace Toe",
    "Daniel Toe",
    ...[...DEMOS.church.accounts, ...DEMOS.church.staff].map((a) => a.name),
  ]);
  const phones = new Set<string>();
  const newPhone = () => {
    for (;;) {
      const number = phone(random).replaceAll(" ", "");
      if (phones.has(number)) continue;
      phones.add(number);
      return number;
    }
  };
  const members: Member[] = [];
  const children: Row[] = [];
  const families: Row[] = [];
  const roles = new Map<string, string>();

  const add = (first: string, last: string, sex: Sex, joined: string): Member => {
    const recent = joined > day(-340);
    const member: Member = {
      id: randomUUID(),
      number: members.length + 1,
      first,
      last,
      sex,
      joined,
      family: null,
      phone: random.chance(0.93) ? newPhone() : null,
      silent: random.chance(0.03),
      status: "active",
      source: recent ? (random.chance(0.7) ? "guest" : "added") : "import",
      comes: random.weighted([
        [0.92, 44],
        [0.56, 32],
        [0.25, 24],
      ] as const),
      stopped: null,
      excuse: null,
    };
    members.push(member);
    return member;
  };
  const addPerson = (joined: string, last?: string, sex?: Sex): Member => {
    for (;;) {
      const p = person(random, last);
      if ((sex && p.sex !== sex) || names.has(`${p.firstName} ${p.lastName}`)) continue;
      names.add(`${p.firstName} ${p.lastName}`);
      return add(p.firstName, p.lastName, p.sex, joined);
    }
  };
  const marry = (husband: Member, wife: Member, kids: string[] | number) => {
    const family = randomUUID();
    families.push({ id: family, created_at: `${husband.joined}T12:00:00Z` });
    for (const [m, role] of [
      [husband, "husband"],
      [wife, "wife"],
    ] as const) {
      m.family = family;
      roles.set(m.id, role);
    }
    const list =
      typeof kids === "number"
        ? Array.from({ length: kids }, () => {
            const sex: Sex = random.chance(0.5) ? "female" : "male";
            return [firstName(random, sex), sex] as const;
          })
        : kids.map((k) => [k, "female"] as const);
    const used = new Set<string>();
    for (const [first, sex] of list) {
      if (used.has(first)) continue;
      used.add(first);
      children.push({
        family_id: family,
        name: `${first} ${husband.last}`,
        gender: sex,
        birth_date: day(-random.int(300, 16 * 365)),
        created_at: `${husband.joined}T12:00:00Z`,
      });
    }
  };

  // Numbers follow the day somebody joined.
  const total = ACTIVE + GONE;
  const between = (from: string, until: string, share: number) => {
    const span = (Date.parse(until) - Date.parse(from)) / 86_400_000;
    return addDays(from, Math.round(span * share));
  };
  const joinedOn = (number: number): string =>
    number < GRACE
      ? between("2009-02-01", "2019-03-31", (number / GRACE) ** 0.8)
      : between("2019-04-14", day(-2), ((number - GRACE) / (total - GRACE)) ** 0.85);
  while (members.length < total) {
    const number = members.length + 1;
    if (number === GRACE) {
      const grace = add("Grace", "Toe", "female", GRACE_JOINED);
      const daniel = add("Daniel", "Toe", "male", GRACE_JOINED);
      for (const m of [grace, daniel])
        Object.assign(m, { phone: m.phone ?? newPhone(), silent: false, comes: 0.94 });
      marry(daniel, grace, ["Blessing", "Princess"]);
      continue;
    }
    const couple = random.chance(0.26) && number + 1 !== GRACE && number + 1 <= total;
    const first = addPerson(joinedOn(number), undefined, couple ? "male" : undefined);
    if (couple) marry(first, addPerson(first.joined, first.last, "female"), random.int(0, 4));
  }
  const [grace, daniel] = [members[GRACE - 1], members[GRACE]];
  if (!grace || !daniel) throw new Error("Grace Toe is missing.");

  /** Members the story does not need elsewhere, in a random order. */
  const pool = random.shuffle(
    members.filter((m) => m !== grace && m !== daniel && m.joined < day(-400)),
  );
  const take = (n: number) => pool.splice(0, n);
  for (const [i, m] of take(GONE).entries())
    Object.assign(m, {
      status: i < 3 ? "deceased" : "left",
      stopped: sundays[random.int(4, SUNDAYS - 9)],
    });
  // Away for more than six weeks, without a reason anybody knows.
  for (const m of take(9))
    Object.assign(m, {
      stopped: sundays[SUNDAYS - random.int(7, 12)],
      comes: 0.94,
      phone: m.phone ?? newPhone(),
    });
  const reasons: [string, string | null, number][] = [
    ["abroad", "With family in Ghana", 95],
    ["abroad", "Working in Freetown", 140],
    ["sick", "Resting at home after an operation", 24],
    ["school", "University in Gbarnga", 88],
    ["school", null, 80],
    ["work", "Mine camp in Nimba, home in January", 66],
    ["family", "Looking after a parent in Buchanan", 52],
  ];
  for (const [i, m] of take(reasons.length).entries()) {
    const [reason, note, ago] = reasons[i] ?? ["other", null, 30];
    const from = day(-ago);
    Object.assign(m, { excuse: { reason, note, from }, stopped: from, comes: 0.94 });
  }

  await insert(ctx, "families", families);
  await insert(
    ctx,
    "members",
    members.map((m) => {
      // Two members have their birthday today, so there is somebody to greet.
      const birthday = m === members[GRACE + 40] || m === members[GRACE - 60];
      const age = random.int(17, 76);
      const birth = birthday
        ? `${Number(today.slice(0, 4)) - age}-${today.slice(5) === "02-29" ? "02-28" : today.slice(5)}`
        : addDays(today, -age * 365 - random.int(0, 364));
      return {
        id: m.id,
        branch_id: branch,
        number: `CCC-${pad(m.number, 4)}`,
        code: Array.from({ length: 12 }, () => random.pick(CODE)).join(""),
        first_name: m.first,
        last_name: m.last,
        gender: m.sex,
        birth_date: birthday || random.chance(0.86) ? birth : null,
        phone: birthday ? (m.phone ?? newPhone()) : m.phone,
        address: random.chance(0.8) ? address(random) : null,
        joined_on: m.joined,
        status: m.status,
        family_id: m.family,
        family_role: roles.get(m.id) ?? null,
        no_messages: birthday ? false : m.silent,
        source: m.source,
        created_by: secretary,
        created_at: `${m.joined}T12:00:00Z`,
      };
    }),
  );
  await tx.unsafe(`select setval('${s}.member_numbers', $1)`, [total]);
  await insert(ctx, "children", children);
  const past = random
    .shuffle(members.filter((m) => m.status === "active" && !m.excuse))
    .slice(0, 14)
    .map((m) => {
      const from = day(-random.int(40, 300));
      return {
        member_id: m.id,
        reason: random.pick(["sick", "work", "family", "abroad"]),
        note: null as string | null,
        from_date: from,
        until_date: addDays(from, random.int(7, 28)) as string | null,
        created_by: secretary,
        created_at: `${from}T12:00:00Z`,
      };
    });
  await insert(ctx, "excuses", [
    ...past,
    ...members.flatMap((m) =>
      m.excuse
        ? [
            {
              member_id: m.id,
              reason: m.excuse.reason,
              note: m.excuse.note,
              from_date: m.excuse.from,
              until_date: null,
              created_by: secretary,
              created_at: `${m.excuse.from}T12:00:00Z`,
            },
          ]
        : [],
    ),
  ]);
  const active = members.filter((m) => m.status === "active");

  // Departments ------------------------------------------------------------------------
  const departments = new Map<string, { id: string; members: Member[] }>();
  await insert(
    ctx,
    "departments",
    DEPARTMENTS.map(([title, meets]) => {
      const id = randomUUID();
      departments.set(title, { id, members: [] });
      return { id, branch_id: branch, name: title, meets, created_at: "2019-01-10T12:00:00Z" };
    }),
  );
  const department = (title: string) => {
    const found = departments.get(title);
    if (!found) throw new Error(`Department ${title} is missing.`);
    return found;
  };
  const there = active.filter((m) => !m.stopped && m.joined < day(-60));
  const belongs: Row[] = [];
  for (const [title, , size, parts] of DEPARTMENTS) {
    const fits = there.filter(
      (m) =>
        m !== grace &&
        (title === "Women" ? m.sex === "female" : title !== "Men" || m.sex === "male") &&
        // The choir can only sing when it is there.
        (title !== "Choir" || m.comes > 0.5),
    );
    const chosen = random.shuffle(fits).slice(0, title === "Choir" ? size - 1 : size);
    if (title === "Choir") chosen.unshift(grace);
    department(title).members = chosen;
    for (const m of chosen)
      belongs.push({
        department_id: department(title).id,
        member_id: m.id,
        part:
          m === grace
            ? "Alto"
            : parts.length > 0
              ? random.pick(
                  title === "Choir"
                    ? m.sex === "female"
                      ? ["Soprano", "Soprano", "Alto", "Alto", "Keyboard"]
                      : ["Tenor", "Tenor", "Bass", "Bass", "Keyboard", "Drums"]
                    : parts,
                )
              : null,
        created_at: `${addDays(m.joined, 30)}T12:00:00Z`,
      });
  }
  await insert(ctx, "department_members", belongs);
  await insert(
    ctx,
    "department_heads",
    [
      ["Choir", "head"],
      ["Evangelism", "head2"],
      ["Youth", "head3"],
    ].map(([title = "", slug = ""]) => ({
      department_id: department(title).id,
      user_id: staff(slug),
    })),
  );
  const meetings: Row[] = [];
  const meetingPeople: Row[] = [];
  for (const [title, dow, slug] of [
    ["Choir", 4, "head"],
    ["Youth", 5, "head3"],
  ] as const) {
    const last = addDays(today, -((weekday(today) - dow + 7) % 7 || 7));
    for (let i = 0; i < 16; i++) {
      const id = randomUUID();
      const held = addDays(last, -7 * i);
      meetings.push({
        id,
        department_id: department(title).id,
        held_on: held,
        created_by: staff(slug),
        created_at: `${held}T19:00:00Z`,
      });
      for (const m of department(title).members)
        if (random.chance(m.comes * 0.9)) meetingPeople.push({ meeting_id: id, member_id: m.id });
    }
  }
  await insert(ctx, "department_meetings", meetings);
  await insert(ctx, "department_attendance", meetingPeople);

  // Who came ---------------------------------------------------------------------------
  const ushers = [
    [staff("usher"), 5],
    [staff("usher2"), 3],
    [staff("usher3"), 3],
  ] as const;
  const attendance: Row[] = [];
  const checkIn = (id: string, m: Member, date: string, from: string) => {
    const when = at(random, date, from, 50);
    attendance.push({
      service_id: id,
      member_id: m.id,
      checked_in_at: when,
      method: random.chance(0.84) ? "scan" : "name",
      checked_in_by: random.weighted(ushers),
      created_at: when,
    });
  };
  /** The Sundays each member came, for their gifts. */
  const came = new Map<string, string[]>(members.map((m) => [m.id, []]));
  const busy = sundays.map(() => 0.88 + random.next() * 0.16);
  for (const m of members) {
    // Whoever comes seldom was still here in the last weeks, so only nine are away.
    const lately = SUNDAYS - random.int(1, 5);
    for (const [i, held] of mains.entries()) {
      const date = held.service_date;
      if (date < m.joined || (m.stopped && date >= m.stopped)) continue;
      const isLastBefore = m.stopped !== null && addDays(date, 7) >= m.stopped;
      const sure = m === grace || (i === lately && !m.stopped) || isLastBefore;
      const comes = i < SUNDAYS - 5 ? m.comes : Math.max(0, (m.comes - 0.2) / 0.8);
      if (!sure && !random.chance(comes * (busy[i] ?? 1))) continue;
      came.get(m.id)?.push(date);
      checkIn(held.id, m, date, "08:20");
    }
  }
  const students = random.shuffle(there.filter((m) => m.comes > 0.5)).slice(0, 110);
  for (const held of studies)
    for (const m of students)
      if (m.joined < held.service_date && random.chance(0.55))
        checkIn(held.id, m, held.service_date, "17:30");
  await insert(ctx, "attendance", attendance);

  // Guests, and following them up ----------------------------------------------------------
  const guests: Row[] = [];
  const contacts: Row[] = [];
  const notes: Row[] = [];
  const followers = [
    [staff("head2"), 6],
    [secretary, 2],
    [staff("head"), 3],
  ] as const;
  const newName = () => {
    for (;;) {
      const p = person(random);
      const full = `${p.firstName} ${p.lastName}`;
      if (names.has(full)) continue;
      names.add(full);
      return full;
    }
  };
  const note = (contact: string, by: string, date: string, kind: "call" | "visit") =>
    notes.push({
      id: randomUUID(),
      contact_id: contact,
      kind,
      body: random.pick(kind === "call" ? CALL_NOTES : VISIT_NOTES),
      happened_on: date,
      done_by: null,
      created_by: by,
      created_at: `${date}T18:00:00Z`,
    });
  const guest = (sunday: number, who: string, number: string | null, asks: boolean): Row => {
    const held = mains[sunday];
    if (!held) throw new Error("No such Sunday.");
    const when = at(random, held.service_date, "08:40", 45);
    const row: Row = {
      id: randomUUID(),
      service_id: held.id,
      name: who,
      phone: number,
      invited_by: null,
      invited_by_member: random.chance(0.6) ? random.pick(there).id : null,
      wants_visit: asks && random.chance(0.6),
      wants_prayer: asks && random.chance(0.4),
      wants_membership: asks && random.chance(0.3),
      came_at: when,
      created_by: random.weighted(ushers),
      created_at: when,
    };
    if (asks && !row.wants_visit && !row.wants_prayer) row.wants_visit = true;
    guests.push(row);
    return row;
  };
  const follow = (
    who: { name: string; phone: string | null; met: string; where: string | null; guest?: Row },
    end: Row,
    visits: number,
    by = random.weighted(followers),
  ) => {
    // The contact made from a guest has the guest's id, as in the app.
    const id = who.guest ? String(who.guest.id) : randomUUID();
    contacts.push({
      id,
      branch_id: branch,
      name: who.name,
      phone: who.phone,
      address: random.chance(0.5) ? address(random) : null,
      met_where: who.where,
      met_on: who.met,
      guest_id: who.guest ? id : null,
      department_id:
        by === staff("head2")
          ? department("Evangelism").id
          : by === staff("head")
            ? department("Choir").id
            : null,
      follower: by,
      next_step: null,
      next_on: null,
      member_id: null,
      reason: null,
      created_by: secretary,
      created_at: `${who.met}T14:00:00Z`,
      ...end,
    });
    const until = [String(end.stage_on), day(-1)].toSorted()[0] ?? who.met;
    const span = Math.max(1, (Date.parse(until) - Date.parse(who.met)) / 86_400_000);
    for (let i = 0; i < visits; i++) {
      const date = addDays(who.met, Math.round((span * (i + 1)) / (visits + 1)));
      note(id, by, date, i % 2 === 0 ? "call" : "visit");
    }
    const last = notes.at(-1);
    if (end.stage === "ready" && last) {
      last.kind = "visit";
      last.body = "Finished the new members' class. Ready for baptism.";
    }
  };
  // New members who came as guests first.
  for (const m of members) {
    if (m.source !== "guest") continue;
    const before = sundays.findLastIndex((d) => d <= addDays(m.joined, -random.int(18, 60)));
    if (before < 0) continue;
    const row = guest(before, name(m), m.phone, true);
    follow(
      { name: name(m), phone: m.phone, met: sundays[before] ?? m.joined, where: null, guest: row },
      { stage: "joined", stage_on: m.joined, member_id: m.id },
      random.int(2, 4),
    );
  }
  for (let i = 0; i < SUNDAYS; i++) {
    const many = i === SUNDAYS - 1 ? 24 : random.int(6, 17);
    const already = guests.filter((g) => g.service_id === mains[i]?.id).length;
    for (let n = already; n < many; n++) {
      const who = newName();
      const number = random.chance(0.7) ? newPhone() : null;
      const asks = i < SUNDAYS - 6 ? random.chance(0.05) : i === SUNDAYS - 1 && n < already + 3;
      const row = guest(i, who, number, asks);
      const met = sundays[i] ?? today;
      if (!asks) continue;
      const from = { name: who, phone: number, met, where: null, guest: row };
      if (i === SUNDAYS - 1)
        follow(from, { stage: "new", stage_on: met, next_step: "call", next_on: day(2) }, 0);
      else
        follow(
          from,
          {
            stage: "stopped",
            stage_on: addDays(met, 40),
            reason: random.pick([
              "Goes to another church",
              "Moved to Buchanan",
              "Asked us not to call again",
            ]),
          },
          2,
        );
    }
  }
  // Twelve more in follow-up from outreach: who, days ago, stage, next step, in days, visits.
  const open: [string, number, string, string, number, number][] = [
    ["head", 20, "contacted", "visit", -2, 1],
    ["head", 45, "ready", "baptism", 11, 4],
    ["head", 12, "contacted", "call", 3, 1],
    ["head2", 33, "visiting", "visit", -1, 3],
    ["head2", 27, "visiting", "class", 4, 2],
    ["head2", 60, "ready", "baptism", 11, 5],
    ["head2", 16, "contacted", "visit", 2, 1],
    ["head2", 9, "contacted", "visit", 1, 1],
    ["head2", 51, "visiting", "class", 4, 3],
    ["secretary", 22, "visiting", "visit", 6, 2],
    ["head2", 5, "new", "call", 0, 0],
    ["head2", 5, "new", "call", 1, 0],
  ];
  for (const [slug, ago, stage, next_step, next, visits] of open)
    follow(
      {
        name: newName(),
        phone: random.chance(0.85) ? newPhone() : null,
        met: day(-ago),
        where: random.pick(OUTREACH),
      },
      { stage, stage_on: day(-Math.ceil(ago / 3)), next_step, next_on: day(next) },
      visits,
      staff(slug),
    );
  // The rule that makes a contact from a guest finds the one written here.
  await insert(
    ctx,
    "guests",
    guests.map((g) => ({ ...g, wants_visit: false, wants_prayer: false, wants_membership: false })),
  );
  await insert(ctx, "contacts", contacts);
  await tx.unsafe(
    `update ${s}.guests g set wants_visit = x.v, wants_prayer = x.p, wants_membership = x.m
     from jsonb_to_recordset($1::text::jsonb) as x (id uuid, v boolean, p boolean, m boolean)
     where g.id = x.id`,
    [
      JSON.stringify(
        guests
          .filter((g) => g.wants_visit || g.wants_prayer || g.wants_membership)
          .map((g) => ({ id: g.id, v: g.wants_visit, p: g.wants_prayer, m: g.wants_membership })),
      ),
    ],
  );
  await insert(ctx, "contact_notes", notes);

  // Giving -------------------------------------------------------------------------------
  type Gift = { member: Member; kind: Kind; currency: Currency; amount: number; date: string };
  const cash = new Map<string, Gift[]>(sundays.map((d) => [d, []]));
  const gifts: Row[] = [];
  const references = new Set<string>();
  const reference = (method: string, date: string) => {
    for (;;) {
      const digits = `${date.slice(2).replaceAll("-", "")}.${random.int(1000, 9999)}.${random.int(100000, 999999)}`;
      const ref = `${method === "orange_money" ? "PP" : method === "mtn_momo" ? "MP" : "TR"}${digits}`;
      if (references.has(ref)) continue;
      references.add(ref);
      return ref;
    }
  };
  const record = (g: Gift, method: string, day_id: string | null, more: Row = {}) => {
    const written =
      method === "cash"
        ? `${g.date}T13:${pad(random.int(5, 55))}:00Z`
        : `${g.date}T17:${pad(random.int(5, 55))}:00Z`;
    gifts.push({
      id: randomUUID(),
      branch_id: branch,
      day_id,
      member_id: g.member.id,
      type_id: types[g.kind],
      currency: g.currency,
      amount_minor: g.amount * 100,
      method,
      reference: method === "cash" ? null : reference(method, g.date),
      given_on: g.date,
      status: "confirmed",
      from_member: false,
      created_by: treasurer,
      created_at: written,
      decided_by: method === "cash" ? null : treasurer,
      decided_at: method === "cash" ? null : written,
      ...more,
    });
  };
  /** In the offering of a Sunday, or by phone some days before it. */
  const give = (g: Gift, byPhone: number) => {
    if (g.date < g.member.joined) return;
    if (random.chance(byPhone)) {
      const method = random.weighted([
        ["orange_money", 6],
        ["mtn_momo", 4],
        ["bank", 1],
      ] as const);
      const sent = addDays(g.date, -random.int(0, 4));
      record({ ...g, date: sent < g.member.joined ? g.date : sent }, method, null);
    } else cash.get(g.date)?.push(g);
  };
  const givers = random.shuffle(there.filter((m) => m !== grace && m.comes > 0.5)).slice(0, 178);
  for (const m of givers) {
    const usd = random.chance(0.45);
    const amount = usd
      ? random.weighted([
          [10, 5],
          [15, 5],
          [20, 6],
          [30, 4],
          [50, 2],
          [100, 1],
        ] as const)
      : random.weighted([
          [1_000, 4],
          [1_500, 4],
          [2_500, 5],
          [4_000, 4],
          [6_000, 2],
          [10_000, 1],
        ] as const);
    const byPhone = random.chance(0.35) ? 0.8 : 0.03;
    let month = "";
    for (const date of came.get(m.id) ?? []) {
      // Once a month, on the first or second Sunday they come.
      if (date.slice(0, 7) === month || random.chance(0.35)) continue;
      month = date.slice(0, 7);
      give({ member: m, kind: "Tithes", currency: usd ? "USD" : "LRD", amount, date }, byPhone);
    }
  }
  for (const date of sundays)
    for (let n = random.int(1, 4); n > 0; n--) {
      const usd = random.chance(0.5);
      give(
        {
          member: random.pick(givers),
          kind: "Thanksgiving",
          currency: usd ? "USD" : "LRD",
          amount: usd ? random.pick([10, 20, 25, 50]) : random.pick([1_000, 2_000, 5_000]),
          date,
        },
        0.1,
      );
    }

  // Promises for the building fund, paid bit by bit.
  const campaign = randomUUID();
  const started = sundays.find((d) => d >= day(-215)) ?? lastSunday;
  await insert(ctx, "campaigns", [
    {
      id: campaign,
      branch_id: branch,
      name: "New church roof",
      type_id: types["Building fund"],
      starts_on: started,
      ends_on: day(74),
      created_by: treasurer,
      created_at: `${started}T14:00:00Z`,
    },
  ]);
  const promises: Row[] = [];
  const since = sundays.filter((d) => d >= started);
  const promise = (
    member: Member,
    currency: Currency,
    amount: number,
    parts: number,
    paid: number,
  ) => {
    promises.push({
      id: randomUUID(),
      campaign_id: campaign,
      member_id: member.id,
      currency,
      amount_minor: amount * 100,
      created_by: treasurer,
      created_at: `${addDays(started, random.int(0, 6))}T15:00:00Z`,
    });
    const step = Math.floor((since.length - 1) / parts);
    for (let i = 0; i < paid; i++) {
      const date = since[1 + i * step];
      if (date)
        give(
          { member, kind: "Building fund", currency, amount: amount / parts, date },
          member === grace ? 0 : 0.3,
        );
    }
  };
  promise(grace, "USD", 300, 12, 9);
  for (const m of givers.filter((g) => g.joined < started).slice(0, 73)) {
    const usd = random.chance(0.6);
    const parts = random.pick([2, 4, 5]);
    promise(
      m,
      usd ? "USD" : "LRD",
      usd
        ? random.pick([100, 200, 300, 500, 1_000])
        : random.pick([10_000, 20_000, 40_000, 100_000]),
      parts,
      random.weighted([
        [parts, 5],
        [parts - 1, 4],
        [1, 3],
        [0, 1],
      ] as const),
    );
  }
  await insert(ctx, "pledges", promises);

  // Grace gives on the last Sunday of each month, and once more in November.
  for (const date of sundays)
    if (addDays(date, 7).slice(0, 7) !== date.slice(0, 7) || date === lastSunday)
      cash.get(date)?.push({ member: grace, kind: "Tithes", currency: "USD", amount: 20, date });
  const thanks = sundays.find((d) => d.slice(5, 7) === "11") ?? lastSunday;
  cash
    .get(thanks)
    ?.push({ member: grace, kind: "Thanksgiving", currency: "LRD", amount: 5_000, date: thanks });

  // Every Sunday counted by two people, and closed.
  const days: Row[] = [];
  const counts: Row[] = [];
  const totals: Row[] = [];
  for (const date of sundays) {
    const id = randomUUID();
    const sums = new Map<string, number>();
    const put = (kind: Kind, currency: Currency, amount: number) => {
      const key = `${types[kind]}:${currency}`;
      if (amount > 0) sums.set(key, (sums.get(key) ?? 0) + amount * 100);
    };
    for (const g of cash.get(date) ?? []) {
      record(g, "cash", id);
      put(g.kind, g.currency, g.amount);
    }
    // Without a name on the envelope.
    put("Offering", "LRD", random.normal(38_000, 6_000, 24_000, 56_000, 50));
    put("Offering", "USD", random.normal(118, 28, 60, 210, 1));
    put("Tithes", "LRD", random.int(4, 40) * 100);
    put("Tithes", "USD", random.int(1, 9) * 5);
    if (random.chance(0.6)) put("Building fund", "LRD", random.int(5, 40) * 100);
    const lines = Object.fromEntries(sums);
    const [one, two] = random.chance(0.5) ? [treasurer, secretary] : [secretary, treasurer];
    days.push({
      id,
      branch_id: branch,
      held_on: date,
      status: "closed",
      closed_at: `${date}T14:30:00Z`,
      closed_by: treasurer,
      counted_by: one,
      counted_again_by: two,
      created_by: treasurer,
      created_at: `${date}T12:30:00Z`,
    });
    counts.push(
      { day_id: id, counted_by: one, lines, counted_at: `${date}T13:00:00Z` },
      { day_id: id, counted_by: two, lines, counted_at: `${date}T14:10:00Z` },
    );
    for (const [key, amount_minor] of sums) {
      const [type_id = "", currency = ""] = key.split(":");
      totals.push({ day_id: id, type_id, currency, amount_minor });
    }
  }
  // Money by phone that the treasurer has not looked up yet.
  const waiting: [Member, Kind, Currency, number, string, number][] = [
    [grace, "Building fund", "USD", 25, "orange_money", 0],
    [random.pick(givers), "Tithes", "USD", 30, "mtn_momo", 1],
    [random.pick(givers), "Tithes", "LRD", 4_000, "orange_money", 1],
    [random.pick(givers), "Thanksgiving", "LRD", 2_500, "orange_money", 2],
  ];
  for (const [member, kind, currency, amount, method, ago] of waiting)
    record({ member, kind, currency, amount, date: day(-ago) }, method, null, {
      status: "waiting",
      from_member: true,
      created_by: null,
      created_at: ago === 0 ? new Date().toISOString() : `${day(-ago)}T18:20:00Z`,
      decided_by: null,
      decided_at: null,
    });
  await insert(ctx, "giving_days", days);
  await insert(ctx, "offering_counts", counts);
  await insert(ctx, "day_totals", totals);
  await insert(ctx, "gifts", gifts);
  const correction = (
    ago: number,
    sunday: number,
    amount: number,
    reason: string,
    done: boolean,
  ) => ({
    id: randomUUID(),
    branch_id: branch,
    day_id: String(days[sunday]?.id),
    type_id: types.Offering,
    currency: "LRD",
    amount_minor: amount * 100,
    changes_total: true,
    reason,
    status: done ? "approved" : "waiting",
    asked_by: treasurer,
    asked_at: `${day(-ago)}T10:00:00Z`,
    decided_by: done ? pastor : null,
    decided_at: done ? `${day(-ago + 1)}T09:00:00Z` : null,
    counts_on: done ? day(-ago + 1) : null,
  });
  await insert(ctx, "corrections", [
    correction(121, SUNDAYS - 19, -500, "A torn note the bank did not take", true),
    correction(58, SUNDAYS - 10, 1_250, "Children's offering was found in the Sunday school", true),
    correction(2, SUNDAYS - 1, -1_000, "Two notes were counted twice", false),
  ]);

  // Expenses ------------------------------------------------------------------------------
  const spending: Row[] = [];
  const spend = (
    [what, detail, team, currency]: (typeof SPENDING)[number],
    amount: number,
    asked: string,
    more: Row,
  ) =>
    spending.push({
      id: randomUUID(),
      branch_id: branch,
      what,
      detail,
      department_id: team ? department(team).id : null,
      type_id: types.Offering,
      currency,
      amount_minor: amount * 100,
      needed_on: null,
      status: "waiting",
      asked_by: treasurer,
      asked_at: `${asked}T10:${pad(random.int(0, 59))}:00Z`,
      decided_by: null,
      decided_at: null,
      paid_minor: null,
      paid_on: null,
      paid_by: null,
      method: null,
      reference: null,
      reason: null,
      ...more,
    });
  const approved = (date: string): Row => ({
    status: "approved",
    decided_by: pastor,
    decided_at: `${date}T17:00:00Z`,
  });
  for (const date of sundays.slice(1, -1)) {
    const asked = addDays(date, 1);
    for (const item of random.shuffle(SPENDING).slice(0, random.int(1, 2))) {
      const [, , , currency, low, high] = item;
      const step = currency === "USD" ? 5 : 250;
      const amount = Math.max(step, Math.round(random.int(low, high) / step) * step);
      const paid = addDays(asked, random.int(1, 3));
      const byPhone = random.chance(0.3);
      spend(item, amount, asked, {
        ...approved(asked),
        status: "paid",
        paid_minor: (amount - (random.chance(0.25) ? step : 0) || amount) * 100,
        paid_on: paid,
        paid_by: treasurer,
        method: byPhone ? "orange_money" : "cash",
        reference: byPhone ? reference("orange_money", paid) : `Receipt ${random.int(100, 999)}`,
      });
    }
  }
  spend(
    ["Sound system repair", "The left speaker, twice this month", "Media", "USD", 0, 0],
    140,
    day(-2),
    {
      needed_on: day(5),
    },
  );
  spend(
    ["Gifts for the children", "Books and pencils for 60 children", "Sunday school", "USD", 0, 0],
    220,
    day(-1),
    {
      needed_on: day(9),
    },
  );
  spend(["Generator fuel", null, null, "LRD", 0, 0], 18_500, day(-3), approved(day(-2)));
  spend(["New microphones", "Four, wireless", "Choir", "USD", 0, 0], 410, day(-16), {
    status: "refused",
    decided_by: pastor,
    decided_at: `${day(-14)}T09:00:00Z`,
    reason: "Let us finish the roof first",
  });
  await insert(ctx, "expenses", spending);

  // Events --------------------------------------------------------------------------------
  type Event = { id: string; date: string; name: string };
  const events: Row[] = [];
  const event = (
    date: string,
    starts_at: string,
    title: string,
    place: string,
    more: Row = {},
  ): Event => {
    const id = randomUUID();
    events.push({
      id,
      branch_id: branch,
      name: title,
      event_date: date,
      starts_at,
      place,
      reading: null,
      note: null,
      audience: "everyone",
      department_id: null,
      created_by: secretary,
      created_at: `${[addDays(date, -21), day(-1)].toSorted()[0]}T11:00:00Z`,
      ...more,
    });
    return { id, date, name: title };
  };
  const nextOn = (dow: number, weeks = 0) =>
    addDays(today, ((dow - weekday(today) + 7) % 7 || 7) + 7 * weeks);
  const upcoming: Event[] = [];
  const year = Number(today.slice(0, 4));
  for (const [feast, hour, title, reading] of [
    ["12-25", "09:00", "Christmas service", "Luke 2"],
    ["12-31", "21:00", "Watch Night", "Psalm 90"],
    ["07-26", "10:00", "Independence Day prayer", "Psalm 33"],
  ] as const) {
    const date = `${year}-${feast}`;
    if (date > today && date <= day(40))
      upcoming.push(event(date, hour, title, "Main hall", { reading }));
  }
  upcoming.push(
    event(nextOn(0, 1), "09:00", "Family Sunday", "Main hall", { reading: "Psalm 127" }),
  );
  const practice = event(nextOn(4), "17:00", "Choir practice", "Main hall", {
    audience: "department",
    department_id: department("Choir").id,
  });
  const leaders = event(nextOn(6, 1), "10:00", "Leaders' meeting", "Church office", {
    audience: "people",
    note: "Plans for the next three months",
  });
  event(nextOn(6, 2), "08:00", "Church clean-up", "Church yard");
  event(nextOn(6, 3), "07:00", "Baptism", "ELWA beach, Paynesville", { reading: "Romans 6" });
  event(addDays(lastSunday, -21), "09:00", "Thanksgiving Sunday", "Main hall", {
    reading: "Psalm 100",
  });
  event(addDays(lastSunday, -50), "10:00", "Youth football day", "SKD Boulevard field", {
    audience: "department",
    department_id: department("Youth").id,
  });
  const people: Row[] = [];
  const answers = (to: Event, who: Member[], yes: number) => {
    for (const m of who)
      people.push({
        event_id: to.id,
        member_id: m.id,
        answer: random.chance(yes) ? "yes" : "no",
        answered_at: `${day(-random.int(1, 6))}T19:${pad(random.int(0, 59))}:00Z`,
        answered_by: null,
      });
  };
  const others = random.shuffle(there.filter((m) => m !== grace));
  for (const [i, to] of upcoming.entries())
    answers(to, others.slice(i * 40, i * 40 + 128 - i * 30), 0.9);
  answers(practice, department("Choir").members.slice(1, 20), 0.85);
  const invited = department("Deacons").members;
  answers(leaders, invited.slice(0, 7), 0.86);
  for (const m of invited.slice(7))
    people.push({
      event_id: leaders.id,
      member_id: m.id,
      answer: null,
      answered_at: null,
      answered_by: null,
    });
  const parts: Row[] = [];
  const part = (to: Event | undefined, member: Member | null, who: string | null, task: string) => {
    if (to)
      parts.push({
        id: randomUUID(),
        event_id: to.id,
        member_id: member?.id ?? null,
        name: who,
        part: task,
      });
  };
  for (const to of upcoming) {
    part(to, null, PASTOR, "Preaching");
    part(to, random.pick(others), null, "Opening prayer");
  }
  part(upcoming[0], grace, null, "Bible reading");
  part(practice, null, "Decontee Paye", "Leads the practice");
  await insert(ctx, "events", events);
  await insert(ctx, "event_people", people);
  await insert(ctx, "event_parts", parts);

  // Messages the secretary sent. The newest birthdays, guests and absences still wait. --------
  const messages: Row[] = [];
  const sent = (date: string, m: Row) =>
    messages.push({
      branch_id: branch,
      member_id: null,
      guest_id: null,
      ref_id: null,
      channel: "whatsapp",
      status: "sent",
      sent_by: secretary,
      created_at: `${date}T10:${pad(random.int(0, 59))}:00Z`,
      ...m,
    });
  const birthdays = await tx.unsafe<{ id: string; first_name: string; on_date: string }[]>(
    `select m.id, m.first_name, d.day::date::text as on_date from ${s}.members m
     join generate_series(${s}.today() - 45, ${s}.today() - 3, interval '1 day') as d (day)
       on to_char(m.birth_date, 'MM-DD') = to_char(d.day, 'MM-DD')
     where m.status = 'active' and m.phone is not null and not m.no_messages
     order by d.day, m.id`,
  );
  for (const m of birthdays)
    sent(m.on_date, {
      member_id: m.id,
      kind: "birthday",
      body: `Happy birthday, ${m.first_name}! ${org} thanks God for your life and prays for a blessed year ahead.`,
    });
  for (const g of guests) {
    const on = String(g.came_at).slice(0, 10);
    if (!g.phone || on < day(-60) || on === lastSunday) continue;
    sent(addDays(on, 1), {
      guest_id: String(g.id),
      kind: "guest",
      body: `Good day ${String(g.name).split(" ")[0]}. Thank you for worshipping with us at ${org} on Sunday. We would love to see you again. Reply here if we can pray for you.`,
    });
  }
  const away = active.filter((m) => m.stopped && !m.excuse && m.phone && !m.silent);
  for (const m of away.slice(0, 4))
    sent(day(-random.int(3, 9)), {
      member_id: m.id,
      kind: "away",
      body: `Good day ${m.first}. We have missed you at ${org}. Is everything well? The pastor would like to pray with you, or visit if you wish. Reply here at any time.`,
    });
  const news = randomUUID();
  await insert(ctx, "broadcasts", [
    {
      id: news,
      branch_id: branch,
      department_id: department("Choir").id,
      name: "New practice time",
      body: "Good day [name]. Choir practice starts at 5:00 pm from now on. [church]",
      closed: true,
      created_by: secretary,
      created_at: `${day(-18)}T09:00:00Z`,
    },
  ]);
  for (const m of department("Choir").members)
    if (m.phone && !m.silent)
      sent(day(-18), {
        member_id: m.id,
        kind: "broadcast",
        ref_id: news,
        body: `Good day ${m.first}. Choir practice starts at 5:00 pm from now on. ${org}`,
      });
  await insert(ctx, "messages", messages);

  // Certificates ----------------------------------------------------------------------------
  const papers: Row[] = [];
  const paper = (
    kind: "baptism" | "dedication" | "marriage" | "membership",
    date: string,
    of: Member,
    more: Row,
    signed = true,
  ) =>
    papers.push({
      id: randomUUID(),
      branch_id: branch,
      kind,
      member_id: of.id,
      partner_id: null,
      name: name(of),
      partner: null,
      parents: null,
      held_on: date,
      place: org,
      done_by: PASTOR,
      status: signed ? "signed" : "waiting",
      created_by: secretary,
      created_at: `${addDays(date, 1)}T10:${pad(random.int(0, 59))}:00Z`,
      signed_by: signed ? pastor : null,
      signed_at: signed ? `${addDays(date, 2)}T09:00:00Z` : null,
      church: signed ? org : null,
      signer: signed ? "Emmanuel Sumo" : null,
      preparer: signed ? "Comfort Johnson" : null,
      ...more,
    });
  const beach = { place: "ELWA beach, Paynesville" };
  const joiners = members.filter((m) => m.status === "active" && m.joined >= (sundays[2] ?? ""));
  const recent = addDays(lastSunday, -15);
  let turn = 0;
  for (const date of [47, 34, 21, 8].map((n) => addDays(lastSunday, -7 * n - 1)))
    for (let n = 0; n < 6; n++) {
      const m = joiners[turn++];
      // Baptized some weeks after they joined, so newer members wait for the next day.
      if (m && addDays(m.joined, 20) < date) paper("baptism", date, m, beach);
    }
  paper("baptism", addDays(sundays[4] ?? today, -1), grace, beach);
  const waitingFor = joiners.filter((m) => addDays(m.joined, 14) < recent).slice(-3);
  for (const m of waitingFor) paper("baptism", recent, m, beach, false);
  for (const m of joiners.filter((_, i) => i % 4 === 0))
    if (addDays(m.joined, 35) < today) paper("membership", addDays(m.joined, 28), m, {});
  const fathers = random.shuffle(there.filter((m) => roles.get(m.id) === "husband")).slice(0, 7);
  for (const [i, m] of fathers.entries()) {
    const wife = members.find((w) => w.family === m.family && w !== m);
    if (!wife) continue;
    const date = sundays[6 + i * 6] ?? lastSunday;
    if (i < 3)
      paper("marriage", addDays(date, -1), m, {
        partner_id: wife.id,
        partner: name(wife),
      });
    else {
      const sex: Sex = random.chance(0.5) ? "female" : "male";
      paper("dedication", date, m, {
        name: `${firstName(random, sex)} ${m.last}`,
        parents: `${m.first} and ${name(wife)}`,
      });
    }
  }
  const PREFIX = { baptism: "BAP", dedication: "DED", marriage: "MAR", membership: "MEM" };
  const last = new Map<string, number>();
  papers.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  for (const p of papers) {
    const key = `${String(p.kind)}:${String(p.created_at).slice(0, 4)}`;
    const n = (last.get(key) ?? 0) + 1;
    last.set(key, n);
    p.number = `${PREFIX[p.kind as keyof typeof PREFIX]}-${key.split(":")[1]}-${pad(n, 4)}`;
  }
  await insert(ctx, "certificates", papers);
  await insert(
    ctx,
    "certificate_numbers",
    [...last].map(([key, n]) => {
      const [kind = "", y = ""] = key.split(":");
      return { kind, year: Number(y), last: n };
    }),
  );

  // Members with their own page. Grace has none here: every visitor opens hers.
  await insert(
    ctx,
    "member_phones",
    active
      .filter((m) => m !== grace && m.phone && random.chance(0.58))
      .map((m) => {
        const opened = [addDays(m.joined, 7), day(-random.int(20, 150))].toSorted().at(-1) ?? today;
        const on = opened < today ? opened : day(-1);
        const giving = random.chance(0.4);
        return {
          member_id: m.id,
          token_hash: randomBytes(32).toString("hex"),
          label: random.weighted([
            ["Android phone", 8],
            ["iPhone", 2],
          ] as const),
          giving_code: String(random.int(0, 999_999)).padStart(6, "0"),
          giving_at: giving ? `${on}T14:00:00Z` : null,
          giving_by: giving ? treasurer : null,
          seen_on: day(-random.int(0, 9)),
          created_at: `${on}T12:00:00Z`,
        };
      }),
  );
}
