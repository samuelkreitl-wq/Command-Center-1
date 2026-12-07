import { ArrowRight, LockKeyhole } from 'lucide-react';
import { Link } from 'wouter';
import { useState } from 'react';
import { BrandMark } from '@/components/app-shell';

export default function AuthPage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const isSignIn = mode === 'sign-in';

  return (
    <main className="auth-page">
      <div className="auth-art">
        <Link href="/" className="flex items-center gap-3" data-testid="link-auth-brand"><BrandMark /><span className="brand-wordmark">command room</span></Link>
        <div className="auth-art-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> $3 / private workspace</p>
          <h1>The room is<br /><em>waiting.</em></h1>
          <p>Keep the important things close. Come back to a clearer day.</p>
        </div>
        <div className="auth-art-footer"><span>12 domains</span><span>one operator</span><span>your signal</span></div>
      </div>
      <div className="auth-form-side">
        <div className="auth-form-wrap">
          <div className="mobile-auth-brand"><BrandMark /></div>
          <span className="auth-overline">{isSignIn ? 'Welcome back' : 'Start here'}</span>
          <h2>{isSignIn ? 'Enter the room.' : 'Make it yours.'}</h2>
          <p className="auth-subtitle">{isSignIn ? 'Your command center is ready when you are.' : 'A quiet place for your loudest ideas.'}</p>
          {submitted ? (
            <div className="auth-success" data-testid="status-auth-success">
              <div className="success-mark">✓</div>
              <h3>Check your inbox.</h3>
              <p>We sent a secure link to <strong>{email}</strong>. Your room is close.</p>
              <button className="button button-primary w-full" onClick={() => setSubmitted(false)} data-testid="button-auth-edit-email">Use another email</button>
            </div>
          ) : (
            <form onSubmit={(event) => { event.preventDefault(); if (email.trim()) setSubmitted(true); }} className="auth-form">
              <label htmlFor="auth-email">Email address</label>
              <input id="auth-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@somewhere.good" required data-testid="input-auth-email" />
              {!isSignIn && <label className="auth-check"><input type="checkbox" defaultChecked /> <span>I’m building this room for myself.</span></label>}
              <button className="button button-primary w-full" type="submit" data-testid="button-auth-submit">{isSignIn ? 'Continue to command room' : 'Create my command room'} <ArrowRight size={16} /></button>
            </form>
          )}
          <div className="auth-divider"><span /> or <span /></div>
          <button className="button button-outline w-full" onClick={() => setSubmitted(true)} data-testid="button-auth-demo">Continue with a demo room</button>
          <p className="auth-legal"><LockKeyhole size={12} /> Your workspace is private and yours alone.</p>
          <p className="auth-switch">{isSignIn ? 'New to command room?' : 'Already have a room?'} <Link href={isSignIn ? '/sign-up' : '/sign-in'} data-testid="link-auth-switch">{isSignIn ? 'Create one' : 'Sign in'}</Link></p>
        </div>
      </div>
    </main>
  );
}
