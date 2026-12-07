import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ArrowRight,
  AudioLines,
  Check,
  ChevronRight,
  Circle,
  Disc3,
  ExternalLink,
  Headphones,
  Link2,
  Music2,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Waves,
} from 'lucide-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Link, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

const queryClient = new QueryClient();

type Track = { id: string; name: string; type: string; group: string; color: string };
type TrackRecipe = { trackId: string; devices: string[]; notes: string };
type Locator = { id: string; name: string; done: boolean };
type Workflow = { id: string; source: string; destination: string; steps: { title: string; detail: string }[]; note: string };
type ProviderLink = { id: string; name: string; category: string; url: string; accessType: 'manual-link'; description: string; color: string };

const tracks: Track[] = [
  { id: 'kick', name: 'KICK', type: 'Audio / MIDI', group: '01 / Drums', color: '#ce6547' },
  { id: 'snare', name: 'SNARE / CLAP', type: 'Audio / MIDI', group: '01 / Drums', color: '#db9871' },
  { id: 'hats', name: 'HATS / PERC', type: 'Audio / MIDI', group: '01 / Drums', color: '#e0bd69' },
  { id: 'drum-bus', name: 'DRUM BUS', type: 'Group', group: '01 / Drums', color: '#d67b59' },
  { id: 'bass', name: 'BASS', type: 'Audio / MIDI', group: '02 / Low end', color: '#738c72' },
  { id: 'chords', name: 'CHORDS / KEYS', type: 'MIDI', group: '03 / Harmony', color: '#678b84' },
  { id: 'lead', name: 'LEAD SYNTH', type: 'MIDI', group: '03 / Harmony', color: '#8ca99c' },
  { id: 'vocal', name: 'LEAD VOX', type: 'Audio', group: '04 / Vocals', color: '#ae88a0' },
  { id: 'double-adlib', name: 'DOUBLE / ADLIB VOX', type: 'Audio', group: '04 / Vocals', color: '#b98da6' },
  { id: 'bgv', name: 'BGV / HARMONY', type: 'Audio', group: '04 / Vocals', color: '#987590' },
  { id: 'vocal-bus', name: 'VOCALS BUS', type: 'Group', group: '04 / Vocals', color: '#a67e99' },
  { id: 'fx-risers', name: 'FX / RISERS / TEXTURE', type: 'Audio / MIDI', group: '05 / Effects', color: '#8e83a8' },
  { id: 'reverb-return', name: 'A · REVERB', type: 'Return', group: '06 / Returns', color: '#a4a78a' },
  { id: 'delay-return', name: 'A · DELAY', type: 'Return', group: '06 / Returns', color: '#8197a4' },
  { id: 'saturation-return', name: 'A · SATURATION', type: 'Return', group: '06 / Returns', color: '#cc906b' },
  { id: 'master', name: 'MASTER', type: 'Master', group: '07 / Output', color: '#b69b6c' },
];

