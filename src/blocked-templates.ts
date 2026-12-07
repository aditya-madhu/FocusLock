export const blockedTemplateIds = ['one-more-pyq', 'revision-desk', 'just-five-minutes', 'study-sprint', 'back-on-track'] as const;
export type BlockedTemplate = typeof blockedTemplateIds[number];

type Template = {
  name: string;
  heading: string;
  prompt?: string;
  task?: string;
  recall?: readonly string[];
  choices?: readonly string[];
  gate?: boolean;
};

export const blockedTemplates: Record<BlockedTemplate, Template> = {
  'one-more-pyq': {
    name: 'One More PYQ', gate: true,
    heading: 'One more problem for GATE 2027.',
    prompt: 'Try a previous-year question before you check the solution.',
    task: 'Write down the concept you missed.',
  },
  'revision-desk': {
    name: 'Revision Desk', gate: true,
    heading: 'Can you explain it from memory?',
    prompt: 'Try recalling one topic while the site is blocked.',
    recall: ['Pick a topic you’ve studied.', 'Write what you remember.', 'Check the gaps in your notes.'],
  },
  'just-five-minutes': {
    name: 'Just Five Minutes',
    heading: 'Make the start small.',
    prompt: 'Open your notes. Give the first topic five minutes.',
  },
  'study-sprint': {
    name: 'Study Sprint',
    heading: 'Pick one task. Finish one piece.',
    choices: ['Read two pages', 'Solve one problem', 'Make five flashcards'],
  },
  'back-on-track': {
    name: 'Back on Track',
    heading: 'Start again from here.',
    prompt: 'Find the last thing you understood. Read the next paragraph or try the next example.',
  },
};
