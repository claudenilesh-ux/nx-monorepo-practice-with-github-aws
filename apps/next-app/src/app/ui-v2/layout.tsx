import { cookies } from 'next/headers';
import { requireV2Preview } from './preview-gate';
import { V2Theme } from './theme';
import { THEME_COOKIE, readTheme } from './theme-cookie';
import './theme.scss';
import './v2.css';

export default async function UiV2Layout({ children }: { children: React.ReactNode }) {
  await requireV2Preview();
  return <V2Theme initial={readTheme((await cookies()).get(THEME_COOKIE)?.value)}>{children}</V2Theme>;
}