const recipes: TrackRecipe[] = [
  { trackId: 'kick', devices: ['EQ Eight · clear sub rumble', 'Compressor · 0.1–1 ms attack · 4:1'], notes: 'Keep the sidechain off in the starter chain. Use Drum Buss on the group for transient shaping; leave headroom.' },
  { trackId: 'snare', devices: ['EQ Eight · clean mud', 'Compressor · medium release'], notes: 'Keep snare and clap separate when their timing or processing needs differ.' },
  { trackId: 'hats', devices: ['EQ Eight · gentle high-pass', 'Auto Pan · optional'], notes: 'Keep the high end controlled and leave space for vocal consonants.' },
  { trackId: 'drum-bus', devices: ['Drum Buss · Drive + Transients', 'Saturation return · light send'], notes: 'Group the kit here. Push Transients for punch, pull it back to soften attacks, and leave Crunch off unless you want a lo-fi texture.' },
  { trackId: 'bass', devices: ['EQ Eight · high-pass 30–40 Hz', 'Compressor · glue', 'Saturator · Soft Clip'], notes: 'Use low drive for harmonic weight. Keep the MIDI instrument replaceable and print audio before cross-DAW handoff.' },
  { trackId: 'chords', devices: ['Instrument / piano', 'EQ Eight · dip 2–4 kHz'], notes: 'Carve a little room for vocals. Send to reverb or delay returns and keep the dry signal higher than the wet.' },
  { trackId: 'lead', devices: ['Wavetable / preferred synth', 'EQ Eight · dip 2–4 kHz'], notes: 'Treat as a hook or counterline. Use the shared reverb and delay returns; keep a dry print for portability.' },
  { trackId: 'vocal', devices: ['Utility · consistent input level', 'Nuro Audio Xvox · if installed', 'EQ Eight · surgical cuts'], notes: 'Xvox / Xvox Pro is optional third-party software. Its compression can be the main vocal dynamics stage; keep the original take untouched.' },
  { trackId: 'double-adlib', devices: ['Utility · gain stage', 'Xvox or stock vocal chain', 'Reverb send · more than lead'], notes: 'Keep doubles and ad-libs separate from the lead so level, timing, and effects remain easy to change.' },
  { trackId: 'bgv', devices: ['EQ Eight · high-pass 150–200 Hz', 'Compressor · gentle', 'Reverb send · generous'], notes: 'Push backing vocals behind the lead with more reverb and less low end.' },
  { trackId: 'vocal-bus', devices: ['Light Glue Compressor · optional', 'Reverb / Delay sends'], notes: 'Group Lead Vox, Double / Adlib Vox, and BGV / Harmony here to keep the vocal mix together and the mixer easy to navigate.' },
  { trackId: 'fx-risers', devices: ['EQ Eight · remove buildup', 'Utility · gain trim'], notes: 'Keep risers, impacts, and texture separate so transitions can be automated without disturbing the music.' },
  { trackId: 'reverb-return', devices: ['Reverb · Hall or Room', 'Pre-delay · 15–25 ms'], notes: 'A shared stock reverb return keeps the dry/wet balance easy to automate.' },
  { trackId: 'delay-return', devices: ['Ping Pong or Simple Delay', 'Sync · 1/8 or dotted 1/4'], notes: 'Use a synchronized return so delay throws can be balanced per section.' },
  { trackId: 'saturation-return', devices: ['Saturator or light tape-style effect'], notes: 'Use as a parallel glue send from drums and bass; keep the dry signal intact.' },
  { trackId: 'master', devices: ['Utility · output trim', 'Metering'], notes: 'Leave headroom while writing. This is a session setup guide, not a mastering chain.' },
];

const initialLocators: Locator[] = [
  { id: 'intro', name: '01 — Intro', done: false },
  { id: 'verse-1', name: '02 — Verse 1', done: false },
  { id: 'pre-1', name: '03 — Pre', done: false },
  { id: 'chorus-1', name: '04 — Chorus 1', done: false },
  { id: 'verse-2', name: '05 — Verse 2', done: false },
  { id: 'pre-2', name: '06 — Pre 2', done: false },
  { id: 'chorus-2', name: '07 — Chorus 2', done: false },
  { id: 'bridge', name: '08 — Bridge', done: false },
  { id: 'final-chorus', name: '09 — Final Chorus', done: false },
  { id: 'outro', name: '10 — Outro', done: false },
];

