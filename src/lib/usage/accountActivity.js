function pad(value) {
  return String(value).padStart(2, "0");
}

export function toDateKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(date, amount) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function dayStart(value = new Date()) {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function longestStreakFrom(byDate) {
  const dates = [...byDate.entries()]
    .filter(([, cost]) => cost > 0)
    .map(([date]) => date)
    .sort();
  let longest = 0;
  let current = 0;
  let previous = null;
  for (const date of dates) {
    if (previous) {
      const prev = new Date(`${previous}T00:00:00`);
      const next = new Date(`${date}T00:00:00`);
      current = (next - prev) / 86400000 === 1 ? current + 1 : 1;
    } else {
      current = 1;
    }
    if (current > longest) longest = current;
    previous = date;
  }
  return longest;
}

export function activitySummary(days = [], now = new Date()) {
  const byDate = new Map(days.map((day) => [day.date, Number(day.cost) || 0]));
  const total = [...byDate.values()].reduce((sum, cost) => sum + cost, 0);
  const counted = Math.max(byDate.size, 1);
  let streak = 0;
  let cursor = dayStart(now);
  if (!(byDate.get(toDateKey(cursor)) > 0)) cursor = addDays(cursor, -1);
  while (byDate.get(toDateKey(cursor)) > 0) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return {
    streak: Math.max(streak, longestStreakFrom(byDate)),
    total,
    avgDay: total / counted,
    avgWeek: (total / counted) * 7,
  };
}

export function buildActivityWeeks(days = [], now = new Date(), weekCount = 53) {
  const byDate = new Map(days.map((day) => [day.date, Number(day.cost) || 0]));
  const end = dayStart(now);
  const start = addDays(end, -(weekCount * 7 - 1));
  start.setDate(start.getDate() - start.getDay());
  const weeks = [];
  let cursor = new Date(start);
  while (cursor <= end) {
    const week = [];
    while (week.length < 7 && cursor <= end) {
      const date = toDateKey(cursor);
      week.push({
        date,
        cost: byDate.get(date) || 0,
      });
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

export function activityLevel(cost, maxCost) {
  if (!(cost > 0) || !(maxCost > 0)) return 0;
  const ratio = cost / maxCost;
  if (ratio > 0.75) return 4;
  if (ratio > 0.5) return 3;
  if (ratio > 0.25) return 2;
  return 1;
}
