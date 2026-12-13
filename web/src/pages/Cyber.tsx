import NewsList from '../components/NewsList'

const FILTERS = [
  { id: 'exploited', label: 'Exploited' },
  { id: 'kev', label: 'CISA KEV' },
  { id: 'zero-day', label: 'Zero-day' },
  { id: 'vuln', label: 'Vulns' },
  { id: 'ransomware', label: 'Ransomware' },
  { id: 'breach', label: 'Breaches' },
  { id: 'vendor', label: 'WithSecure · PAN · Proofpoint' },
  { id: 'malware', label: 'Malware' },
  { id: 'apt', label: 'APT' },
  { id: 'legal', label: 'Arrests & law' },
  { id: 'ai', label: 'AI' },
]

export default function CyberPage() {
  return (
    <>
      <header className="page-head">
        <h1>Cyber</h1>
        <p className="sub">The Hacker News · BleepingComputer · Krebs · SecurityWeek · CISA KEV</p>
      </header>
      <NewsList category="cyber" filters={FILTERS} />
    </>
  )
}
