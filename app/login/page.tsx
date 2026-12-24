import { Flash } from '@/components/ui';
import { signIn } from './actions';

export default function LoginPage({ searchParams }: { searchParams: { err?: string; msg?: string } }) {
  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-brand">Law Firm Platform</div>
        <h1>Welcome back</h1>
        <p className="muted small">Sign in to your practice workspace. Accounts are created by your administrator.</p>
        <Flash err={searchParams.err} msg={searchParams.msg} />
        <form action={signIn} className="stack">
          <label>
            <span>Email</span>
            <input name="email" type="email" required autoComplete="email" />
          </label>
          <label>
            <span>Password</span>
            <input name="password" type="password" required autoComplete="current-password" />
          </label>
          <button type="submit">Sign in</button>
        </form>
      </div>
    </div>
  );
}
