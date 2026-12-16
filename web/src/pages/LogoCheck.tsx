import { LogoTile, MiniLogo } from '../components/Logo'
import { brandLogo, SOURCE_DOMAINS } from '../lib/logos'
import { BUNDLED } from '../lib/brandIcons'
import { RASTER } from '../lib/brandRaster'

/** Hidden page (#/logos): every brand mark the app can show, as the app draws it. For reviewing logos. */
export default function LogoCheck() {
  const domains = [...new Set([...Object.keys(BUNDLED), ...RASTER, ...Object.values(SOURCE_DOMAINS)])].sort()
  return (
    <>
      <h1>Logo check</h1>
      <p className="sub">{domains.length} marks · vector {Object.keys(BUNDLED).length} · curated {RASTER.size}</p>
      <div className="logo-grid">
        {domains.map((d) => (
          <div key={d} className="logo-cell">
            <LogoTile src={brandLogo(d)} fallback={d.slice(0, 2).toUpperCase()} size={52} />
            <MiniLogo src={brandLogo(d)} size={16} />
            <span>{d}</span>
          </div>
        ))}
      </div>
    </>
  )
}
