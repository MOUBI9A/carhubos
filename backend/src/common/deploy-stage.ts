/**
 * Explicit deploy-stage classification (P1-07).
 *
 * `DEPLOY_STAGE` is deliberately separate from `NODE_ENV`: a hosted
 * preview/staging/pilot can run a production build (`NODE_ENV=production`)
 * while still being a distinct, non-production stage.
 *
 * Unset/unrecognised `DEPLOY_STAGE` preserves legacy local semantics in
 * non-production — EXCEPT that `NODE_ENV=production` without a recognised
 * stage is treated as the `production` hosted stage (fail closed: a hosted
 * production deploy that forgot DEPLOY_STAGE must not silently re-enable
 * MOCK payments or simulated AI vision).
 */
export const HOSTED_DEPLOY_STAGES = [
  'preview',
  'staging',
  'pilot',
  'production',
] as const;

export type HostedDeployStage = (typeof HOSTED_DEPLOY_STAGES)[number];

/** Normalised DEPLOY_STAGE, or undefined when unset/empty/unrecognised. */
export function getHostedDeployStage(
  env: NodeJS.ProcessEnv = process.env,
): HostedDeployStage | undefined {
  const stage = (env.DEPLOY_STAGE ?? '').trim().toLowerCase();
  if ((HOSTED_DEPLOY_STAGES as readonly string[]).includes(stage)) {
    return stage as HostedDeployStage;
  }
  // Fail closed: a production build without a recognised DEPLOY_STAGE is
  // still a hosted production deploy (see header note).
  return env.NODE_ENV === 'production' ? 'production' : undefined;
}

export function isHostedDeployStage(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return getHostedDeployStage(env) !== undefined;
}
