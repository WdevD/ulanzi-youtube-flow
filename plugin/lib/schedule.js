/*
 * Scheduling helpers shared by the plugin
 * and the unit tests. Pure functions only —
 * no I/O, no globals.
 */

export const DAY_NAMES = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6
};

export function parseDayToken(token) {
  const value = String(token || "")
    .trim()
    .toLowerCase();

  if (value in DAY_NAMES) {
    return DAY_NAMES[value];
  }

  const number = Number(value);

  if (
    Number.isInteger(number) &&
    number >= 0 &&
    number <= 6
  ) {
    return number;
  }

  return null;
}

/*
 * Parses an active-hours string.
 *
 * Accepted forms:
 *   "6,7,8"           individual hours
 *   "06:00"           a single hour with minutes ignored
 *   "06:00-10:00"     inclusive range
 *   "22:00-02:00"     overnight range (wraps midnight)
 *
 * Invalid tokens are ignored. Values are 0-23.
 */
export function parseHours(raw) {
  const hours = new Set();

  for (const part of String(raw || "").split(",")) {
    const token = part.trim();

    if (!token) {
      continue;
    }

    const range = token.match(
      /^(\d{1,2})(?::\d{2})?\s*-\s*(\d{1,2})(?::\d{2})?$/
    );

    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);

      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        start > 23 ||
        end < 0 ||
        end > 23
      ) {
        continue;
      }

      if (start <= end) {
        for (let hour = start; hour <= end; hour += 1) {
          hours.add(hour);
        }
      } else {
        /*
         * Overnight window: 22:00-02:00 means
         * 22, 23, 0, 1, 2 — not 02:00-22:00.
         */
        for (let hour = start; hour <= 23; hour += 1) {
          hours.add(hour);
        }

        for (let hour = 0; hour <= end; hour += 1) {
          hours.add(hour);
        }
      }

      continue;
    }

    const single = Number(token.replace(/:00$/, ""));

    if (
      Number.isInteger(single) &&
      single >= 0 &&
      single <= 23
    ) {
      hours.add(single);
    }
  }

  return hours;
}

/*
 * Parses an active-days string.
 *
 * Accepted forms:
 *   "mon-fri"   weekday names
 *   "sat-sun"   range wrapping the week
 *   "1-5"       numeric days (0 = Sunday)
 *   "mon,wed"   comma-separated tokens
 */
export function parseDays(raw) {
  const days = new Set();

  for (const part of String(raw || "").split(",")) {
    const token = part.trim();

    if (!token) {
      continue;
    }

    const range = token.match(/^(.+?)\s*-\s*(.+)$/);

    if (range) {
      const start = parseDayToken(range[1]);
      const end = parseDayToken(range[2]);

      if (start !== null && end !== null) {
        if (start <= end) {
          for (let day = start; day <= end; day += 1) {
            days.add(day);
          }
        } else {
          for (let day = start; day <= 6; day += 1) {
            days.add(day);
          }

          for (let day = 0; day <= end; day += 1) {
            days.add(day);
          }
        }
      }

      continue;
    }

    const single = parseDayToken(token);

    if (single !== null) {
      days.add(single);
    }
  }

  return days;
}
