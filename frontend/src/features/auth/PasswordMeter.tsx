import { passwordStrength } from './passwordStrength';

/** Four-step strength bar plus a one-line hint, shown under a new-password field.
 *  Point the input's aria-describedby at `id` so screen readers hear the hint. */
export default function PasswordMeter({ id, password, email, emptyHint }: {
  id: string;
  password: string;
  email?: string;
  emptyHint?: string;
}) {
  const strength = passwordStrength(password, email);
  return (
    <>
      <div className="pw-meter" data-score={password ? strength.score : undefined} aria-hidden="true">
        <i /><i /><i /><i />
      </div>
      <p className="pw-hint" id={id} aria-live="polite">
        {password
          ? <><strong>{strength.label}.</strong> {strength.hint}</>
          : emptyHint ?? 'Tip: a short phrase of unrelated words works well.'}
      </p>
    </>
  );
}
