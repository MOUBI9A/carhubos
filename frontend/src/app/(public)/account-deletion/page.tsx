'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { ArrowLeft, CheckCircle2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { defaultLocale, isLocale, type Locale } from '@/i18n/config';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';

const MAIL = 'support@carhub.codes';

interface Words {
  title: string; intro: string;
  goes: string; goesText: string; stays: string; staysText: string; owner: string;
  mine: string; password: string; why: string; sure: string; button: string;
  wrong: string; busy: string; admin: string; failed: string;
  done: string; doneText: string;
  out: string; login: string; outText: string; noPassword: string;
}

const TEXT: Record<Locale, Words> = {
  en: {
    title: 'Delete my account', intro: 'You can close your account at any time. It is free, and it happens at once.',
    goes: 'What we delete', goesText: 'Your name, your email, your password, the photos of your papers, and every permission to see them.',
    stays: 'What must stay', staysText: 'Contracts and invoices that are already made. The law asks the agency to keep them. Nobody can use them to write to you.',
    owner: 'If you own an agency, the agency closes too. Its website and its cars disappear.',
    mine: 'This account:', password: 'Your password', why: 'Why are you leaving? (optional)', sure: 'I understand that this cannot be undone.', button: 'Delete my account',
    wrong: 'The password is not right.', busy: 'A rental is not finished. Finish it or cancel it first, then come back.', admin: 'The account of the CarHub admin cannot be deleted here.', failed: 'It did not work. Try again in a moment.',
    done: 'Your account is deleted', doneText: 'Thank you for using CarHub.',
    out: 'First, log in', login: 'Log in', outText: 'Log in with the account you want to delete, then come back to this page.', noPassword: 'You cannot log in any more? Write to us from the email of your account. We answer in two working days:',
  },
  fr: {
    title: 'Supprimer mon compte', intro: 'Vous pouvez fermer votre compte quand vous voulez. C’est gratuit et immédiat.',
    goes: 'Ce que nous effaçons', goesText: 'Votre nom, votre email, votre mot de passe, les photos de vos papiers, et toutes les autorisations de les voir.',
    stays: 'Ce qui doit rester', staysText: 'Les contrats et les factures déjà faits. La loi demande à l’agence de les garder. Personne ne peut s’en servir pour vous écrire.',
    owner: 'Si vous êtes propriétaire d’une agence, l’agence ferme aussi. Son site et ses voitures disparaissent.',
    mine: 'Ce compte :', password: 'Votre mot de passe', why: 'Pourquoi partez-vous ? (facultatif)', sure: 'Je comprends que c’est définitif.', button: 'Supprimer mon compte',
    wrong: 'Le mot de passe n’est pas bon.', busy: 'Une location n’est pas terminée. Terminez-la ou annulez-la d’abord, puis revenez.', admin: 'Le compte de l’administrateur CarHub ne se supprime pas ici.', failed: 'Cela n’a pas marché. Réessayez dans un moment.',
    done: 'Votre compte est supprimé', doneText: 'Merci d’avoir utilisé CarHub.',
    out: 'Connectez-vous d’abord', login: 'Se connecter', outText: 'Connectez-vous avec le compte à supprimer, puis revenez sur cette page.', noPassword: 'Vous ne pouvez plus vous connecter ? Écrivez-nous depuis l’email de votre compte. Nous répondons en deux jours ouvrés :',
  },
  ar: {
    title: 'حذف حسابي', intro: 'يمكنك إغلاق حسابك متى شئت. هذا مجاني وفوري.',
    goes: 'ما نحذفه', goesText: 'اسمك، وبريدك الإلكتروني، وكلمة السر، وصور أوراقك، وكل إذن بالاطلاع عليها.',
    stays: 'ما يجب أن يبقى', staysText: 'العقود والفواتير التي أنجزت من قبل. القانون يطلب من الوكالة الاحتفاظ بها. لا أحد يمكنه استعمالها للكتابة إليك.',
    owner: 'إذا كنت صاحب وكالة، تغلق الوكالة أيضًا. يختفي موقعها وتختفي سياراتها.',
    mine: 'هذا الحساب:', password: 'كلمة السر', why: 'لماذا تغادر؟ (اختياري)', sure: 'أفهم أنه لا يمكن التراجع عن هذا.', button: 'حذف حسابي',
    wrong: 'كلمة السر غير صحيحة.', busy: 'هناك كراء لم ينته بعد. أنهه أو ألغه أولًا، ثم عد إلى هنا.', admin: 'لا يمكن حذف حساب مدير CarHub من هنا.', failed: 'لم ينجح ذلك. حاول مرة أخرى بعد قليل.',
    done: 'تم حذف حسابك', doneText: 'شكرًا لاستعمالك CarHub.',
    out: 'سجل الدخول أولًا', login: 'تسجيل الدخول', outText: 'سجل الدخول بالحساب الذي تريد حذفه، ثم عد إلى هذه الصفحة.', noPassword: 'لا تستطيع تسجيل الدخول؟ اكتب لنا من البريد الإلكتروني لحسابك. نجيب خلال يومي عمل:',
  },
};

