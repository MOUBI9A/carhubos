import { getHostedDeployStage, isHostedDeployStage } from './deploy-stage';

describe('getHostedDeployStage', () => {
  it.each(['preview', 'staging', 'pilot', 'production'])(
    'returns explicit hosted stage %s',
    (stage) => {
      expect(getHostedDeployStage({ DEPLOY_STAGE: stage })).toBe(stage);
    },
  );

  it('normalises case and whitespace', () => {
    expect(getHostedDeployStage({ DEPLOY_STAGE: '  Production ' })).toBe(
      'production',
    );
  });

  it('fails closed to production when NODE_ENV=production and stage is unset', () => {
    expect(getHostedDeployStage({ NODE_ENV: 'production' })).toBe('production');
    expect(isHostedDeployStage({ NODE_ENV: 'production' })).toBe(true);
  });

  it('fails closed to production when NODE_ENV=production and stage is unrecognised', () => {
    expect(
      getHostedDeployStage({ NODE_ENV: 'production', DEPLOY_STAGE: 'prod' }),
    ).toBe('production');
  });

  it('preserves legacy undefined outside production when stage is unset/unrecognised', () => {
    expect(getHostedDeployStage({})).toBeUndefined();
    expect(getHostedDeployStage({ NODE_ENV: 'development' })).toBeUndefined();
    expect(
      getHostedDeployStage({ NODE_ENV: 'development', DEPLOY_STAGE: 'local' }),
    ).toBeUndefined();
  });

  it('explicit stage wins over the production fallback', () => {
    expect(
      getHostedDeployStage({ NODE_ENV: 'production', DEPLOY_STAGE: 'preview' }),
    ).toBe('preview');
  });
});
