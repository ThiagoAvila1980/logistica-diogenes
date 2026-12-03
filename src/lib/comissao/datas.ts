export function shiftIsoDate(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function formatDiaCurto(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function hrefComDia(
  pathname: string,
  dia: string,
  instaladorId?: string,
): string {
  const params = new URLSearchParams({ dia });
  if (instaladorId) params.set("instalador", instaladorId);
  return `${pathname}?${params.toString()}`;
}
