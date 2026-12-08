/**
 * Explicit deploy-stage classification (P1-07).
 *
 * `DEPLOY_STAGE` is deliberately separate from `NODE_ENV`: a hosted
 * preview/staging/pilot can run a production build (`NODE_ENV=production`)
 * while still being a distinct, non-production stage.
 *
 * Unset (or any value outside the hosted list) preserves the legacy local
 * semantics exactly — no new startup failures anywhere by default. Only the
 * four hosted stages below opt in to the stricter fail-closed validation in
 * PaymentGatewayService / AiVisionService.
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
  return (HOSTED_DEPLOY_STAGES as readonly string[]).includes(stage)
    ? (stage as HostedDeployStage)
    : undefined;
}

export function isHostedDeployStage(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return getHostedDeployStage(env) !== undefined;
}
