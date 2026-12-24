export interface StageDefinition {
  stage_number: number;
  title: string;
  description: string;
  procedures: string[];
}

export const AUDIT_STAGES: StageDefinition[] = [
  {
    stage_number: 1,
    title: 'Receive Document',
    description:
      'Record the date client audit documents are received and verify completeness of initial records.',
    procedures: [
      'Record date document received from client.',
      'Verify completeness of trial balance, bank statements, and schedules.',
    ],
  },
  {
    stage_number: 2,
    title: 'Start Working',
    description:
      'Prepare lead schedules, perform substantive testing, vouching, and compile working papers.',
    procedures: [
      'Prepare audit lead schedules and working papers.',
      'Complete substantive testing and transaction vouching.',
      'Submit working papers for First Senior Review.',
    ],
  },
  {
    stage_number: 3,
    title: 'First Senior Review',
    description:
      'First senior audit review of working papers and resolution of review queries.',
    procedures: [
      '(i) Answer Senior Review',
      '(ii) First senior review answered query',
    ],
  },
  {
    stage_number: 4,
    title: 'Second Senior Review',
    description:
      'Second senior audit review of updated working papers and query clearance.',
    procedures: [
      '(i) Answer Second Senior Review',
      '(ii) Second senior review answered query',
    ],
  },
  {
    stage_number: 5,
    title: 'Engagement Partner Review',
    description:
      'Engagement Partner review of key audit conclusions, adjustments, and queries.',
    procedures: [
      '(i) Answer Engagement Partner Query',
      '(ii) Engagement Partner review answered query',
    ],
  },
  {
    stage_number: 6,
    title: 'Partner Review',
    description:
      'Final Partner review of statutory compliance, disclosures, and audit opinion.',
    procedures: [
      '(i) Answer partner review',
      '(ii) Partner review answered query',
    ],
  },
  {
    stage_number: 7,
    title: 'Audit Report',
    description:
      'Finalise signing pages, optional Abot handling, and transmit XBRL to Company Secretary.',
    procedures: [
      '(i) Signing pages',
      '(ii) Abot (Optional — some may use, some may not)',
      '(iii) Send XBRL to Secretary',
    ],
  },
];
