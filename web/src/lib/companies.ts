// Company named in a cyber headline -> that company's site, for its logo (via the favicon service).
// Case-sensitive whole-word matches on product and company names; the earliest match in the title wins.
const FAVICON = (domain: string) => `https://www.google.com/s2/favicons?domain=${domain}&sz=128`

const COMPANIES: [RegExp, string, string][] = [
  // vendors and platforms
  [/\b(Microsoft|Windows|Azure|Outlook|SharePoint|IIS|ASP\.NET|Entra)\b/, 'microsoft.com', 'Microsoft'],
  [/\b(Google|Chrome|Chromium|Android|Gmail)\b/, 'google.com', 'Google'],
  [/\b(Apple|iOS|iPhone|iPad|macOS|iCloud|Safari)\b/, 'apple.com', 'Apple'],
  [/\b(Palo Alto|PAN-OS|GlobalProtect|Cortex XDR|Prisma)\b/, 'paloaltonetworks.com', 'Palo Alto'],
  [/\b(WithSecure|F-Secure)\b/, 'withsecure.com', 'WithSecure'],
  [/\bProofpoint\b/, 'proofpoint.com', 'Proofpoint'],
  [/\b(Fortinet|FortiOS|FortiGate|FortiWeb|FortiManager|FortiClient)\b/, 'fortinet.com', 'Fortinet'],
  [/\bCisco\b/, 'cisco.com', 'Cisco'],
  [/\b(Citrix|NetScaler)\b/, 'citrix.com', 'Citrix'],
  [/\b(VMware|vCenter|ESXi|Broadcom)\b/, 'broadcom.com', 'Broadcom VMware'],
  [/\bIvanti\b/, 'ivanti.com', 'Ivanti'],
  [/\bSonicWall\b/, 'sonicwall.com', 'SonicWall'],
  [/\bJuniper\b/, 'juniper.net', 'Juniper'],
  [/\bCheck Point\b/, 'checkpoint.com', 'Check Point'],
  [/\b(F5|BIG-IP)\b/, 'f5.com', 'F5'],
  [/\bCrowdStrike\b/, 'crowdstrike.com', 'CrowdStrike'],
  [/\bSentinelOne\b/, 'sentinelone.com', 'SentinelOne'],
  [/\bSophos\b/, 'sophos.com', 'Sophos'],
  [/\bTrend Micro\b/, 'trendmicro.com', 'Trend Micro'],
  [/\bESET\b/, 'eset.com', 'ESET'],
  [/\bKaspersky\b/, 'kaspersky.com', 'Kaspersky'],
  [/\bOkta\b/, 'okta.com', 'Okta'],
  [/\b(Atlassian|Confluence|Jira)\b/, 'atlassian.com', 'Atlassian'],
  [/\bGitLab\b/, 'gitlab.com', 'GitLab'],
  [/\bGitHub\b/, 'github.com', 'GitHub'],
  [/\bOracle\b/, 'oracle.com', 'Oracle'],
  [/\bSAP\b/, 'sap.com', 'SAP'],
  [/\bAdobe\b/, 'adobe.com', 'Adobe'],
  [/\b(Mozilla|Firefox|Thunderbird)\b/, 'mozilla.org', 'Mozilla'],
  [/\bWordPress\b/, 'wordpress.org', 'WordPress'],
  [/\bZoom\b/, 'zoom.us', 'Zoom'],
  [/\bSamsung\b/, 'samsung.com', 'Samsung'],
  [/\bWhatsApp\b/, 'whatsapp.com', 'WhatsApp'],
  [/\b(Meta|Facebook|Instagram)\b/, 'meta.com', 'Meta'],
  [/\b(AWS|Amazon)\b/, 'amazon.com', 'Amazon'],
  [/\bCloudflare\b/, 'cloudflare.com', 'Cloudflare'],
  [/\bSalesforce\b/, 'salesforce.com', 'Salesforce'],
  [/\bZyxel\b/, 'zyxel.com', 'Zyxel'],
  [/\bD-Link\b/, 'dlink.com', 'D-Link'],
  [/\bTP-Link\b/, 'tp-link.com', 'TP-Link'],
  [/\bSynology\b/, 'synology.com', 'Synology'],
  [/\bQNAP\b/, 'qnap.com', 'QNAP'],
  [/\bVeeam\b/, 'veeam.com', 'Veeam'],
  [/\bSolarWinds\b/, 'solarwinds.com', 'SolarWinds'],
  [/\bConnectWise\b/, 'connectwise.com', 'ConnectWise'],
  [/\b(MOVEit|Progress Software)\b/, 'progress.com', 'Progress'],
  [/\bApache\b/, 'apache.org', 'Apache'],
  [/\bNvidia\b|\bNVIDIA\b/, 'nvidia.com', 'Nvidia'],
  [/\b(OpenAI|ChatGPT)\b/, 'openai.com', 'OpenAI'],
  [/\b(ONLYOFFICE|OnlyOffice)\b/, 'onlyoffice.com', 'ONLYOFFICE'],
  [/\bnpm\b/, 'npmjs.com', 'npm'],
  [/\bPyPI\b/, 'pypi.org', 'PyPI'],
  [/\bPython\b/, 'python.org', 'Python'],
  [/\bDocker\b/, 'docker.com', 'Docker'],
  [/\bTelegram\b/, 'telegram.org', 'Telegram'],
  [/\bSlack\b/, 'slack.com', 'Slack'],
  [/\bUbiquiti\b/, 'ui.com', 'Ubiquiti'],
  [/\bHikvision\b/, 'hikvision.com', 'Hikvision'],
  [/\bSnowflake\b/, 'snowflake.com', 'Snowflake'],
  // frequently named breach victims
  [/\bAllstate\b/, 'allstate.com', 'Allstate'],
  [/\bMetLife\b/, 'metlife.com', 'MetLife'],
  [/\bWoolworths\b/, 'woolworths.com.au', 'Woolworths'],
  [/\bDeloitte\b/, 'deloitte.com', 'Deloitte'],
  [/\bBarnes & Noble\b/, 'barnesandnoble.com', 'Barnes & Noble'],
  [/\bRedsys\b/, 'redsys.es', 'Redsys'],
  [/\bRadNet\b/, 'radnet.com', 'RadNet'],
  [/\bTicketmaster\b/, 'ticketmaster.com', 'Ticketmaster'],
  [/\bAT&T\b/, 'att.com', 'AT&T'],
  [/\bT-Mobile\b/, 't-mobile.com', 'T-Mobile'],
  [/\bVerizon\b/, 'verizon.com', 'Verizon'],
]

// Sources that are themselves a vendor (their advisories may name sub-products we don't list).
const SOURCE_COMPANY: Record<string, [string, string]> = {
  'Palo Alto Advisories': ['paloaltonetworks.com', 'Palo Alto'],
}

export type Company = { name: string; logo: string }

export function companyFor(title: string, source?: string): Company | null {
  let best: { at: number; domain: string; name: string } | null = null
  for (const [re, domain, name] of COMPANIES) {
    const m = re.exec(title)
    if (m && (!best || m.index < best.at)) best = { at: m.index, domain, name }
  }
  if (best) return { name: best.name, logo: FAVICON(best.domain) }
  const s = source ? SOURCE_COMPANY[source] : undefined
  return s ? { name: s[1], logo: FAVICON(s[0]) } : null
}
