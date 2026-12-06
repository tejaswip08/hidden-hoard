import { useEffect, useState } from 'react';

/** Small FPS meter: frames per second over the last half second, plus the worst frame time. */
export const Fps = () => {
  const [stat, setStat] = useState({ fps: 0, worst: 0 });
  useEffect(() => {
    let raf = 0, frames = 0, worst = 0, last = performance.now(), start = last;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      frames++; worst = Math.max(worst, now - last); last = now;
      if (now - start >= 500) {
        setStat({ fps: Math.round((frames * 1000) / (now - start)), worst: Math.round(worst) });
        frames = 0; worst = 0; start = now;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const tone = stat.fps >= 50 ? 'good' : stat.fps >= 30 ? 'ok' : 'bad';
  return <div className={`fps ${tone}`} aria-hidden="true">{stat.fps} FPS<small>{stat.worst} ms max</small></div>;
};
