import type { ReactNode } from 'react';
import {
  IconBrandFigma,
  IconBrandGithub,
  IconBrandNotion,
  IconBrandSlack,
  IconCheck,
  IconFingerprint,
  IconGitBranch,
  IconKey,
  IconSparkles,
} from '@tabler/icons-react';
import { vars } from './styles.ts';
import type { MagicBentoVisual } from './types.ts';

const COLLAB_CLASS =
  'relative flex min-h-0 flex-col overflow-hidden px-4 pt-4 pb-[22px] rounded-[var(--mb-inner-radius)] [background:var(--mb-well)] [box-shadow:inset_0_0_0_1px_var(--mb-well-edge)]';
const DOC_TITLE_CLASS = 'text-[13px] leading-[18px] font-semibold text-[color:var(--mb-ink)]';
const LINES_CLASS = 'mt-[18px] flex flex-col gap-2.5';
const LINE_CLASS = 'relative h-1.5 w-[var(--w)] rounded-[3px] [background:var(--mb-line)]';
const LINE_GAP_CLASS = 'relative mt-2 h-1.5 w-[var(--w)] rounded-[3px] [background:var(--mb-line)]';
const SELECTION_CLASS =
  'magic-bento__selection absolute -top-1 -bottom-1 left-[var(--from)] w-[var(--span)] rounded-[3px] bg-[rgba(var(--mb-accent-rgb),0.16)]';
const CARET_CLASS =
  'magic-bento__caret absolute -top-[5px] -right-px -bottom-[5px] w-[1.5px] rounded-[1px] [background:rgb(var(--mb-accent-rgb))]';
const CURSOR_PRIMARY_CLASS =
  'magic-bento__cursor pointer-events-none absolute top-[var(--y)] left-[var(--x)] z-[2] flex items-start [&_svg]:block [&_svg]:flex-none [&_svg]:[filter:drop-shadow(0_1px_1.5px_rgba(0,0,0,0.35))] [&_path]:[fill:rgb(var(--mb-accent-rgb))] [&_path]:[stroke:var(--mb-cursor-stroke)]';
const CURSOR_SECONDARY_CLASS =
  'magic-bento__cursor pointer-events-none absolute top-[var(--y)] left-[var(--x)] z-[2] flex items-start [&_svg]:block [&_svg]:flex-none [&_svg]:[filter:drop-shadow(0_1px_1.5px_rgba(0,0,0,0.35))] [&_path]:[fill:var(--mb-secondary)] [&_path]:[stroke:var(--mb-cursor-stroke)]';
const NAME_PRIMARY_CLASS =
  'mt-[13px] -ml-[2px] rounded-[7px] px-[7px] py-[2px] text-[10.5px] leading-[14px] font-semibold whitespace-nowrap text-[color:var(--mb-accent-ink)] [background:rgb(var(--mb-accent-rgb))]';
const NAME_SECONDARY_CLASS =
  'mt-[13px] -ml-[2px] rounded-[7px] px-[7px] py-[2px] text-[10.5px] leading-[14px] font-semibold whitespace-nowrap text-[color:var(--mb-secondary-ink)] [background:var(--mb-secondary)]';
const FLOW_CLASS = 'relative flex min-h-0 flex-col gap-2';
const FLOW_TRIGGER_CLASS =
  "relative box-border flex items-center gap-2.5 rounded-[var(--mb-inner-radius)] py-2 pr-3 pl-2 [background:var(--mb-tile)] [box-shadow:var(--mb-tile-shadow)] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] after:[box-shadow:inset_0_0_0_1px_var(--mb-tile-edge),inset_0_1px_0_var(--mb-tile-highlight)]";
const FLOW_GLYPH_CLASS =
  'grid h-7 w-7 flex-none place-items-center rounded-[calc(var(--mb-inner-radius)-2px)] text-[color:var(--mb-ink)] [background:var(--mb-well)]';
const FLOW_COPY_CLASS = 'flex min-w-0 flex-col';
const FLOW_NAME_CLASS =
  'overflow-hidden text-ellipsis whitespace-nowrap text-[13px] leading-[17px] font-semibold text-[color:var(--mb-ink)]';
const FLOW_HASH_CLASS =
  'overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[11px] leading-[15px] text-[color:var(--mb-muted)]';
const STEPS_CLASS =
  'magic-bento__steps relative m-0 flex list-none flex-col gap-[2px] p-0 pt-[2px] rounded-[var(--mb-inner-radius)] [background:var(--mb-well)] [box-shadow:inset_0_0_0_1px_var(--mb-well-edge)]';
