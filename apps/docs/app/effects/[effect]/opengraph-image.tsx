import { ImageResponse } from 'next/og';
import { EFFECTS, findEffect } from '../../../lib/effects';

/** A social preview per effect (Milestone 21): its title, summary and glass colours. */
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export const dynamicParams = false;

export function generateStaticParams(): { effect: string }[] {
  return EFFECTS.map((effect) => ({ effect: effect.name }));
}

interface Props {
  params: Promise<{ effect: string }>;
}

export default async function Image({ params }: Props): Promise<ImageResponse> {
  const info = findEffect((await params).effect);
  const title = info?.title ?? 'Effect';
  const summary = info?.summary ?? 'A page transition through glass.';
  const [from, to] = info?.colors ?? ['#2cb5a0', '#a6f0e1'];
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        padding: 72,
        background: `linear-gradient(135deg, ${from}, ${to})`,
        color: '#161512',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ fontSize: 28, letterSpacing: 6 }}>SHATTER ROUTER · EFFECT</div>
      <div style={{ fontSize: 112, fontWeight: 700, lineHeight: 1 }}>{title}</div>
      <div style={{ fontSize: 34, color: '#161512' }}>{summary}</div>
    </div>,
    size,
  );
}
