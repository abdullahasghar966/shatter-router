import { ImageResponse } from 'next/og';

/** The site's social preview (Milestone 21). */
export const alt = 'Shatter Router: break the page';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function Image(): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        padding: 72,
        background: '#f2eee5',
        color: '#161512',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ fontSize: 28, letterSpacing: 6 }}>SHATTER ROUTER</div>
      <div style={{ fontSize: 120, fontWeight: 700, lineHeight: 1 }}>Break the page.</div>
      <div style={{ fontSize: 32, color: '#5a554b' }}>
        Page transitions through glass, in WebGL2.
      </div>
    </div>,
    size,
  );
}