const workflows: Workflow[] = [
  {
    id: 'bandlab-ableton',
    source: 'BandLab',
    destination: 'Ableton Live',
    steps: [
      { title: 'Export a clean mix and separate stems', detail: 'In BandLab Studio, use Download / Export and choose individual tracks when available. Export WAV at the session sample rate; include a full rough mix for reference.' },
      { title: 'Make every file start at bar 1', detail: 'Consolidate or export each part from the same song start, including silence before its first note. This keeps every stem aligned on import.' },
      { title: 'Name files before you move them', detail: 'Use 01_Kick, 02_Snare, 03_Bass… plus the song name and tempo. Keep MIDI files separate from audio stems.' },
      { title: 'Import into the template', detail: 'Unzip the export, drag stems into the matching tracks in Arrangement View, and set the project tempo to the BandLab tempo before auditioning.' },
      { title: 'Check alignment and save a new copy', detail: 'Compare the reference mix, confirm the downbeat and tail, then Save Live Set As with a new project name. This guide does not generate an .als file.' },
    ],
    note: 'BandLab exports can vary by plan and project type. If a separate-stem option is unavailable, export the mix and use the source project or a track-at-a-time solo export.',
  },
  {
    id: 'ableton-logic',
    source: 'Ableton Live',
    destination: 'Logic Pro',
    steps: [
      { title: 'Set the handoff range', detail: 'Select the whole song from bar 1 through the end of the reverb and delay tails. Note the exact tempo, meter, and sample rate in a text file.' },
      { title: 'Export grouped stems', detail: 'Use File → Export Audio/Video. Export individual tracks or grouped buses as 24-bit WAV, Normalize off, render start at the song start, and include return effects where needed.' },
      { title: 'Print MIDI parts too', detail: 'For editable instruments, drag each MIDI clip to the browser or export MIDI where supported. Include a matching audio print so Logic can play the part immediately.' },
      { title: 'Open the stem folder in Logic', detail: 'Create a new project at the same sample rate and tempo. Import all WAVs at bar 1 / project start; do not snap each stem to its first transient.' },
      { title: 'Verify before continuing', detail: 'Solo the reference and imported mix together, check the start and tail, then save a new Logic project alongside the handoff folder.' },
    ],
    note: 'A stereo stem print is the most reliable way to preserve instrument sound. MIDI alone may use a different patch or sound library in Logic.',
  },
  {
    id: 'logic-ableton',
    source: 'Logic Pro',
    destination: 'Ableton Live',
    steps: [
      { title: 'Choose a common start and end', detail: 'Set the cycle range from the first bar through the longest effect tail. Write down tempo, meter, sample rate, and any tempo changes.' },
      { title: 'Bounce audio stems from bar 1', detail: 'Use File → Export → All Tracks as Audio Files. Choose WAV / PCM, 24-bit, Normalize off, and include effect tails. Keep every region aligned to the same start.' },
      { title: 'Export MIDI for editable parts', detail: 'Export MIDI regions or drag them to the Finder. Include audio prints of software-instrument parts because plugin presets may not travel.' },
      { title: 'Import into Ableton', detail: 'Create a fresh Live Set at the same tempo. Drop every WAV at bar 1 in Arrangement View, then import MIDI onto separate MIDI tracks.' },
      { title: 'Match the session and archive', detail: 'Compare against the Logic reference, check tail alignment, and save as a new Live Set. Keep the original Logic project and a copy of all source exports.' },
    ],
    note: 'For tempo changes, export a tempo map or document the changes. A single fixed-tempo Live Set will not automatically recreate Logic’s tempo track.',
  },
];

const providers: ProviderLink[] = [
  { id: 'spotify', name: 'Spotify', category: 'Listen & reference', url: 'https://open.spotify.com/', accessType: 'manual-link', description: 'Open your listening library or playlist references in Spotify.', color: '#47745b' },
  { id: 'soundcloud', name: 'SoundCloud', category: 'Share & discover', url: 'https://soundcloud.com/', accessType: 'manual-link', description: 'Visit your SoundCloud space to listen, share, and discover.', color: '#d36d40' },
  { id: 'distrokid', name: 'DistroKid', category: 'Release music', url: 'https://distrokid.com/', accessType: 'manual-link', description: 'Go to DistroKid for your music distribution workflow.', color: '#628773' },
  { id: 'bandlab', name: 'BandLab', category: 'Write anywhere', url: 'https://www.bandlab.com/', accessType: 'manual-link', description: 'Open BandLab Studio for browser-based sessions and collaboration.', color: '#4a8b83' },
  { id: 'soundbetter', name: 'SoundBetter', category: 'Find collaborators', url: 'https://soundbetter.com/', accessType: 'manual-link', description: 'Browse independent engineers, producers, and session musicians.', color: '#a26c8b' },
];

function readStored<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

function useLocalState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => readStored(key, fallback));
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // The workspace remains usable when browser storage is unavailable.
    }
  }, [key, value]);
  return [value, setValue] as const;
}

