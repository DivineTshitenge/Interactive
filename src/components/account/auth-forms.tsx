"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAccount } from "@/components/providers/account-provider";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { routes } from "@/config/site";
import { getAccountProgress } from "@/data/progress";
import { DISPLAY_NAME_MAX, DISPLAY_NAME_MIN, normalizeDisplayName } from "@/data/supabase/profile-repository";
import { PASSWORD_MIN, safeRedirect } from "@/services/auth/account";
import { authFailure } from "@/services/auth/errors";
import { AuthCard, TextLink } from "./auth-card";
import { formValues, useAction } from "./use-action";

const nextParam = () => new URLSearchParams(window.location.search).get("suite");
const withNext = (path: string) => {
  const next = nextParam();
  return next ? `${path}?suite=${encodeURIComponent(next)}` : path;
};

/** Après connexion : la bibliothèque s'il y a des parties à reprendre, sinon la destination prévue. */
function useAfterSignIn() {
  const router = useRouter();
  const { service } = useAccount();
  return async () => {
    const id = service?.getState().account?.id;
    const hasLocal = id ? await getAccountProgress()?.migration.hasLocal(id) : false;
    router.replace(hasLocal ? routes.library : safeRedirect(nextParam(), routes.profile));
  };
}

function EmailField(props: { defaultValue?: string }) {
  return <Field label="Adresse e-mail" name="email" type="email" autoComplete="email" required {...props} />;
}

function NameField({ defaultValue }: { defaultValue?: string }) {
  return <Field label="Nom de joueur" name="name" autoComplete="nickname" required minLength={DISPLAY_NAME_MIN} maxLength={DISPLAY_NAME_MAX} defaultValue={defaultValue} />;
}

function NewPasswordFields() {
  return (
    <>
      <Field label="Mot de passe" name="password" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} hint={`${PASSWORD_MIN} caractères minimum.`} />
      <Field label="Confirmer le mot de passe" name="confirm" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} />
    </>
  );
}

const mismatch = { code: "mismatch", message: "Les deux mots de passe ne correspondent pas." };

function AlreadySignedIn() {
  const { account } = useAccount();
  return (
    <>
      <p className="text-center text-sm text-cream-300">Vous êtes connecté avec {account?.email}.</p>
      <ButtonLink href={safeRedirect(nextParam(), routes.profile)}>Continuer</ButtonLink>
    </>
  );
}

export function GuestButton({ onDone, onBusy, className }: { onDone?: () => void; onBusy?: (busy: boolean) => void; className?: string }) {
  const { service } = useAccount();
  const action = useAction();
  const start = async () => {
    if (!service) return;
    onBusy?.(true);
    await action.run(service.signInAsGuest, onDone);
    onBusy?.(false);
  };
  return (
    <div className="flex flex-col gap-3">
      <Button variant="secondary" className={className} disabled={action.busy || !service} onClick={start}>
        {action.busy ? "Ouverture…" : "Continuer en invité"}
      </Button>
      {action.error && <FormMessage>{action.error.message}</FormMessage>}
    </div>
  );
}

function ResendButton({ email }: { email: string }) {
  const { service } = useAccount();
  const action = useAction();
  const [sent, setSent] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <Button variant="secondary" disabled={action.busy} onClick={() => service && action.run(() => service.resendConfirmation(email), () => setSent(true))}>
        Renvoyer l&apos;e-mail de confirmation
      </Button>
      {sent && !action.error && <FormMessage tone="success">Un nouvel e-mail a été envoyé.</FormMessage>}
      {action.error && <FormMessage>{action.error.message}</FormMessage>}
    </div>
  );
}

export function SignInScreen() {
  return <AuthCard title="Connexion"><SignInForm /></AuthCard>;
}

function SignInForm() {
  const { service, account } = useAccount();
  const action = useAction();
  const done = useAfterSignIn();
  const [email, setEmail] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [guestBusy, setGuestBusy] = useState(false);
  const finish = () => {
    setLeaving(true);
    void done();
  };

  if (leaving || ((action.busy || guestBusy) && account && (guestBusy || !account.isAnonymous))) return <p className="text-center text-sm text-cream-400" role="status">Connexion réussie…</p>;
  if (account && !account.isAnonymous) return <AlreadySignedIn />;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    const v = formValues(e);
    setEmail(v.email);
    if (service) void action.run(() => service.signIn(v.email, v.password), finish);
  };

  return (
    <>
      {account?.isAnonymous && <Notice>Vos parties d&apos;invité seront mises de côté. Vous pourrez les ajouter à ce compte après la connexion.</Notice>}
      <form onSubmit={submit} className="flex flex-col gap-4">
        <EmailField />
        <Field label="Mot de passe" name="password" type="password" autoComplete="current-password" required />
        <p className="-mt-1 text-right text-sm"><TextLink href={routes.forgotPassword}>Mot de passe oublié ?</TextLink></p>
        {action.error && <FormMessage>{action.error.message}</FormMessage>}
        <Button type="submit" disabled={action.busy}>{action.busy ? "Connexion…" : "Se connecter"}</Button>
      </form>
      {action.error?.code === "email_not_confirmed" && <ResendButton email={email} />}
      {!account && <GuestButton onDone={finish} onBusy={setGuestBusy} />}
      <p className="text-center text-sm text-cream-300">
        Pas encore de compte ? <TextLink href={withNext(routes.signUp)}>Créer un compte</TextLink>
      </p>
    </>
  );
}