const RAIL_CLASS = 'absolute top-4 bottom-4 left-[21px] w-px [background:var(--mb-line)]';
const RAIL_FILL_CLASS = 'magic-bento__rail-fill absolute inset-0 origin-top bg-[rgba(var(--mb-accent-rgb),0.55)]';
const STEP_CLASS =
  'relative flex h-[33px] items-center gap-2.5 pr-3 pl-3.5 text-[13px] leading-4 text-[color:var(--mb-ink)]';
const STATUS_CLASS = 'relative grid h-4 w-4 flex-none place-items-center [&>*]:[grid-area:1/1]';
const PENDING_CLASS =
  'magic-bento__pending box-border h-3 w-3 rounded-full border-[1.5px] border-dashed border-[color:var(--mb-faint)] opacity-0';
const SPINNER_CLASS =
  'magic-bento__spinner box-border h-3.5 w-3.5 rounded-full border-[1.5px] border-solid border-[rgba(var(--mb-accent-rgb),0.22)] border-t-[rgb(var(--mb-accent-rgb))] opacity-0';
const DONE_CLASS =
  'magic-bento__done grid h-4 w-4 place-items-center rounded-full text-[color:var(--mb-accent-ink)] [background:rgb(var(--mb-accent-rgb))]';
const STEP_TIME_CLASS = 'magic-bento__step-time ml-auto text-[12px] text-[color:var(--mb-muted)] tabular-nums';
const HUB_CLASS = 'magic-bento__hub relative mx-auto min-h-0 w-full max-w-[240px] flex-1';
const HUB_LINKS_CLASS =
  'magic-bento__hub-links absolute inset-0 h-full w-full overflow-visible [&_line]:[stroke:var(--mb-line)] [&_line]:[stroke-width:1] [&_line]:[vector-effect:non-scaling-stroke]';
const HUB_NODE_CLASS =
  "magic-bento__hub-node absolute top-[var(--y)] left-[var(--x)] -mt-[calc(var(--size)*0.5)] -ml-[calc(var(--size)*0.5)] box-border grid h-[var(--size)] w-[var(--size)] place-items-center rounded-[calc(var(--size)*0.3)] text-[color:var(--mb-ink)] [--size:min(var(--s),30cqh)] [background:var(--mb-tile)] [box-shadow:var(--mb-tile-shadow)] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] after:[box-shadow:inset_0_0_0_1px_var(--mb-tile-edge),inset_0_1px_0_var(--mb-tile-highlight)]";
const PACKET_CLASS =
  'magic-bento__packet absolute top-[var(--y)] left-[var(--x)] -mt-[2px] -ml-[2px] h-1 w-1 rounded-full opacity-0 [background:rgb(var(--mb-accent-rgb))]';
const SHIELD_CLASS = 'magic-bento__shield flex min-h-0 w-full max-w-[320px] flex-1 flex-col justify-center gap-2';
const SETTING_CLASS =
  "magic-bento__setting relative box-border flex h-8 flex-none items-center gap-2 rounded-[var(--mb-inner-radius)] pr-2 pl-2.5 text-[12.5px] leading-4 font-medium text-[color:var(--mb-ink)] [background:var(--mb-tile)] [box-shadow:var(--mb-tile-shadow)] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] after:[box-shadow:inset_0_0_0_1px_var(--mb-tile-edge),inset_0_1px_0_var(--mb-tile-highlight)]";
const SETTING_LABEL_CLASS = 'overflow-hidden text-ellipsis whitespace-nowrap';
const SWITCH_CLASS = 'magic-bento__switch relative ml-auto h-4 w-[26px] flex-none rounded-lg';

const ARROW = (
  <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
    <path
      d="M2.2 1.6 13.4 9.9c.5.4.3 1.2-.4 1.3l-4.6.6-2.2 4.2c-.3.6-1.2.5-1.4-.1L1.2 2.4c-.2-.6.5-1.1 1-.8Z"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
  </svg>
);

const CollaborationVisual = () => (
  <div className={COLLAB_CLASS}>
    <span className={DOC_TITLE_CLASS}>Launch plan</span>
    <div className={LINES_CLASS}>
      <span className={LINE_CLASS} style={vars({ '--w': '92%' })} />
      <span className={LINE_CLASS} style={vars({ '--w': '78%' })} />
      <span className={LINE_CLASS} style={vars({ '--w': '86%' })} />
      <span className={LINE_CLASS} style={vars({ '--w': '44%' })} />
      <span className={LINE_GAP_CLASS} style={vars({ '--w': '88%' })} />
      <span className={LINE_CLASS} style={vars({ '--w': '70%' })}>
        <span className={SELECTION_CLASS} style={vars({ '--from': '18%', '--span': '58%' })}>
          <span className={CARET_CLASS} />
        </span>
      </span>
      <span className={LINE_CLASS} style={vars({ '--w': '82%' })} />
    </div>
    <span
      className={CURSOR_PRIMARY_CLASS}
      style={vars({ '--x': '58%', '--y': '52%', '--i': 0, '--path': 'magic-bento-path-a' })}
    >
      {ARROW}
      <span className={NAME_PRIMARY_CLASS}>Maya</span>
    </span>
    <span
      className={CURSOR_SECONDARY_CLASS}
      style={vars({ '--x': '30%', '--y': '24%', '--i': 1, '--path': 'magic-bento-path-b' })}
    >
      {ARROW}
      <span className={NAME_SECONDARY_CLASS}>Leo</span>
    </span>
  </div>
);

