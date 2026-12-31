import { describe, expect, it } from 'vitest';
import { mailboxFor } from './mailbox';

describe('mailboxFor', () => {
  it('opens Gmail on our email, also in spam, in the right account', () => {
    expect(mailboxFor(' Nora.Test@Gmail.com ')).toEqual({ name: 'Gmail', url: 'https://mail.google.com/mail/?authuser=nora.test%40gmail.com#search/in%3Aanywhere%20from%3Acarhub.codes' });
  });
  it.each([['a@hotmail.fr', 'Outlook'], ['a@outlook.com', 'Outlook'], ['a@yahoo.fr', 'Yahoo'], ['a@yahoo.co.uk', 'Yahoo']])('%s is %s', (email, name) => {
    expect(mailboxFor(email)?.name).toBe(name);
  });
  it.each(['a@cigcar.ma', 'a@gmail.com.evil.ma', 'a@live', '', null, undefined])('does not guess for %s', (email) => {
    expect(mailboxFor(email)).toBeNull();
  });
});
