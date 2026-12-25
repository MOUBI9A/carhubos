const ZONE = 'Africa/Casablanca';

/** "2026-12-24T18:30" on the paper of the police is the hour in Morocco, whatever the time of the server. */
export function fromMorocco(local: string): Date {
  const guess = new Date(`${local.slice(0, 16)}:00.000Z`);
  const there = new Intl.DateTimeFormat('sv-SE', {
    timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(guess);
  return new Date(guess.getTime() - (Date.parse(`${there.replace(' ', 'T')}.000Z`) - guess.getTime()));
}

/** The day in Morocco: "2026-12-24". */
export const moroccoDay = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(at);