const field = 'mt-1.5 h-12 w-full rounded-xl border border-border bg-surface px-4 text-base font-normal text-foreground outline-none transition-colors focus:border-primary';

export default function AccountDeletionPage() {
  const locale = useLocale();
  const tx = useTx();
  const t = TEXT[isLocale(locale) ? locale : defaultLocale];
  const { user, logout } = useAuth();
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.delete('/auth/me', { data: { password, reason } });
      setDone(true);
      setTimeout(() => logout(), 4000);
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      setError(status === 401 ? t.wrong : status === 400 ? t.busy : status === 403 ? t.admin : t.failed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className="mx-auto max-w-3xl px-6 py-14 sm:py-20">
      <Link href="/landing" className="inline-flex items-center gap-2 text-sm text-text-muted hover:text-foreground">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {tx('Home')}
      </Link>
      <h1 className="mt-6 font-display text-4xl text-foreground sm:text-5xl">{t.title}</h1>
      <p className="mt-4 text-lg leading-relaxed text-text-muted">{t.intro}</p>

      {done ? (
        <div role="status" className="mt-10 rounded-2xl border border-hairline bg-surface p-8">
          <CheckCircle2 className="h-9 w-9 text-success" aria-hidden="true" />
          <h2 className="mt-4 text-xl font-semibold text-foreground">{t.done}</h2>
          <p className="mt-1 text-text-muted">{t.doneText}</p>
        </div>
      ) : (
        <>
          <section className="mt-10">
            <h2 className="text-xl font-semibold text-foreground">{t.goes}</h2>
            <p className="mt-3 leading-relaxed text-text-muted">{t.goesText}</p>
          </section>
          <section className="mt-8">
            <h2 className="text-xl font-semibold text-foreground">{t.stays}</h2>
            <p className="mt-3 leading-relaxed text-text-muted">{t.staysText}</p>
          </section>

          {user ? (
            <form onSubmit={remove} className="mt-10 space-y-5 rounded-2xl border border-hairline bg-surface p-6 sm:p-8">
              <p className="text-foreground">{t.mine} <strong dir="ltr" className="break-all">{user.email}</strong></p>
              {user.role === 'OWNER' && <p className="rounded-xl bg-danger/10 p-4 text-sm font-medium text-danger">{t.owner}</p>}
              <label className="block text-sm font-medium text-foreground">
                {t.password}
                <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
              </label>
              <label className="block text-sm font-medium text-foreground">
                {t.why}
                <input type="text" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
              </label>
              <label className="flex cursor-pointer items-start gap-3 text-sm text-foreground">
                <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 h-5 w-5 accent-primary" />
                {t.sure}
              </label>
              {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
              <Button type="submit" variant="danger" size="lg" disabled={!sure || !password} isLoading={saving}>
                <Trash2 className="h-4 w-4" /> {t.button}
              </Button>
            </form>
          ) : (
            <section className="mt-10 rounded-2xl border border-hairline bg-surface p-6 sm:p-8">
              <h2 className="text-xl font-semibold text-foreground">{t.out}</h2>
              <p className="mt-2 leading-relaxed text-text-muted">{t.outText}</p>
              <Link href="/login" className="mt-5 inline-flex h-12 items-center rounded-xl bg-primary px-6 font-semibold text-white hover:bg-primary/90">{t.login}</Link>
              <p className="mt-6 border-t border-hairline pt-5 text-sm leading-relaxed text-text-muted">
                {t.noPassword} <a href={`mailto:${MAIL}`} dir="ltr" className="font-semibold text-primary underline">{MAIL}</a>
              </p>
            </section>
          )}
        </>
      )}
    </article>
  );
}
