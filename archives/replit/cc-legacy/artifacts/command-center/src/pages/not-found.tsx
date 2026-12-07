import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'wouter';

export default function NotFound() {
  return <main className="not-found-page"><div className="not-found-mark"><Compass size={24} /></div><span className="eyebrow"><span className="eyebrow-line" /> signal lost / 404</span><h1>This room<br /><em>doesn’t exist.</em></h1><p>That address isn’t part of the command center. Let’s get you back to a useful surface.</p><Link href="/" className="button button-primary" data-testid="link-not-found-home"><ArrowLeft size={16} /> Return home</Link></main>;
}
