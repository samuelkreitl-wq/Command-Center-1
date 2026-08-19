import type { Module } from '@workspace/api-client-react';

export type ModuleKey = Module;

export const MODULES = [
  { key: 'command-center', label: 'Command center', icon: '◈', eyebrow: 'The daily signal', description: 'One clear surface for everything that needs your attention.', accent: 'amber' },
  { key: 'ai-operator', label: 'AI Operator', icon: '⌁', eyebrow: 'Execution layer', description: 'Turn intent into the next clean action.', accent: 'violet' },
  { key: 'projects', label: 'Projects', icon: '↗', eyebrow: 'Work in motion', description: 'Keep meaningful work moving without losing the plot.', accent: 'coral' },
  { key: 'research', label: 'Research', icon: '⌕', eyebrow: 'Signal hunting', description: 'Questions, sources, and the ideas worth another look.', accent: 'blue' },
  { key: 'money', label: 'Money', icon: '$', eyebrow: 'Financial clarity', description: 'A quiet view of what is earned, owed, and compounding.', accent: 'green' },
  { key: 'btc15', label: 'BTC15', icon: '₿', eyebrow: 'The long game', description: 'A living ledger for the fifteen-year thesis.', accent: 'orange' },
  { key: 'sports', label: 'Sports', icon: '△', eyebrow: 'Game day', description: 'Scores, bets, training, and the moments that matter.', accent: 'cyan' },
  { key: 'decision-ledger', label: 'Decision ledger', icon: '⊙', eyebrow: 'Pattern library', description: 'Make the call. Record the why. Learn from the result.', accent: 'pink' },
  { key: 'files', label: 'Files', icon: '□', eyebrow: 'Source of truth', description: 'The documents that make the rest of the room possible.', accent: 'slate' },
  { key: 'browser', label: 'Browser', icon: '⊞', eyebrow: 'Open loops', description: 'Tabs worth returning to, organized as useful context.', accent: 'teal' },
  { key: 'terminal', label: 'Terminal', icon: '>_', eyebrow: 'Direct access', description: 'Commands, scripts, and the machinery behind the scenes.', accent: 'indigo' },
  { key: 'ai-assistant', label: 'AI Assistant', icon: '✦', eyebrow: 'Thinking partner', description: 'Ask better questions and leave a useful trail behind.', accent: 'gold' },
] as const satisfies ReadonlyArray<{ key: ModuleKey; label: string; icon: string; eyebrow: string; description: string; accent: string }>;

export const MODULE_MAP = Object.fromEntries(MODULES.map((module) => [module.key, module])) as Record<ModuleKey, (typeof MODULES)[number]>;

export const QUICK_ACTIONS = [
  { label: 'Capture a thought', module: 'ai-assistant' as ModuleKey, icon: '✦' },
  { label: 'Log a decision', module: 'decision-ledger' as ModuleKey, icon: '⊙' },
  { label: 'Add a project', module: 'projects' as ModuleKey, icon: '↗' },
];
