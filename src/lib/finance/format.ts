const inrWholeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrPreciseFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function toPaise(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function roundINR(amount: number): number {
  return fromPaise(toPaise(amount));
}

export function formatINR(amount: number, opts?: { signed?: boolean }): string {
  const safe = Number.isFinite(amount) ? roundINR(amount) : 0;
  const abs = Math.abs(safe);
  const hasFraction = Math.round(abs * 100) % 100 !== 0;
  const formatted = hasFraction ? inrPreciseFormatter.format(abs) : inrWholeFormatter.format(abs);
  if (safe < 0) return `-${formatted}`;
  if (opts?.signed && safe > 0) return `+${formatted}`;
  return formatted;
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return "0%";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}