export function SignUpScreen() {
  const { account } = useAccount();
  const [converting, setConverting] = useState(false);
  const conversion = !!account?.isAnonymous || !!account?.needsPassword || converting;
  return (
    <AuthCard title={conversion ? "Sécuriser mon compte" : "Créer un compte"} description={conversion ? "Votre progression d'invité restera attachée à ce compte." : "Retrouvez vos histoires sur tous vos appareils."}>
      {conversion ? <ConvertForm onStart={() => setConverting(true)} /> : <SignUpForm />}
    </AuthCard>
  );
}

function SignUpForm() {
  const { service, account } = useAccount();
  const action = useAction();
  const done = useAfterSignIn();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  if (leaving || (action.busy && account)) return <p className="text-center text-sm text-cream-400" role="status">Compte créé…</p>;
  if (account) return <AlreadySignedIn />;
  if (sentTo) {
    return (
      <>
        <FormMessage tone="success">Si cette adresse peut être utilisée, un lien de confirmation vient d&apos;être envoyé à {sentTo}. Ouvrez-le pour activer votre compte.</FormMessage>
        <ResendButton email={sentTo} />
        <p className="text-center text-sm"><TextLink href={routes.signIn}>Aller à la connexion</TextLink></p>
      </>
    );
  }

  const submit = (e: FormEvent<HTMLFormElement>) => {
    const v = formValues(e);
    const name = normalizeDisplayName(v.name);
    if (!name) return action.setError(authFailure("invalid_name"));
    if (v.password !== v.confirm) return action.setError(mismatch);
    if (service) {
      void action.run(() => service.signUp(v.email, v.password, name), ({ needsConfirmation }) => {
        if (needsConfirmation) setSentTo(v.email.trim());
        else {
          setLeaving(true);
          void done();
        }
      });
    }
  };

  return (
    <>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <NameField />
        <EmailField />
        <NewPasswordFields />
        {action.error && <FormMessage>{action.error.message}</FormMessage>}
        <Button type="submit" disabled={action.busy}>{action.busy ? "Création…" : "Créer mon compte"}</Button>
      </form>
      <p className="text-center text-sm text-cream-300">
        Déjà inscrit ? <TextLink href={withNext(routes.signIn)}>Se connecter</TextLink>
      </p>
    </>
  );
}

function ConvertForm({ onStart }: { onStart: () => void }) {
  const { service, account, profile, rename } = useAccount();
  const action = useAction();
  const check = useAction();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [stillPending, setStillPending] = useState(false);
  const [finished, setFinished] = useState(false);

  if (!service || !account) return null;
  if (finished) {
    return (
      <>
        <FormMessage tone="success">Votre compte est sécurisé. Toute votre progression est conservée.</FormMessage>
        <Button onClick={() => router.replace(safeRedirect(nextParam(), routes.profile))}>Continuer</Button>
      </>
    );
  }
  if (!account.isAnonymous) {
    return (
      <>
        <FormMessage tone="success">Adresse {account.email} associée. Choisissez maintenant un mot de passe.</FormMessage>
        <PasswordForm onDone={() => setFinished(true)} onStart={onStart} />
      </>
    );
  }
  if (account.pendingEmail && !editing) {
    return (
      <>
        <FormMessage tone="success">Un lien de confirmation a été envoyé à {account.pendingEmail}. Ouvrez-le, puis revenez ici pour choisir votre mot de passe.</FormMessage>
        {stillPending && <FormMessage>L&apos;adresse n&apos;est pas encore confirmée.</FormMessage>}
        {check.error && <FormMessage>{check.error.message}</FormMessage>}
        <Button disabled={check.busy} onClick={() => check.run(service.refreshUser, (a) => setStillPending(!!a?.isAnonymous))}>
          {check.busy ? "Vérification…" : "J'ai confirmé mon adresse"}
        </Button>
        <Button variant="ghost" onClick={() => setEditing(true)}>Renvoyer ou changer d&apos;adresse</Button>
      </>
    );
  }

  const submit = (e: FormEvent<HTMLFormElement>) => {
    const v = formValues(e);
    if (!normalizeDisplayName(v.name)) return action.setError(authFailure("invalid_name"));
    onStart();
    void action.run(
      async () => {
        const result = await service.convertGuest(v.email);
        if (result.ok) await rename(v.name);
        return result;
      },
      () => {
        setEditing(false);
        setStillPending(false);
      },
    );
  };
  const taken = action.error?.code === "email_exists" || action.error?.code === "user_already_exists";

  return (
    <>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <NameField defaultValue={profile.displayName === "Invité" ? "" : profile.displayName} />
        <EmailField defaultValue={account.pendingEmail ?? ""} />
        <p className="text-xs text-cream-400">Vous choisirez votre mot de passe une fois l&apos;adresse confirmée.</p>
        {action.error && <FormMessage>{action.error.message}{taken && " Connectez-vous à ce compte pour y ajouter vos parties."}</FormMessage>}
        <Button type="submit" disabled={action.busy}>{action.busy ? "Envoi…" : "Continuer"}</Button>
      </form>
      <p className="text-center text-sm text-cream-300">
        Déjà inscrit ? <TextLink href={withNext(routes.signIn)}>Se connecter</TextLink>
      </p>
    </>
  );
}

