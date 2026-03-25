import 'dotenv/config'
import express from 'express'
import cors from 'cors'

const app = express()
app.use(cors())
app.use(express.json())

const {
  NEXTCLOUD_URL,
  NEXTCLOUD_USERNAME,
  NEXTCLOUD_PASSWORD,
  NEXTCLOUD_ADDRESSBOOK = 'contacts',
} = process.env

const DAV_BASE = `${NEXTCLOUD_URL}/remote.php/dav/addressbooks/users/${NEXTCLOUD_USERNAME}/${NEXTCLOUD_ADDRESSBOOK}/`

const authHeader = 'Basic ' + Buffer.from(`${NEXTCLOUD_USERNAME}:${NEXTCLOUD_PASSWORD}`).toString('base64')

// Fetch all vCards from Nextcloud via CardDAV REPORT
async function fetchAllVCards() {
  // Step 1: PROPFIND to list all vcf files
  const propfindBody = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/">
  <d:prop>
    <d:getetag/>
  </d:prop>
</d:propfind>`

  const listRes = await fetch(DAV_BASE, {
    method: 'PROPFIND',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/xml; charset=utf-8',
      Depth: '1',
    },
    body: propfindBody,
  })

  const listXml = await listRes.text()

  // Extract hrefs for .vcf files
  const hrefRegex = /<d:href>([^<]*\.vcf)<\/d:href>/gi
  const hrefs = []
  let match
  while ((match = hrefRegex.exec(listXml)) !== null) {
    hrefs.push(match[1])
  }

  if (hrefs.length === 0) return []

  // Step 2: REPORT to fetch all vCard data in one request
  const reportBody = `<?xml version="1.0" encoding="utf-8"?>
<c:addressbook-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">
  <d:prop>
    <d:getetag/>
    <c:address-data/>
  </d:prop>
  ${hrefs.map(h => `<d:href>${h}</d:href>`).join('\n  ')}
</c:addressbook-multiget>`

  const reportRes = await fetch(DAV_BASE, {
    method: 'REPORT',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/xml; charset=utf-8',
      Depth: '1',
    },
    body: reportBody,
  })

  const reportXml = await reportRes.text()

  // Extract vCard data blocks
  const vcardRegex = /<(?:c|card):address-data[^>]*>([\s\S]*?)<\/(?:c|card):address-data>/gi
  const vcards = []
  while ((match = vcardRegex.exec(reportXml)) !== null) {
    // Decode XML entities
    const raw = match[1]
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'").replace(/&#13;/g, '')
    vcards.push(raw)
  }

  return vcards
}

// Parse a single vCard string into a contact object
function parseVCard(vcard) {
  const lines = unfoldVCard(vcard)
  const contact = {}

  for (const line of lines) {
    const { property, params, value } = parseLine(line)
    if (!property) continue

    switch (property) {
      case 'FN':
        contact.name = value
        break
      case 'N': {
        if (!contact.name) {
          const parts = value.split(';')
          contact.name = [parts[1], parts[0]].filter(Boolean).join(' ')
        }
        break
      }
      case 'TEL':
        if (!contact.phones) contact.phones = []
        contact.phones.push({ type: params.TYPE || 'other', value })
        break
      case 'EMAIL':
        if (!contact.emails) contact.emails = []
        contact.emails.push({ type: params.TYPE || 'other', value })
        break
      case 'ADR': {
        // ADR: PO Box;Extended;Street;City;Region;Postal;Country
        const adrParts = value.split(';')
        const addrPieces = [
          adrParts[2], // street
          adrParts[3], // city
          adrParts[4], // region
          adrParts[5], // postal
          adrParts[6], // country
        ].filter(Boolean)
        if (addrPieces.length > 0) {
          contact.address = addrPieces.join(', ')
          contact.addressParts = {
            street: adrParts[2] || '',
            city: adrParts[3] || '',
            region: adrParts[4] || '',
            postal: adrParts[5] || '',
            country: adrParts[6] || '',
          }
        }
        break
      }
      case 'ORG':
        contact.organization = value.replace(/;/g, ', ')
        break
      case 'TITLE':
        contact.title = value
        break
      case 'NOTE':
        contact.notes = value
        break
      case 'BDAY':
        contact.birthday = value
        break
      case 'URL':
        if (!contact.urls) contact.urls = []
        contact.urls.push(value)
        break
      case 'X-SOCIALPROFILE':
      case 'X-SOCIAL':
      case 'IMPP': {
        const typeStr = (params.TYPE || params['X-SERVICE-TYPE'] || '').toLowerCase()
        if (typeStr.includes('instagram') || value.toLowerCase().includes('instagram')) {
          const igMatch = value.match(/(?:instagram\.com\/)?@?([a-zA-Z0-9._]+)/)
          if (igMatch) contact.instagram = igMatch[1]
        }
        break
      }
      case 'CATEGORIES':
        contact.categories = value.split(',').map(s => s.trim())
        break
    }
  }

  return contact
}

// Unfold vCard line continuations (lines starting with space/tab)
function unfoldVCard(vcard) {
  return vcard
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
    .filter(l => l.trim())
}

// Parse a single vCard line into property, params, value
function parseLine(line) {
  const colonIdx = line.indexOf(':')
  if (colonIdx === -1) return {}

  const left = line.substring(0, colonIdx)
  const value = line.substring(colonIdx + 1).trim()

  const parts = left.split(';')
  const property = parts[0].toUpperCase()
  const params = {}

  for (let i = 1; i < parts.length; i++) {
    const eqIdx = parts[i].indexOf('=')
    if (eqIdx !== -1) {
      params[parts[i].substring(0, eqIdx).toUpperCase()] = parts[i].substring(eqIdx + 1)
    } else {
      params.TYPE = parts[i]
    }
  }

  return { property, params, value }
}

// Geocoding cache (in-memory)
const geocodeCache = new Map()

async function geocode(address) {
  if (geocodeCache.has(address)) return geocodeCache.get(address)

  // Rate limit: Nominatim requires max 1 req/sec
  await new Promise(r => setTimeout(r, 1100))

  const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'FriendsMapApp/1.0' },
    })
    const data = await res.json()
    if (data && data.length > 0) {
      const result = { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) }
      geocodeCache.set(address, result)
      return result
    }
  } catch (e) {
    console.error('Geocode error for:', address, e.message)
  }
  geocodeCache.set(address, null)
  return null
}

// API endpoint
app.get('/api/contacts', async (req, res) => {
  try {
    console.log(`Fetching contacts from ${DAV_BASE}...`)
    const vcards = await fetchAllVCards()
    console.log(`Found ${vcards.length} vCards`)

    const contacts = vcards
      .map(parseVCard)
      .filter(c => c.name && c.address)

    console.log(`${contacts.length} contacts have addresses, geocoding...`)

    // Geocode all contacts
    for (const contact of contacts) {
      // Try city + country first (more reliable), fall back to full address
      const shortAddr = [
        contact.addressParts?.city,
        contact.addressParts?.country,
      ].filter(Boolean).join(', ')

      const coords = await geocode(shortAddr || contact.address)
      if (coords) {
        contact.lat = coords.lat
        contact.lng = coords.lng
      }
    }

    const withCoords = contacts.filter(c => c.lat && c.lng)
    console.log(`${withCoords.length} contacts geocoded successfully`)

    res.json(withCoords)
  } catch (err) {
    console.error('Error fetching contacts:', err)
    res.status(500).json({ error: err.message })
  }
})

const PORT = 3001
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
  console.log(`Nextcloud: ${NEXTCLOUD_URL} (user: ${NEXTCLOUD_USERNAME}, book: ${NEXTCLOUD_ADDRESSBOOK})`)
})
