export function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat("es", { dateStyle: "medium" }).format(timestamp);
}

export function initials(title: string): string {
  return title
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase() ?? "")
    .join("");
}
