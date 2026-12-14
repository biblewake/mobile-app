export function monthGrid(today: string, offset: number) {
  const first = new Date(today + "T12:00:00");
  first.setDate(1);
  first.setMonth(first.getMonth() + offset);
  const y = first.getFullYear();
  const m = first.getMonth();
  const prefix = y + "-" + String(m + 1).padStart(2, "0") + "-";
  const days = Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => prefix + String(i + 1).padStart(2, "0"));
  return { first, days, blanks: (first.getDay() + 6) % 7 };
}

export function recallPercent(value: unknown) {
  return typeof value === "number" && value >= 0 && value <= 1 ? Math.round(value * 100) : null;
}