export function PasswordForm({ onDone, onStart, askCurrent = false }: { onDone: () => void; onStart?: () => void; askCurrent?: boolean }) {
  const { service } = useAccount();
  const action = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const v = formValues(e);
    if (v.password !== v.confirm) return action.setError(mismatch);
    onStart?.();
    if (service) void action.run(() => service.setPassword(v.password, v.current || undefined), onDone);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {askCurrent && <Field label="Mot de passe actuel" name="current" type="password" autoComplete="current-password" required />}
      <NewPasswordFields />
      {action.error && <FormMessage>{action.error.message}</FormMessage>}
      <Button type="submit" disabled={action.busy}>{action.busy ? "Enregistrement…" : "Enregistrer le mot de passe"}</Button>
    </form>
  );
}

export function ForgotPasswordScreen() {
  const { service } = useAccount();
  const action = useAction();
  const [sent, setSent] = useState(false);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const v = formValues(e);
    if (service) void action.run(() => service.requestPasswordReset(v.email), () => setSent(true));
  };
  return (
    <AuthCard title="Mot de passe oublié" description="Indiquez votre adresse e-mail pour recevoir un lien de réinitialisation.">
      {sent ? (
        <FormMessage tone="success">Si un compte correspond à cette adresse, vous allez recevoir un lien pour choisir un nouveau mot de passe.</FormMessage>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <EmailField />
          {action.error && <FormMessage>{action.error.message}</FormMessage>}
          <Button type="submit" disabled={action.busy}>{action.busy ? "Envoi…" : "Recevoir le lien"}</Button>
        </form>
      )}
      <p className="text-center text-sm"><TextLink href={routes.signIn}>Retour à la connexion</TextLink></p>
    </AuthCard>
  );
}

export function NewPasswordScreen() {
  const { service, account } = useAccount();
  const [done, setDone] = useState(false);
  return (
    <AuthCard title="Nouveau mot de passe">
      {done ? (
        <>
          <FormMessage tone="success">Votre mot de passe a été modifié.</FormMessage>
          <ButtonLink href={routes.profile}>Aller à mon profil</ButtonLink>
        </>
      ) : !account || account.isAnonymous ? (
        <>
          <FormMessage>{service?.getCallback()?.error?.message ?? "Ouvrez le lien reçu par e-mail pour choisir un nouveau mot de passe."}</FormMessage>
          <ButtonLink href={routes.forgotPassword}>Demander un nouveau lien</ButtonLink>
        </>
      ) : (
        <PasswordForm
          askCurrent={service?.getCallback()?.type !== "recovery" && !account.needsPassword}
          onDone={() => {
            service?.clearCallback();
            setDone(true);
          }}
        />
      )}
    </AuthCard>
  );
}

export function CallbackScreen() {
  const { service, account } = useAccount();
  const router = useRouter();
  const error = service?.getCallback()?.error ?? null;
  const finishConversion = !error && !!account?.needsPassword;

  useEffect(() => {
    if (finishConversion) router.replace(routes.signUp);
  }, [finishConversion, router]);

  return (
    <AuthCard title={error ? "Lien non valable" : "Confirmation"}>
      {error ? (
        <>
          <FormMessage>{error.message}</FormMessage>
          <ButtonLink href={account ? routes.profile : routes.signIn}>{account ? "Aller à mon profil" : "Aller à la connexion"}</ButtonLink>
          {!account && <p className="text-center text-sm"><TextLink href={routes.forgotPassword}>Mot de passe oublié ?</TextLink></p>}
        </>
      ) : finishConversion ? (
        <p className="text-center text-sm text-cream-400" role="status">Adresse confirmée…</p>
      ) : account ? (
        <>
          <FormMessage tone="success">Vous êtes connecté{account.email ? ` avec ${account.email}` : ""}.</FormMessage>
          <ButtonLink href={routes.library}>Voir ma bibliothèque</ButtonLink>
        </>
      ) : (
        <>
          <p className="text-center text-sm text-cream-300">Aucune session n&apos;est ouverte sur cet appareil.</p>
          <ButtonLink href={routes.signIn}>Se connecter</ButtonLink>
        </>
      )}
    </AuthCard>
  );
}
