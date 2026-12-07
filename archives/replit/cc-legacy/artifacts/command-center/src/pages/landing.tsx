import { ArrowRight, Check, Command, LockKeyhole, Sparkles } from 'lucide-react';
import { Link } from 'wouter';
import { BrandMark } from '@/components/app-shell';

export default function Landing() {
  return (
    <main className="landing-page">
      <nav className="landing-nav">
        <Link href="/" className="flex items-center gap-3" data-testid="link-landing-brand"><BrandMark /><span className="brand-wordmark landing-wordmark">command room</span></Link>
        <div className="flex items-center gap-3">
          <Link href="/sign-in" className="text-link" data-testid="link-sign-in">Sign in</Link>
          <Link href="/sign-up" className="landing-nav-cta" data-testid="link-sign-up">Open your room <ArrowRight size={15} /></Link>
        </div>
      </nav>

      <section className="landing-hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> one room, every signal</div>
          <h1>Your day,<br /><em>in formation.</em></h1>
          <p className="hero-lede">A personal command center for the work, money, questions, and decisions that deserve your full attention.</p>
          <div className="hero-actions">
            <Link href="/sign-up" className="button button-primary" data-testid="button-start-command-center">Enter the command room <ArrowRight size={17} /></Link>
            <span className="hero-note"><LockKeyhole size={14} /> private by design</span>
          </div>
        </div>
        <div className="hero-orbit" aria-label="Command room preview">
          <div className="orbit-ring ring-one" />
          <div className="orbit-ring ring-two" />
          <div className="orbit-core"><BrandMark /><span>your signal<br />is the system</span></div>
          <div className="orbit-node node-one"><span className="node-dot amber" />Projects <b>04</b></div>
          <div className="orbit-node node-two"><span className="node-dot violet" />Research <b>07</b></div>
          <div className="orbit-node node-three"><span className="node-dot coral" />Money <b>$12.4k</b></div>
          <div className="orbit-node node-four"><span className="node-dot green" />BTC15 <b>2039</b></div>
        </div>
      </section>

      <section className="landing-strip">
        <div><span className="strip-number">12</span><span>domains in one view</span></div>
        <div><span className="strip-number">01</span><span>operator at the center</span></div>
        <div><span className="strip-number">∞</span><span>context retained</span></div>
      </section>

      <section className="landing-manifesto">
        <div className="manifesto-label">The premise</div>
        <div>
          <h2>Less switching.<br /><span>More becoming.</span></h2>
          <p>The best operating systems are personal. Command room gives every open loop a place to land, then makes the next move obvious.</p>
          <Link href="/sign-up" className="quiet-link" data-testid="link-manifesto-cta">Build your starting view <ArrowRight size={15} /></Link>
        </div>
      </section>

      <section className="landing-features">
        <div className="feature-panel feature-dark">
          <div className="feature-icon"><Command size={18} /></div>
          <span className="feature-index">01 / command</span>
          <h3>A signal, not a feed.</h3>
          <p>Start each day with what moved, what matters, and where your attention will compound.</p>
        </div>
        <div className="feature-panel feature-yellow">
          <div className="feature-icon"><Sparkles size={18} /></div>
          <span className="feature-index">02 / operator</span>
          <h3>Thinking with traction.</h3>
          <p>Capture questions, ask the assistant, and leave every conversation more useful than you found it.</p>
        </div>
        <div className="feature-panel feature-paper">
          <div className="feature-icon"><Check size={18} /></div>
          <span className="feature-index">03 / ledger</span>
          <h3>Make the invisible visible.</h3>
          <p>Decisions, money, and momentum become a record you can actually learn from.</p>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="flex items-center gap-3"><BrandMark /><span className="brand-wordmark landing-wordmark">command room</span></div>
        <span>Built for the long game.</span>
      </footer>
    </main>
  );
}
