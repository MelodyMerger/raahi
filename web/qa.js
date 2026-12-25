// Ready-made questions and answers about a report. No free text, so no spam or abuse.
// Keep identical to backend/qa.mjs (a test checks this).
export const QA = {
  still: { text: 'Is it still there?', answers: { yes: 'Yes, still there', gone: 'No, it has cleared', worse: 'It is worse' } },
  pass: { text: 'Can a car pass?', answers: { yes: 'Yes, it can pass', partly: 'Only with care', no: 'No, it cannot pass' } },
  bike: { text: 'Can a bike pass?', answers: { yes: 'Yes, it can pass', partly: 'Only with care', no: 'No, it cannot pass' } },
  depth: { text: 'How deep is the water?', only: 'waterlogging', answers: { ankle: 'Ankle deep', knee: 'Knee deep', waist: 'Waist deep or more' } },
  visibility: { text: 'How far can you see now?', only: 'fog', answers: { low: 'Under 50 m', mid: '50 to 200 m', high: 'More than 200 m' } },
};
