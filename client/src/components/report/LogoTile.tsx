import React, { useState } from "react";

// Bundle publisher-owned compact marks, not wide mastheads shrunk into square tiles.
// Asset provenance is recorded in client/public/logos/SOURCES.md.
const SOURCE_LOGOS: Record<string, string> = {
  'blockclubchicago.org': '/logos/block-club-icon.png',
  'chicagobusiness.com':  '/logos/crains-icon.png',
  'therealdeal.com':      '/logos/trd-icon.png',
  'chicagoyimby.com':     '/logos/yimby-icon.png',
  'chicagotribune.com':   '/logos/tribune-icon.png',
  'suntimes.com':         '/logos/sun-times-icon.png',
  'chicago.suntimes.com': '/logos/sun-times-icon.png',
  'chicago.eater.com':    '/logos/eater.svg',
  'eater.com':            '/logos/eater.svg',
  'chicagoreader.com':    '/logos/chicago-reader-icon.png',
  'chicago.urbanize.city': '/logos/urbanize.svg',
  'wbez.org':             '/logos/wbez-icon.png',
  'chicagomag.com':       '/logos/chicago-magazine.svg',
  'timeout.com':          '/logos/time-out.svg',
  'theinfatuation.com':   '/logos/infatuation-icon.png',
  'bisnow.com':           '/logos/bisnow-icon.png',
  'archpaper.com':        '/logos/archpaper-icon.png',
};
// deterministic colored-plate tone for the fallback, by source name
const PLATE_TONES = ['s-indigo', 's-green', 's-slate'];
const NAMES: Record<string, string> = {
  'blockclubchicago.org': 'Block Club Chicago', 'chicagobusiness.com': "Crain's Chicago Business", 'therealdeal.com': 'The Real Deal', 'chicagoyimby.com': 'Chicago YIMBY', 'chicago.urbanize.city': 'Urbanize Chicago',
  'chicagotribune.com': 'Chicago Tribune', 'suntimes.com': 'Chicago Sun-Times', 'chicago.suntimes.com': 'Chicago Sun-Times', 'eater.com': 'Eater', 'chicago.eater.com': 'Eater Chicago', 'theinfatuation.com': 'The Infatuation', 'timeout.com': 'Time Out',
  'chicagoreader.com': 'Chicago Reader', 'chicagomag.com': 'Chicago Magazine', 'whatnow.com': 'What Now', 'dwell.com': 'Dwell', 'dezeen.com': 'Dezeen', 'archdaily.com': 'ArchDaily', 'archpaper.com': "The Architect's Newspaper", 'bisnow.com': 'Bisnow',
  'wbez.org': 'WBEZ', 'wttw.com': 'WTTW', 'news.wttw.com': 'WTTW News', 'axios.com': 'Axios Chicago', 'resy.com': 'Resy', 'blog.resy.com': 'Resy', 'guide.michelin.com': 'Michelin Guide', 'newcity.com': 'Newcity', 'chicago.gov': 'City of Chicago', 'transitchicago.com': 'CTA',
};
/** The publication's name, or its web address when the name is not one we know. */
export const publisherName = (url: string) => NAMES[domainOf(url)] ?? domainOf(url);
const domainOf = (url?: string) => { try { return new URL(url!).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** The publisher's mark beside a story, or a colored plate with its name. */
export function LogoTile({ url, source, date }: { url?: string; source: string; date?: string }) {
  const dom = domainOf(url);
  const bundled = SOURCE_LOGOS[dom];
  const favicon = dom ? `https://www.google.com/s2/favicons?domain=${dom}&sz=128` : '';
  const [src, setSrc] = useState(bundled || favicon);
  const [failed, setFailed] = useState(!bundled && !favicon);
  if (failed) {                                   // colored source-plate fallback — never blank
    const tone = PLATE_TONES[(source.charCodeAt(0) + source.length) % PLATE_TONES.length];
    return (
      <div className={`kyp-archthumb ${tone}`}>
        <div className="tsrc">{source}</div>{date && <div className="tdt">{date}</div>}
      </div>
    );
  }
  return (
    <div className="kyp-archlogo" style={{
      ...(dom === 'timeout.com' && bundled ? { backgroundColor: '#171717' } : {}),
    }}>
      <img src={src} alt={source}
        onError={() => { if (src !== favicon && favicon) setSrc(favicon); else setFailed(true); }} />
    </div>
  );
}