const STEPS = [
  { label: 'Install', time: '8s' },
  { label: 'Build', time: '12s' },
  { label: 'Test', time: '48s' },
  { label: 'Deploy', time: '9s' },
];

const AutomationVisual = () => (
  <div className={FLOW_CLASS} style={vars({ '--n': STEPS.length })}>
    <div className={FLOW_TRIGGER_CLASS}>
      <span className={FLOW_GLYPH_CLASS}>
        <IconGitBranch aria-hidden="true" size={15} stroke={1.8} />
      </span>
      <span className={FLOW_COPY_CLASS}>
        <span className={FLOW_NAME_CLASS}>Push to main</span>
        <span className={FLOW_HASH_CLASS}>a1c9f3e</span>
      </span>
    </div>
    <ol className={STEPS_CLASS}>
      <span className={RAIL_CLASS} aria-hidden="true">
        <span className={RAIL_FILL_CLASS} />
      </span>
      {STEPS.map((step, index) => (
        <li key={step.label} className={STEP_CLASS} style={vars({ '--i': index })}>
          <span className={STATUS_CLASS}>
            <span className={PENDING_CLASS} />
            <span className={SPINNER_CLASS} />
            <span className={DONE_CLASS}>
              <IconCheck aria-hidden="true" size={11} stroke={2.6} />
            </span>
          </span>
          {step.label}
          <span className={STEP_TIME_CLASS}>{step.time}</span>
        </li>
      ))}
    </ol>
  </div>
);

const APPS = [
  { Icon: IconBrandSlack, x: '17%', y: '24%' },
  { Icon: IconBrandGithub, x: '83%', y: '24%' },
  { Icon: IconBrandFigma, x: '17%', y: '78%' },
  { Icon: IconBrandNotion, x: '83%', y: '78%' },
];

const IntegrationVisual = () => (
  <div className={HUB_CLASS}>
    <svg className={HUB_LINKS_CLASS} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {APPS.map((app) => (
        <line key={app.x + app.y} x1={parseFloat(app.x)} y1={parseFloat(app.y)} x2="50" y2="51" pathLength="1" />
      ))}
    </svg>
    {APPS.map((app, index) => (
      <span
        key={`packet-${index}`}
        className={PACKET_CLASS}
        style={vars({ '--x': app.x, '--y': app.y, '--i': index })}
      />
    ))}
    {APPS.map((app, index) => (
      <span
        key={app.x + app.y}
        className={HUB_NODE_CLASS}
        style={vars({ '--x': app.x, '--y': app.y, '--s': '26px', '--i': index + 1 })}
      >
        <app.Icon aria-hidden="true" size={14} stroke={1.8} />
      </span>
    ))}
    <span className={HUB_NODE_CLASS} style={vars({ '--x': '50%', '--y': '51%', '--s': '34px', '--i': 0 })}>
      <IconSparkles aria-hidden="true" size={17} stroke={1.8} />
    </span>
  </div>
);

const SETTINGS = [
  { Icon: IconKey, label: 'SSO' },
  { Icon: IconFingerprint, label: '2FA' },
];

const SecurityVisual = () => (
  <div className={SHIELD_CLASS}>
    {SETTINGS.map((setting, index) => (
      <div key={setting.label} className={SETTING_CLASS}>
        <setting.Icon aria-hidden="true" size={14} stroke={1.8} />
        <span className={SETTING_LABEL_CLASS}>{setting.label}</span>
        <span className={SWITCH_CLASS} style={vars({ '--i': index })} />
      </div>
    ))}
  </div>
);

const VISUALS: Record<string, () => ReactNode> = {
  collaboration: CollaborationVisual,
  automation: AutomationVisual,
  integration: IntegrationVisual,
  security: SecurityVisual,
};

export function MagicBentoVisualContent({ visual }: { visual?: MagicBentoVisual | ReactNode }) {
  if (typeof visual === 'string') {
    const Visual = VISUALS[visual];
    return Visual ? <Visual /> : null;
  }
  return visual ?? null;
}