function Shell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const nav = [
    { href: '/', label: 'Session template', icon: Music2, id: 'home' },
    { href: '/handoffs', label: 'DAW handoffs', icon: ArrowLeftRight, id: 'handoffs' },
    { href: '/connections', label: 'Your links', icon: Link2, id: 'connections' },
  ];
  const pageLabel = nav.find((item) => item.href === location)?.label ?? 'Studio';
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand" data-testid="link-brand-home">
          <span className="brand-mark"><AudioLines size={19} strokeWidth={2.2} /></span>
          <span><span className="brand-name">Finish the Song</span><div className="brand-sub">your writing room</div></span>
        </Link>
        <div className="nav-label">Studio desk</div>
        <nav className="nav-list" aria-label="Main navigation">
          {nav.map(({ href, label, icon: Icon, id }) => (
            <Link key={id} href={href} className={`nav-link${location === href ? ' active' : ''}`} data-testid={`nav-${id}`}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-note">
          <div className="sidebar-note-label">A small reminder</div>
          <p>Make a little noise.<br />Then make it yours.</p>
          <small>IDEAS FIRST · POLISH LATER</small>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="crumb"><span>Finish the Song</span><ChevronRight size={12} /><strong>{pageLabel}</strong></div>
          <div className="top-meta"><span className="live-dot" /> LOCAL WORKSPACE <span>·</span> NO ACCOUNTS LINKED</div>
        </header>
        {children}
      </main>
    </div>
  );
}

function Home() {
  const [sessionName, setSessionName] = useLocalState('fts-session-name', 'Untitled idea');
  const [locators, setLocators] = useLocalState<Locator[]>('fts-locators-v2', initialLocators);
  const [expanded, setExpanded] = useState<string | null>(null);
  const completed = locators.filter((locator) => locator.done).length;
  const completion = Math.round((completed / locators.length) * 100);
  const groupedTracks = [...new Set(tracks.map((track) => track.group))];

  function newSession() {
    if ((sessionName.trim() && sessionName.trim() !== 'Untitled idea') || completed > 0) {
      const confirmed = window.confirm('Start a new session? This replaces the current session name and arrangement progress in this browser.');
      if (!confirmed) return;
    }
    setSessionName('Untitled idea');
    setLocators(initialLocators.map((locator) => ({ ...locator, done: false })));
    setExpanded(null);
  }

  function toggleLocator(id: string) {
    setLocators((current) => current.map((locator) => locator.id === id ? { ...locator, done: !locator.done } : locator));
  }

  return (
    <div className="page-wrap">
      <div className="eyebrow">The writing room · 01</div>
      <div className="hero-row">
        <h1 className="hero-title">A good idea<br />needs a <em>place to land.</em></h1>
        <p className="hero-copy">A reusable Ableton setup, a few places to begin, and a clear path when the song needs another room.</p>
      </div>
      <section className="session-bar" aria-label="Current session">
        <div className="session-label">Working on</div>
        <input className="session-field" aria-label="Session name" data-testid="input-session-name" value={sessionName} onChange={(event) => setSessionName(event.target.value)} placeholder="Name this session" />
        <span className="saved-state" data-testid="status-local-save"><Check size={13} /> SAVED HERE</span>
        <button className="button primary" type="button" onClick={newSession} data-testid="button-new-session"><Sparkles size={14} /> New session</button>
      </section>

      <div className="dashboard-grid">
        <section className="panel" aria-labelledby="template-title">
          <div className="panel-head">
            <div className="panel-heading"><span className="flow-icon" style={{ width: 34, height: 34 }}><SlidersHorizontal size={16} /></span><div><h2 id="template-title">Ableton session template</h2><p>Track order, groups &amp; starting recipes</p></div></div>
            <span className="panel-index">10 TRACKS · 2 GROUPS · 3 RETURNS · MASTER</span>
          </div>
          <div className="timeline" aria-label="Suggested song arrangement" data-testid="content-arrangement-locator-map">
            <div className="timeline-top"><span>ARRANGEMENT SKETCH</span><span>4 / 4 · 8 BAR SECTIONS</span></div>
            <div className="timeline-track">
              {Array.from({ length: 16 }, (_, index) => <span key={index} className={`timeline-block${[0, 5, 11, 14].includes(index) ? ' accent' : ''}`} />)}
            </div>
            <div className="timeline-caption">{locators.map((locator) => <span key={locator.id}>{locator.name.split(' — ')[1].toUpperCase()}</span>)}</div>
          </div>
          <div className="track-list" data-testid="content-track-template">
            {groupedTracks.map((group) => (
              <div key={group}>
                <div className="group-label">{group}</div>
                {tracks.filter((track) => track.group === group).map((track) => {
                  const recipe = recipes.find((item) => item.trackId === track.id)!;
                  const isOpen = expanded === track.id;
                  return (
                    <div key={track.id}>
                      <button type="button" className="track-row" style={{ width: '100%', background: 'transparent', borderTop: 0, borderLeft: 0, borderRight: 0, textAlign: 'left', cursor: 'pointer' }} aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : track.id)} data-testid={`button-track-recipe-${track.id}`}>
                        <span className="track-color" style={{ '--track-color': track.color } as React.CSSProperties} />
                        <span className="track-main"><span className="track-name">{track.name}</span><span className="track-sub">{track.group.split(' / ')[1]}</span></span>
                        <span className="track-type">{track.type}</span>
                        <span className="icon-button" aria-hidden="true">{isOpen ? <ChevronRight size={15} style={{ transform: 'rotate(90deg)' }} /> : <ChevronRight size={15} />}</span>
                      </button>
                      {isOpen && <div className="recipe-expand" data-testid={`content-track-recipe-${track.id}`}><div className="recipe-label">Starting chain · {track.type.toLowerCase()}</div><div className="recipe-copy"><strong>{recipe.devices.join('  /  ')}</strong><br />{recipe.notes}</div></div>}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="footer-note" style={{ padding: '0 20px 17px' }}><span>SETUP GUIDE, NOT A GENERATED ABLETON FILE</span><span>01 / 01</span></div>
        </section>

        <div className="side-stack">
          <section className="panel progress-card" aria-label="Session progress">
            <div className="progress-kicker"><span>Session progress</span><Disc3 size={15} /></div>
            <div className="progress-number" data-testid="status-session-progress">{completion}<span style={{ fontSize: 22 }}>%</span></div>
            <div className="progress-copy" data-testid="text-locator-progress">{completed} of {locators.length} arrangement locators placed</div>
            <div className="progress-line"><div className="progress-fill" style={{ width: `${completion}%` }} /></div>
          </section>
          <section className="panel" aria-labelledby="locator-title">
            <div className="panel-head">
              <div className="panel-heading"><span className="panel-index">02</span><div><h2 id="locator-title">Arrangement locators</h2><p>A map, not a set of rules.</p></div></div>
              <button type="button" className="button quiet small" onClick={() => setLocators(initialLocators.map((locator) => ({ ...locator, done: false })))} data-testid="button-reset-locators" aria-label="Reset locators"><RotateCcw size={13} /></button>
            </div>
            <div className="locator-list">
              {locators.map((locator) => (
                <div key={locator.id} role="checkbox" aria-checked={locator.done} tabIndex={0} className={`locator-item${locator.done ? ' done' : ''}`} onClick={() => toggleLocator(locator.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleLocator(locator.id); } }} data-testid={`locator-${locator.id}`}>
                  <span className="check-box">{locator.done && <Check size={11} />}</span>
                  <span className="locator-name">{locator.name}</span>
                  <span className="locator-bar">{String(locators.indexOf(locator) + 1).padStart(2, '0')}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="panel" style={{ padding: '15px 17px' }} data-testid="content-template-note">
            <div className="panel-heading"><Headphones size={15} color="#9c6049" /><div><h2 style={{ fontSize: 12 }}>Keep the handoff kind</h2></div></div>
            <p style={{ color: '#81776a', fontSize: 10, lineHeight: 1.6, margin: '9px 0 0' }}>Print the parts that matter, keep MIDI when it helps, and give every file the same starting point.</p>
            <Link className="provider-link" href="/handoffs" data-testid="link-open-handoffs">See the handoff guides <ArrowRight size={13} /></Link>
          </section>
        </div>
      </div>
      <div className="footer-note"><span>YOUR TRACK PLAN &amp; CHECKLIST STAY IN THIS BROWSER</span><span>MAKE ROOM FOR THE ACCIDENT</span></div>
    </div>
  );
}

function Handoffs() {
  const [stepProgress, setStepProgress] = useLocalState<Record<string, boolean>>('fts-handoff-steps', {});
  function toggleStep(key: string) {
    setStepProgress((current) => ({ ...current, [key]: !current[key] }));
  }
  return (
    <div className="page-wrap">
      <div className="eyebrow">The handoff desk · 02</div>
      <div className="section-intro">
        <h1 className="section-title">Same song.<br /><em style={{ color: 'var(--tomato)' }}>New room.</em></h1>
        <p className="section-description">A practical checklist for moving between the tools you already use. Each handoff keeps the audio aligned and the musical context intact.</p>
      </div>
      <div className="notice" data-testid="content-handoff-safety-note"><Waves size={16} /><span><strong>Not a DAW connection.</strong> These are manual export and import steps. Menus can change between app versions; check your current version if an option is named differently.</span></div>
      <div className="flow-list">
        {workflows.map((workflow, workflowIndex) => {
          const done = workflow.steps.filter((_, stepIndex) => stepProgress[`${workflow.id}-${stepIndex}`]).length;
          return (
            <section className="panel flow-card" key={workflow.id} data-testid={`card-workflow-${workflow.id}`}>
              <div className="flow-top">
                <div className="flow-icon">{workflowIndex === 0 ? <ArrowLeftRight size={19} /> : workflowIndex === 1 ? <AudioLines size={19} /> : <Waves size={19} />}</div>
                <div><h2 className="flow-title">{workflow.source} <ArrowRight size={13} style={{ display: 'inline', margin: '0 5px', verticalAlign: 'middle', color: '#aa9e8e' }} /> {workflow.destination}</h2><p className="flow-subtitle">Audio stems, alignment &amp; editable parts</p></div>
                <div className="flow-route"><span>{String(done).padStart(2, '0')} / {workflow.steps.length} DONE</span></div>
              </div>
              <div className="flow-steps">
                {workflow.steps.map((step, stepIndex) => {
                  const key = `${workflow.id}-${stepIndex}`;
                  const isDone = Boolean(stepProgress[key]);
                  return (
                    <div key={key} className={`flow-step${isDone ? ' done' : ''}`} data-testid={`step-${workflow.id}-${stepIndex}`}>
                      <span className="step-number">{isDone ? <Check size={12} /> : String(stepIndex + 1).padStart(2, '0')}</span>
                      <div className="step-content"><strong>{step.title}</strong><span>{step.detail}</span></div>
                      <button type="button" className="step-toggle" onClick={() => toggleStep(key)} aria-label={`${isDone ? 'Mark incomplete' : 'Mark complete'}: ${step.title}`} data-testid={`button-toggle-step-${workflow.id}-${stepIndex}`}>{isDone ? <Check size={16} /> : <Circle size={16} />}</button>
                    </div>
                  );
                })}
              </div>
              <div className="handoff-note"><strong>Worth knowing</strong> · {workflow.note}</div>
            </section>
          );
        })}
      </div>
      <div className="footer-note"><span>STEMS TRAVEL BETTER THAN PLUGINS</span><span>ALIGN EVERY EXPORT FROM BAR 1</span></div>
    </div>
  );
}

function Connections() {
  const ProviderIcon = ({ id }: { id: string }) => id === 'spotify' ? <Disc3 size={18} /> : id === 'bandlab' ? <AudioLines size={18} /> : id === 'soundcloud' ? <Waves size={18} /> : id === 'distrokid' ? <Music2 size={18} /> : <Headphones size={18} />;
  return (
    <div className="page-wrap">
      <div className="eyebrow">Out in the world · 03</div>
      <div className="section-intro">
        <h1 className="section-title">Your music,<br /><em style={{ color: 'var(--tomato)' }}>your people.</em></h1>
        <p className="section-description">A small shelf of useful places around your creative practice. Each one opens the provider’s official site in a new tab.</p>
      </div>
      <div className="notice" data-testid="content-manual-links-notice"><Link2 size={16} /><span><strong>Manual links only.</strong> Finish the Song does not connect accounts, read provider data, or store credentials. Nothing here indicates an authenticated or connected state.</span></div>
      <div className="provider-grid">
        {providers.map((provider) => (
          <article className="panel provider-card" key={provider.id} data-testid={`card-provider-${provider.id}`}>
            <div className="provider-top">
              <span className="provider-icon" style={{ '--provider-color': provider.color } as React.CSSProperties}><ProviderIcon id={provider.id} /></span>
              <span className="manual-tag"><Circle size={7} /> Manual link</span>
            </div>
            <h2>{provider.name}</h2>
            <p>{provider.description}</p>
            <a className="provider-link" href={provider.url} target="_blank" rel="noopener noreferrer" data-testid={`link-provider-${provider.id}`}>
              Open {provider.name} <ExternalLink size={13} />
            </a>
            <span data-testid={`status-provider-${provider.id}`} style={{ display: 'none' }}>{provider.accessType}</span>
          </article>
        ))}
      </div>
      <div className="footer-note"><span>OFFICIAL SITES · OPEN IN A NEW TAB</span><span>NO ACCOUNT ACCESS REQUESTED</span></div>
    </div>
  );
}

function Router() {
  return (
    <RoutedErrorBoundary>
      <Shell>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/handoffs" component={Handoffs} />
          <Route path="/connections" component={Connections} />
          <Route component={NotFound} />
        </Switch>
      </Shell>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
