import { readMine } from '@/lib/seed-server';
import HomePage from './Home';
import type { CommandCentreData } from './useCommandCentre';

/** The numbers come with the page when it is opened; `null` = the page asks for them itself. */
export default async function Page() {
  const [first, requests, messages, waiting] = await Promise.all([
    readMine<CommandCentreData>('/analytics/command-centre'),
    readMine<{ waiting: number }>('/web-requests/count'),
    readMine<{ count: number }>('/client-messages/count'),
    readMine<{ count: number }>('/refusal-logs/ready'),
  ]);
  return <HomePage first={first} counts={{ requests: requests?.waiting ?? null, messages: messages?.count ?? null, waiting: waiting?.count ?? null }} />;
}
