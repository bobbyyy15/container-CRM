import { passwordStrength } from './passwordStrength';

/** Four-step strength bar plus a one-line hint naming what to add next.
 *  Point the input's aria-describedby at `id` so screen readers hear the hint. */
export default function PasswordMeter({ id, password, email }: {
  id: string;
  password: string;
  email?: string;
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
          : 'Use a mix of letters, numbers and symbols.'}
      </p>
    </>
  );
}
