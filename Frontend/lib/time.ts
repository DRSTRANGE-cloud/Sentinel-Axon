function parseUtcDate(value: string): Date | null {
  const normalizedValue = /z$/i.test(value) || /[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`;
  const parsed = new Date(normalizedValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const istFullFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const istTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const istHourFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  hour12: false,
});

export function formatIstTimestamp(value: string): string {
  const parsed = parseUtcDate(value);
  if (!parsed) return value;

  const parts = istFullFormatter.formatToParts(parsed);
  const getPart = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = getPart("hour") === "24" ? "00" : getPart("hour");

  return `${getPart("year")}-${getPart("month")}-${getPart("day")} ${hour}:${getPart("minute")}:${getPart("second")} IST`;
}

export function formatIstTime(value: string | Date): string {
  const parsed = value instanceof Date ? value : parseUtcDate(value);
  if (!parsed) return typeof value === "string" ? value : "";
  const parts = istTimeFormatter.formatToParts(parsed);
  const getPart = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = getPart("hour") === "24" ? "00" : getPart("hour");
  return `${hour}:${getPart("minute")}:${getPart("second")} IST`;
}

export function formatIstHour(value: string): string {
  const parsed = parseUtcDate(value);
  if (!parsed) return "--:00";
  const parts = istHourFormatter.formatToParts(parsed);
  const raw = parts.find((part) => part.type === "hour")?.value ?? "00";
  const hour = raw === "24" ? "00" : raw.padStart(2, "0");
  return `${hour}:00`;
}
