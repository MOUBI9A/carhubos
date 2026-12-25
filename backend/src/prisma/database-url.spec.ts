import { sharedConnections } from './database-url';

describe('the door to the database', () => {
  it('takes the shared door of Supabase and leaves the password alone', () => {
    expect(sharedConnections('postgresql://postgres.abc:p%40ss/w:rd@aws-0-eu-west-1.pooler.supabase.com:5432/postgres')).toBe(
      'postgresql://postgres.abc:p%40ss/w:rd@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5&pool_timeout=20',
    );
  });
  it('keeps the options that are already there', () => {
    expect(sharedConnections('postgres://u:p@x.pooler.supabase.com:5432/postgres?sslmode=require&connection_limit=2')).toBe(
      'postgres://u:p@x.pooler.supabase.com:6543/postgres?sslmode=require&connection_limit=2&pgbouncer=true&pool_timeout=20',
    );
  });
  it.each([
    undefined,
    'postgresql://postgres@127.0.0.1:5544/carhub',
    'postgresql://u:p@db.abc.supabase.co:5432/postgres',
    'postgresql://u:p@x.pooler.supabase.com:6543/postgres?pgbouncer=true',
  ])('changes nothing else: %s', (url) => expect(sharedConnections(url)).toBe(url));
});
