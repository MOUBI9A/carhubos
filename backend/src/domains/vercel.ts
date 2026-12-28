/** The few questions we ask the hosting about addresses. Without a key nothing here runs. */
const API = 'https://api.vercel.com';

export interface DomainState {
  name: string;
  apexName: string;
  verified: boolean;
  verification: { type: string; domain: string; value: string }[];
}
export interface DomainConfig {
  misconfigured: boolean;
  recommendedIPv4?: { rank: number; value: string[] }[];
  recommendedCNAME?: { rank: number; value: string }[];
}

export class HostingError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export class Hosting {
  private constructor(
    private readonly token: string,
    private readonly project: string,
    private readonly team: string,
  ) {}

  static fromEnv(): Hosting | null {
    const { VERCEL_DOMAINS_TOKEN: token, VERCEL_DOMAINS_PROJECT: project, VERCEL_DOMAINS_TEAM: team } = process.env;
    return token && project ? new Hosting(token, project, team ?? '') : null;
  }

  private async ask<T>(method: string, path: string, body?: object): Promise<T> {
    const url = new URL(path, process.env.VERCEL_API_URL || API);
    if (this.team) url.searchParams.set('teamId', this.team);
    const res = await fetch(url, { method, headers: { Authorization: `Bearer ${this.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(25_000) });
    const data = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
    if (!res.ok) throw new HostingError(res.status, data.error?.code ?? 'unknown', data.error?.message ?? `The hosting answered ${res.status}`);
    return data as T;
  }

  /** A certificate for one name under our own domain. The wildcard already leads here. */
  certificate(name: string) {
    return this.ask<{ id: string }>('POST', '/v8/certs', { cns: [name], domains: [name] });
  }
  add(name: string, redirect?: string) {
    return this.ask<DomainState>('POST', `/v10/projects/${this.project}/domains`, { name, ...(redirect ? { redirect, redirectStatusCode: 308 } : {}) });
  }
  get(name: string) {
    return this.ask<DomainState>('GET', `/v9/projects/${this.project}/domains/${encodeURIComponent(name)}`);
  }
  verify(name: string) {
    return this.ask<DomainState>('POST', `/v9/projects/${this.project}/domains/${encodeURIComponent(name)}/verify`);
  }
  config(name: string) {
    return this.ask<DomainConfig>('GET', `/v6/domains/${encodeURIComponent(name)}/config?projectIdOrName=${this.project}`);
  }
  remove(name: string) {
    return this.ask<object>('DELETE', `/v9/projects/${this.project}/domains/${encodeURIComponent(name)}`);
  }
}
