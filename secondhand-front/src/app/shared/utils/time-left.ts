/** «2 días» / «23 h» / «25 min» hasta `until` (para plazos largos: contestar una oferta, pagarla). */
export function timeLeftText(until: string | Date, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((new Date(until).getTime() - now) / 60_000));
  if (minutes >= 48 * 60) return `${Math.floor(minutes / (24 * 60))} días`;
  if (minutes >= 60) return `${Math.floor(minutes / 60)} h`;
  return `${minutes} min`;
}

/** «12:34» (minutos y segundos) para la cuenta atrás del pago; con horas, «1:02:03». */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}
