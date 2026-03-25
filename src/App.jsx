import { useState, useEffect, useCallback } from 'react'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import './App.css'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
})

function createMarkerIcon(name, color = '#6c63ff') {
  const initial = name.charAt(0).toUpperCase()
  return L.divIcon({
    className: 'friend-marker',
    html: `<div class="marker-pin" style="background:${color}"><span class="marker-initial">${initial}</span></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 22],
    popupAnchor: [0, -22],
  })
}

const COLORS = ['#6c63ff', '#e1306c', '#22c55e', '#f59e0b', '#06b6d4', '#8b5cf6', '#ec4899', '#14b8a6']

function getColor(index) {
  return COLORS[index % COLORS.length]
}

function FlyTo({ center, zoom }) {
  const map = useMap()
  useEffect(() => {
    if (center) {
      map.flyTo(center, zoom || 5, { duration: 1.5 })
    }
  }, [center, zoom, map])
  return null
}

const API_URL = 'http://localhost:3001'

function App() {
  const [friends, setFriends] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [flyTarget, setFlyTarget] = useState(null)
  const [search, setSearch] = useState('')

  const fetchContacts = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${API_URL}/api/contacts`)
      if (!res.ok) throw new Error(`Server error: ${res.status}`)
      const data = await res.json()
      setFriends(data.map((c, i) => ({ ...c, id: i })))
    } catch (err) {
      setError(err.message)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchContacts()
  }, [fetchContacts])

  const filteredFriends = friends.filter(f =>
    f.name?.toLowerCase().includes(search.toLowerCase()) ||
    f.address?.toLowerCase().includes(search.toLowerCase())
  )

  const handleSearchSelect = (friend) => {
    setSearch('')
    setFlyTarget({ center: [friend.lat, friend.lng], zoom: 8 })
  }

  return (
    <div className="app">
      <header className="header">
        <div className="header-left">
          <h1><span>Friends</span>Map</h1>
          <span className="friend-count">
            {loading ? 'Syncing...' : `${friends.length} friend${friends.length !== 1 ? 's' : ''}`}
          </span>
        </div>
        <button className="add-btn" onClick={fetchContacts} disabled={loading}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
          {loading ? 'Syncing...' : 'Sync Contacts'}
        </button>
      </header>

      <div className="map-container">
        <div className="search-container">
          <svg className="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            className="search-input"
            type="text"
            placeholder="Search friends..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && filteredFriends.length > 0 && (
            <div className="search-results">
              {filteredFriends.slice(0, 5).map(f => (
                <div key={f.id} className="search-result-item" onClick={() => handleSearchSelect(f)}>
                  <div className="name">{f.name}</div>
                  <div className="location">{f.address}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {loading && friends.length === 0 && (
          <div className="empty-state">
            <div className="emoji">
              <div className="spinner"></div>
            </div>
            <p>Syncing contacts from Nextcloud...</p>
          </div>
        )}

        {error && (
          <div className="empty-state">
            <div className="emoji">&#x26A0;&#xFE0F;</div>
            <p>Error: {error}</p>
            <button className="add-btn" style={{ marginTop: 16, pointerEvents: 'all' }} onClick={fetchContacts}>Retry</button>
          </div>
        )}

        {!loading && !error && friends.length === 0 && (
          <div className="empty-state">
            <div className="emoji">&#x1F30D;</div>
            <p>No contacts with addresses found in Nextcloud</p>
          </div>
        )}

        <MapContainer
          center={[30, 0]}
          zoom={2.5}
          minZoom={2}
          maxZoom={18}
          worldCopyJump={true}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
          />
          {flyTarget && <FlyTo center={flyTarget.center} zoom={flyTarget.zoom} />}
          {friends.filter(f => f.lat && f.lng).map((friend, index) => (
            <Marker
              key={friend.id}
              position={[friend.lat, friend.lng]}
              icon={createMarkerIcon(friend.name, getColor(index))}
            >
              <Popup className="friend-popup" closeButton={false}>
                <div className="popup-content">
                  <h3>{friend.name}</h3>
                  <div className="popup-detail">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    {friend.address}
                  </div>
                  {friend.instagram && (
                    <div className="popup-detail popup-instagram">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                      </svg>
                      <a href={`https://instagram.com/${friend.instagram.replace('@', '')}`} target="_blank" rel="noopener noreferrer">
                        @{friend.instagram.replace('@', '')}
                      </a>
                    </div>
                  )}
                  {friend.emails?.length > 0 && (
                    <div className="popup-detail">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                        <polyline points="22,6 12,13 2,6"/>
                      </svg>
                      {friend.emails[0].value}
                    </div>
                  )}
                  {friend.phones?.length > 0 && (
                    <div className="popup-detail">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>
                      </svg>
                      {friend.phones[0].value}
                    </div>
                  )}
                  {friend.organization && (
                    <div className="popup-detail">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                        <polyline points="9 22 9 12 15 12 15 22"/>
                      </svg>
                      {friend.organization}
                    </div>
                  )}
                  {friend.notes && (
                    <div className="popup-detail">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                      </svg>
                      {friend.notes}
                    </div>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    </div>
  )
}

export default App
