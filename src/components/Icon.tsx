import type { CSSProperties } from 'react';
import {
  Activity,
  Add,
  ArrowDown2,
  ArrowLeft,
  ArrowRight2,
  Calendar,
  CalendarTick,
  Chart2,
  ChartSquare,
  ClipboardText,
  ClipboardTick,
  Clock,
  CloseSquare,
  DocumentDownload,
  DocumentText,
  DocumentUpload,
  Edit2,
  ExportSquare,
  Eye,
  Flash,
  FolderOpen,
  Health,
  Hierarchy,
  Hospital,
  InfoCircle,
  Layer,
  Link21,
  Lock1,
  Menu,
  Paperclip2,
  Profile,
  ProfileCircle,
  Refresh2,
  Save2,
  SearchNormal1,
  Send2,
  Speedometer,
  TaskSquare,
  TickCircle,
  TickSquare,
  Trash,
  UserOctagon,
  Warning2,
  type Icon as IconsaxIcon,
} from 'iconsax-react';

/**
 * App icon set, rendered with Iconsax (Synapse design system). Icons are bundled with the
 * app, so they don't depend on an external icon font loading inside the Power Apps player.
 */
const ICONS = {
  refresh: Refresh2,
  search: SearchNormal1,
  export: ExportSquare,
  pdf: DocumentDownload,
  save: Save2,
  plus: Add,
  trash: Trash,
  edit: Edit2,
  arrowLeft: ArrowLeft,
  arrowDown: ArrowDown2,
  arrowRight: ArrowRight2,
  send: Send2,
  checkCircle: TickCircle,
  alertTriangle: Warning2,
  infoCircle: InfoCircle,
  spinner: Refresh2,
  close: CloseSquare,
  user: Profile,
  profile: ProfileCircle,
  folder: FolderOpen,
  fileMedical: DocumentText,
  clipboardCheck: ClipboardTick,
  calendar: Calendar,
  calendarCheck: CalendarTick,
  gauge: Speedometer,
  listCheck: TaskSquare,
  clock: Clock,
  chart: Chart2,
  chartPie: ChartSquare,
  bolt: Flash,
  hospital: Hospital,
  doctor: UserOctagon,
  diagram: Hierarchy,
  listOrdered: TickSquare,
  clipboardList: ClipboardText,
  eye: Eye,
  stethoscope: Health,
  menu: Menu,
  layers: Layer,
  lock: Lock1,
  pulse: Activity,
  attach: Paperclip2,
  upload: DocumentUpload,
  download: DocumentDownload,
  link: Link21,
} satisfies Record<string, IconsaxIcon>;

export type IconName = keyof typeof ICONS;

export default function Icon({
  name,
  spin,
  className = '',
  style,
  variant = 'Linear',
}: {
  name: IconName;
  spin?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Linear for UI icons; Bulk only for decorative tiles (section swatches, empty states). */
  variant?: 'Linear' | 'Bulk';
}) {
  const Cmp = ICONS[name];
  return (
    <Cmp
      variant={variant}
      color="currentColor"
      className={'icon' + (spin ? ' icon-spin' : '') + (className ? ' ' + className : '')}
      style={style}
      aria-hidden="true"
    />
  );
}
