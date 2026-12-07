import { useState } from "react";
import { ArrowRight, Check, Clipboard, Eye, EyeOff, RotateCcw, ShieldAlert, Shuffle } from "lucide-react";
import "./witness-studio.css";

type Lab = "properties" | "cave" | "leak" | "gate";
type Exit = "Left" | "Right";
type Round = { id: number; challenge: Exit; accepted: boolean };
type ProofResult = { accepted: boolean; id: string };

const labs: Array<{ id: Lab; number: string; label: string }> = [
  { id: "properties", number: "01", label: "Properties" },
  { id: "cave", number: "02", label: "Cave" },
  { id: "leak", number: "03", label: "Leak" },
  { id: "gate", number: "04", label: "Gate" },
];

const pickExit = (): Exit => (Math.random() < 0.5 ? "Left" : "Right");
const initialChallenges = Array.from({ length: 6 }, () => pickExit());

function WitnessStudio() {
  const [activeLab, setActiveLab] = useState<Lab>("properties");
  const [bluffing, setBluffing] = useState(false);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [peggyLocation, setPeggyLocation] = useState<Exit | "Outside" | "Door">("Outside");
  const [peggyEntered, setPeggyEntered] = useState(false);
  const [entryPath, setEntryPath] = useState<Exit>("Left");
  const [copyStatus, setCopyStatus] = useState("");
  const [secret, setSecret] = useState("orchid");
  const [challenges, setChallenges] = useState<Exit[]>(initialChallenges);
  const [birthDate, setBirthDate] = useState("2000-01-15");
  const [seatVisible, setSeatVisible] = useState(true);
  const [proofResult, setProofResult] = useState<ProofResult | null>(null);

  const enterCave = () => {
    setRounds([]);
    setPeggyLocation("Outside");
    setPeggyEntered(false);
    setCopyStatus("");
    setActiveLab("cave");
  };

  const enterPeggy = () => {
    setEntryPath(pickExit());
    setPeggyLocation("Door");
    setPeggyEntered(true);
  };

  const runRound = (challenge: Exit | "Random") => {
    if (!peggyEntered) return;
    const calledExit = challenge === "Random" ? pickExit() : challenge;
    const appeared = bluffing ? entryPath : calledExit;
    const accepted = appeared === calledExit;
    setPeggyLocation(appeared);
    setRounds((current) => [...current, { id: current.length + 1, challenge: calledExit, accepted }]);
    setPeggyEntered(false);
    setCopyStatus("");
  };

  const copyTranscript = async () => {
    const transcript = rounds.length
      ? rounds.map((round) => `Round ${round.id} — Challenge: ${round.challenge}. Verifier: ${round.accepted ? "accepts" : "rejects"}.`).join("\n")
      : "No rounds yet.";
    const safeCopy = `${transcript}\nWord was never spoken.`;
    try {
      await navigator.clipboard.writeText(safeCopy);
      setCopyStatus("Transcript copied. The word was never spoken.");
    } catch {
      setCopyStatus("Clipboard unavailable. The word was never spoken; no secret is included here.");
    }
  };

  const generateLeak = () => setChallenges(Array.from({ length: 6 }, () => pickExit()));

  const constructProof = () => {
    const [year, month, day] = birthDate.split("-").map(Number);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    const dateIsValid = /^\d{4}-\d{2}-\d{2}$/.test(birthDate)
      && Number.isInteger(year)
      && !Number.isNaN(parsedDate.getTime())
      && parsedDate.toISOString().slice(0, 10) === birthDate;
    const accepted = dateIsValid && birthDate <= "2008-09-09";
    setProofResult({ accepted, id: Math.random().toString(36).slice(2, 8).toUpperCase() });
  };

  return (
    <section className="witness-root" data-testid="witness-studio">
      <header className="witness-masthead">
        <div className="witness-brand">
          <span className="witness-mark" aria-hidden="true"><span /></span>
          <div>
            <p className="witness-overline">Command Center / Learning room</p>
            <h1>Witness</h1>
            <p className="witness-tagline">Prove it. Don't show it.</p>
          </div>
        </div>
        <div className="witness-local"><span className="local-indicator" /> Browser only <i>·</i> Nothing saved</div>
      </header>

      <div className="witness-introline">
        <p>A small laboratory for claims, secrets, and what a verifier can learn.</p>
        <span>TEACHING CUT <b>01—04</b></span>
      </div>

      <nav className="witness-nav" aria-label="Teaching labs" data-testid="nav-labs">
        {labs.map((lab) => (
          <button
            type="button"
            key={lab.id}
            onClick={() => setActiveLab(lab.id)}
            className={activeLab === lab.id ? "is-current" : ""}
            aria-current={activeLab === lab.id ? "page" : undefined}
            data-testid={`nav-${lab.id}`}
          >
            <span>{lab.number}</span>{lab.label}<ArrowRight aria-hidden="true" />
          </button>
        ))}
      </nav>

      <main className="witness-main">
        {activeLab === "properties" && (
          <div className="witness-page properties-page">
            <div className="page-rail"><span>FOUNDATIONS</span><span>01 / 04</span></div>
            <div className="property-hero">
              <p className="section-kicker">The shape of a proof</p>
              <h2>A proof is a conversation that settles a claim and leaves the secret where it was.</h2>
              <div className="hero-rule"><span /></div>
              <p className="hero-note">Three properties describe what that conversation should accomplish.</p>
            </div>
            <div className="property-list" data-testid="properties-list">
              <article className="property-item">
                <span className="property-index">A</span>
                <div><h3>Complete</h3><p>An honest prover who knows the witness is accepted.</p></div>
                <span className="property-mark" aria-label="Honest prover accepted"><Check /></span>
              </article>
              <article className="property-item">
                <span className="property-index">B</span>
                <div><h3>Sound</h3><p>A liar is caught, except with a chance that can be driven toward zero by repeating the test.</p></div>
                <span className="property-mark property-mark-outline" aria-hidden="true">↗</span>
              </article>
              <article className="property-item">
                <span className="property-index">C</span>
                <div><h3>Zero knowledge</h3><p>The transcript does not contain the witness.</p></div>
                <span className="property-mark property-mark-outline" aria-hidden="true">—</span>
              </article>
            </div>
            <div className="properties-footer">
              <p>One claim. A changing challenge. No secret in the record.</p>
              <button className="witness-button witness-button-dark" onClick={enterCave} data-testid="button-enter-cave">
                Enter the cave <ArrowRight aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {activeLab === "cave" && (
          <div className="witness-page">
            <div className="page-rail"><span>INTERACTIVE PARABLE / ALI BABA’S CAVE</span><span>02 / 04</span></div>
            <div className="lab-heading">
              <div><p className="section-kicker">You are Victor</p><h2>Ask for an exit.</h2></div>
              <p>Peggy claims to know the door-word. She enters the cave; you call which path she must return from.</p>
            </div>
            <div className="cave-layout">
              <div className="cave-left">
                <div className="cave-diagram" data-testid="cave-diagram">
                  <div className={`cave-person ${peggyLocation !== "Outside" ? "inside" : ""}`} data-testid="peggy-location">
                    <span className="person-dot" />
                    <strong>Peggy</strong><small>{peggyEntered ? "at the door" : peggyLocation === "Outside" ? "waiting outside" : `at ${peggyLocation.toLowerCase()} exit`}</small>
                  </div>
                  <svg className="cave-lines" viewBox="0 0 600 260" role="img" aria-label="Cave branches from the entrance to left and right exits">
                    <path d="M94 134 H200 Q233 134 256 111 L324 44 Q345 24 376 24 H504" />
                    <path d="M200 134 Q233 134 256 157 L324 224 Q345 244 376 244 H504" />
                    <path d="M200 134 H347" className="cave-door-line" />
                    <circle cx="200" cy="134" r="6" />
                    <rect x="334" y="116" width="26" height="36" rx="2" className="cave-door" />
                  </svg>
                  <span className="cave-label cave-entrance">ENTRANCE</span>
                  <span className="cave-label cave-door-label">DOOR</span>
                  <span className="cave-label cave-left-label">LEFT</span>
                  <span className="cave-label cave-right-label">RIGHT</span>
                  <span className={`cave-location cave-location-${peggyLocation.toLowerCase()}`} aria-hidden="true" />
                </div>
                <div className="cave-controls">
                  <div className="control-copy">
                    <span className="section-kicker">Your challenge</span>
                    <p>{peggyEntered ? "Peggy is inside. Call an exit." : "Have Peggy enter, then call an exit."}</p>
                  </div>
                  <div className="challenge-buttons">
                    {!peggyEntered && <button onClick={enterPeggy} data-testid="button-peggy-enters">Peggy enters</button>}
                    <button onClick={() => runRound("Left")} disabled={!peggyEntered} data-testid="button-call-left">Left</button>
                    <button onClick={() => runRound("Right")} disabled={!peggyEntered} data-testid="button-call-right">Right</button>
                    <button onClick={() => runRound("Random")} disabled={!peggyEntered} data-testid="button-call-random"><Shuffle /> Random</button>
                  </div>
                </div>
                <label className="bluff-switch" data-testid="bluff-control">
                  <input type="checkbox" checked={bluffing} onChange={(event) => { setBluffing(event.target.checked); setPeggyLocation("Outside"); setPeggyEntered(false); }} data-testid="toggle-bluff" />
                  <span className="switch-track" aria-hidden="true"><span /></span>
                  <span><strong>Peggy is bluffing</strong><small>She picked one path at random and cannot open the door.</small></span>
                  <span className={`mode-tag ${bluffing ? "mode-on" : ""}`}>{bluffing ? "BLUFF" : "HONEST"}</span>
                </label>
                <div className="cave-note"><ShieldAlert aria-hidden="true" /><p>In bluff mode Peggy survives each challenge with probability 1/2. This is a simulation, not cryptographic soundness.</p></div>
              </div>
              <aside className="transcript-panel" aria-label="Cave transcript">
                <div className="transcript-head">
                  <div><span className="section-kicker">Public record</span><h3>Transcript</h3></div>
                  <button className="icon-text-button" onClick={copyTranscript} data-testid="button-copy-transcript"><Clipboard /> Copy</button>
                </div>
                <div className="round-list" data-testid="transcript-rounds" aria-live="polite">
                  {rounds.length === 0 ? (
                    <div className="transcript-empty"><span>—</span><p>Rounds will appear here.<br />No word is recorded.</p></div>
                  ) : rounds.map((round) => (
                    <div className="round-row" key={round.id} data-testid={`round-${round.id}`}>
                      <span className="round-number">{String(round.id).padStart(2, "0")}</span>
                      <span className="round-challenge">Challenge <b>{round.challenge}</b></span>
                      <span className={`round-verdict ${round.accepted ? "accepted" : "rejected"}`}>{round.accepted ? "accept" : "reject"}</span>
                    </div>
                  ))}
                </div>
                {copyStatus && <p className="copy-confirmation" role="status" data-testid="copy-status">{copyStatus}</p>}
                <div className="cave-metrics">
                  <div><span>Accepted</span><strong data-testid="accepted-count">{rounds.filter((round) => round.accepted).length}<i> / {rounds.length}</i></strong></div>
                  <div><span>Guesser survives n rounds</span><strong data-testid="survival-chance">1 / 2<sup>{rounds.length}</sup></strong></div>
                </div>
                  <button className="reset-button" onClick={() => { setRounds([]); setPeggyLocation("Outside"); setPeggyEntered(false); setCopyStatus(""); }} data-testid="button-reset-rounds">
                  <RotateCcw /> Reset rounds
                </button>
                <p className="transcript-foot">Challenge and verdict only. The word was never spoken.</p>
              </aside>
            </div>
          </div>
        )}

        {activeLab === "leak" && (
          <div className="witness-page">
            <div className="page-rail"><span>WHAT THE RECORD REVEALS</span><span>03 / 04</span></div>
            <div className="lab-heading">
              <div><p className="section-kicker">Same claim, different transcript</p><h2>Watch the secret leak.</h2></div>
              <p>A verifier wants to know whether Peggy knows the door-word. Compare a careless answer with a transcript that carries no word.</p>
            </div>
            <div className="leak-claim"><span>CLAIM</span><strong>“I know the door word.”</strong><span className="claim-status">TWO WAYS TO ANSWER</span></div>
            <div className="leak-input-row">
              <label htmlFor="secret-word">Peggy’s private word</label>
              <input id="secret-word" type="text" value={secret} onChange={(event) => setSecret(event.target.value)} autoComplete="off" data-testid="input-secret-word" />
              <button className="witness-button witness-button-dark" onClick={generateLeak} data-testid="button-generate-transcripts">Generate transcripts <ArrowRight /></button>
            </div>
            <div className="leak-grid" data-testid="leak-transcripts">
              <article className="leak-card naive-card">
                <div className="leak-card-head"><span className="leak-index">A</span><div><span className="section-kicker">Naive transcript</span><h3>Proof by disclosure</h3></div><span className="leak-badge">LEAKS</span></div>
                <div className="leak-paper">
                  <p><span>prover</span> I know the door word.</p>
                  <p className="revealed-word"><span>prover</span> The word is <strong data-testid="naive-secret">{secret || "—"}</strong>.</p>
                  <p><span>verifier</span> accepts.</p>
                </div>
                <p className="leak-caption">The claim is settled. The secret is now public.</p>
              </article>
              <article className="leak-card zk-card">
                <div className="leak-card-head"><span className="leak-index">B</span><div><span className="section-kicker">Zero-knowledge transcript</span><h3>Proof without disclosure</h3></div><span className="leak-badge">NO WORD</span></div>
                <div className="leak-paper zk-paper" data-testid="zk-transcript">
                  <p><span>claim</span> I know the door word.</p>
                  {challenges.map((challenge, index) => <p key={`${challenge}-${index}`}><span>challenge {String(index + 1).padStart(2, "0")}</span> {challenge} <b>— accepted</b></p>)}
                  <p className="zk-final">verifier: accepts. word never received.</p>
                </div>
                <p className="leak-caption">A verifier could have simulated this second transcript alone.</p>
              </article>
            </div>
            <div className="leak-footnote"><span>THE DISTINCTION</span><p>Both records end in acceptance. Only one reveals the witness. In a real protocol, the details of what can be simulated matter; this simple transcript is an illustration, not a proof system.</p></div>
          </div>
        )}

        {activeLab === "gate" && (
          <div className="witness-page">
            <div className="page-rail"><span>A STATEMENT, NOT A BIRTHDAY</span><span>04 / 04</span></div>
            <div className="lab-heading">
              <div><p className="section-kicker">A threshold statement</p><h2>Prove the boundary.</h2></div>
              <p>Imagine proving an age condition without handing over a date of birth. This teaching cut checks the date on this page.</p>
            </div>
            <div className="gate-layout">
              <div className="gate-input-panel">
                <div className="gate-panel-top"><span className="section-kicker">Witness seat</span><button className="icon-text-button" onClick={() => setSeatVisible((visible) => !visible)} aria-pressed={!seatVisible} data-testid="button-toggle-witness">
                  {seatVisible ? <><EyeOff /> Hide seat</> : <><Eye /> Show seat</>}
                </button></div>
                {seatVisible ? (
                  <div className="date-field">
                    <label htmlFor="birth-date">Date of birth</label>
                    <input id="birth-date" type="date" value={birthDate} onChange={(event) => { setBirthDate(event.target.value); setProofResult(null); }} data-testid="input-birth-date" />
                    <p>Kept in this browser tab; it is not sent or saved.</p>
                  </div>
                ) : (
                  <div className="seat-hidden" data-testid="witness-seat-hidden"><span>•••</span><p>Witness seat hidden from view</p></div>
                )}
                <button className="witness-button witness-button-dark construct-button" onClick={constructProof} data-testid="button-construct-proof">Construct teaching proof <ArrowRight /></button>
                <p className="cutoff-note">Explicit cutoff: <strong>2008-09-09</strong> or earlier.</p>
              </div>
              <div className="gate-proof-panel" data-testid="verifier-output">
                <div className="gate-panel-top"><span className="section-kicker">Verifier seat</span><span className="public-label">PUBLIC OUTPUT</span></div>
                <div className="statement-box"><span>STATEMENT</span><strong>I am at least 18 years old</strong></div>
                {proofResult ? (
                  <div className={`proof-result ${proofResult.accepted ? "proof-accepted" : "proof-rejected"}`} aria-live="polite" data-testid="proof-result">
                    <span className="result-symbol">{proofResult.accepted ? "✓" : "×"}</span>
                    <div><strong>{proofResult.accepted ? "Accept" : "Reject"}</strong><p>Proof ID · {proofResult.id}</p></div>
                  </div>
                ) : (
                  <div className="proof-pending" data-testid="proof-pending"><span>—</span><p>Waiting for a proof</p></div>
                )}
                <div className="proof-public-note"><Check aria-hidden="true" /><span>date of birth: not in transcript.</span></div>
              </div>
            </div>
            <div className="gate-disclaimer" data-testid="gate-disclaimer"><ShieldAlert aria-hidden="true" /><p><strong>Teaching cut, not a real zero-knowledge circuit.</strong> The page itself checked the date against the supplied cutoff. No cryptographic soundness is claimed; no personal data leaves this browser.</p></div>
          </div>
        )}
      </main>
      <footer className="witness-footer"><span>WITNESS / LEARNING ROOM</span><span>Local simulation <b>·</b> No credentials <b>·</b> No persistence</span></footer>
    </section>
  );
}

export default WitnessStudio;
