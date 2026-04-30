/* ──────────────────────────────────────────────
   Spotify Stats Dashboard — app.js
   ────────────────────────────────────────────── */

let accessToken = null;
let currentTab = 'tracks';
let currentRange = 'medium_term';

// Cache fetched data so tab switches don't re-fetch
const cache = {
  tracks: {},
  artists: {},
  recent: null
};

/* ── DOM references ── */
const loginScreen    = document.getElementById('login-screen');
const dashboard      = document.getElementById('dashboard');
const loginError     = document.getElementById('login-error');
const userInfo       = document.getElementById('user-info');
const userAvatar     = document.getElementById('user-avatar');
const userAvatarPlaceholder = document.getElementById('user-avatar-placeholder');
const userName       = document.getElementById('user-name');
const userProduct    = document.getElementById('user-product');
const tracksGrid     = document.getElementById('tracks-grid');
const artistsGrid    = document.getElementById('artists-grid');
const recentGrid     = document.getElementById('recent-grid');
const timeRangeBar   = document.getElementById('time-range-bar');
const sectionTracks  = document.getElementById('section-tracks');
const sectionArtists = document.getElementById('section-artists');
const sectionRecent  = document.getElementById('section-recent');

/* ────────────────────────────────
   Initialise
──────────────────────────────── */
async function init() {
  const params = new URLSearchParams(window.location.search);

  if (params.get('error')) {
    showLoginError(getFriendlyError(params.get('error')));
    return;
  }

  if (params.get('loggedIn') === 'true') {
    // Clean URL without reloading
    window.history.replaceState({}, document.title, '/');
    await loadDashboard();
  }
}

function getFriendlyError(code) {
  const map = {
    access_denied: 'You declined the Spotify login. Please try again.',
    no_code: 'No authorisation code received from Spotify.',
    token_exchange_failed: 'Could not exchange code for a token. Check your server credentials.'
  };
  return map[code] || `An error occurred: ${code}`;
}

function showLoginError(msg) {
  loginError.textContent = msg;
  loginError.classList.remove('hidden');
}

/* ────────────────────────────────
   Dashboard boot
──────────────────────────────── */
async function loadDashboard() {
  try {
    const res = await fetch('/auth/token');
    if (!res.ok) throw new Error('not_authenticated');
    const data = await res.json();
    accessToken = data.access_token;
  } catch {
    showLoginScreen();
    return;
  }

  showDashboard();
  setupTabs();
  setupRangeButtons();

  await loadUserProfile();
  await loadTracksSection();
}

function showDashboard() {
  loginScreen.classList.add('hidden');
  dashboard.classList.remove('hidden');
}

function showLoginScreen() {
  dashboard.classList.add('hidden');
  loginScreen.classList.remove('hidden');
}

/* ────────────────────────────────
   Spotify API helper
──────────────────────────────── */
async function spotifyFetch(endpoint) {
  const res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });

  if (res.status === 401) {
    // Token expired — attempt a silent refresh via our server
    try {
      const refreshRes = await fetch('/auth/token');
      if (!refreshRes.ok) throw new Error('refresh_failed');
      const refreshData = await refreshRes.json();
      accessToken = refreshData.access_token;

      // Retry the original request once
      const retry = await fetch(`https://api.spotify.com/v1${endpoint}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (!retry.ok) throw new Error(`retry_failed_${retry.status}`);
      return retry.json();
    } catch {
      showLoginScreen();
      throw new Error('auth_expired');
    }
  }

  if (!res.ok) throw new Error(`spotify_error_${res.status}`);
  return res.json();
}

/* ────────────────────────────────
   User profile
──────────────────────────────── */
async function loadUserProfile() {
  try {
    const profile = await spotifyFetch('/me');

    userName.textContent = profile.display_name || profile.id;
    userProduct.textContent = profile.product || '';

    const img = profile.images?.[0]?.url;
    if (img) {
      userAvatar.src = img;
      userAvatar.classList.remove('hidden');
      userAvatarPlaceholder.classList.add('hidden');
    } else {
      const initial = (profile.display_name || profile.id || '?')[0].toUpperCase();
      userAvatarPlaceholder.textContent = initial;
    }

    // Fade in user info
    userInfo.style.opacity = '1';
  } catch (err) {
    if (err.message !== 'auth_expired') console.error('Profile error:', err);
  }
}

/* ────────────────────────────────
   Tab logic
──────────────────────────────── */
function setupTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      switchTab(tab);
    });
  });
}

async function switchTab(tab) {
  currentTab = tab;

  // Update button styles
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  // Show / hide sections
  sectionTracks.classList.toggle('section-hidden', tab !== 'tracks');
  sectionArtists.classList.toggle('section-hidden', tab !== 'artists');
  sectionRecent.classList.toggle('section-hidden', tab !== 'recent');

  // Show / hide time range bar
  timeRangeBar.classList.toggle('hidden', tab === 'recent');

  // Trigger fade-in by removing and re-adding class
  const activeSection = { tracks: sectionTracks, artists: sectionArtists, recent: sectionRecent }[tab];
  activeSection.classList.remove('fade-in');
  void activeSection.offsetWidth; // reflow
  activeSection.classList.add('fade-in');

  if (tab === 'tracks') await loadTracksSection();
  if (tab === 'artists') await loadArtistsSection();
  if (tab === 'recent') await loadRecentSection();
}

/* ────────────────────────────────
   Time range logic
──────────────────────────────── */
function setupRangeButtons() {
  document.querySelectorAll('.range-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const range = btn.dataset.range;
      if (range === currentRange) return;
      currentRange = range;

      document.querySelectorAll('.range-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      // Invalidate cache for current tab
      if (currentTab === 'tracks') {
        delete cache.tracks[currentRange];
        await loadTracksSection();
      } else if (currentTab === 'artists') {
        delete cache.artists[currentRange];
        await loadArtistsSection();
      }
    });
  });
}

/* ────────────────────────────────
   Top Tracks
──────────────────────────────── */
async function loadTracksSection() {
  if (cache.tracks[currentRange]) {
    renderTracks(cache.tracks[currentRange]);
    return;
  }

  renderSkeletonList(tracksGrid, 10);

  try {
    const data = await spotifyFetch(
      `/me/top/tracks?limit=20&time_range=${currentRange}`
    );
    cache.tracks[currentRange] = data.items;
    renderTracks(data.items);
  } catch (err) {
    if (err.message !== 'auth_expired') showGridError(tracksGrid, 'Could not load top tracks.');
  }
}

function renderTracks(tracks) {
  if (!tracks || tracks.length === 0) {
    tracksGrid.innerHTML = '<p class="text-gray-500 text-sm py-6">No top tracks found for this time range.</p>';
    return;
  }

  tracksGrid.innerHTML = tracks.map((track, i) => {
    const artists = track.artists.map(a => a.name).join(', ');
    const albumArt = track.album.images?.[1]?.url || track.album.images?.[0]?.url || '';
    const rank = i + 1;
    const topThree = rank <= 3 ? 'top-three' : '';
    const popularity = track.popularity || 0;
    const duration = formatDuration(track.duration_ms);
    const trackUrl = track.external_urls?.spotify || '#';

    return `
      <a
        href="${trackUrl}"
        target="_blank"
        rel="noopener noreferrer"
        class="stat-card flex items-center gap-4 bg-gray-800 rounded-xl px-4 py-3 group"
      >
        <span class="rank-badge ${topThree}">${rank}</span>
        <img
          src="${albumArt}"
          alt="${escapeHtml(track.name)}"
          class="w-12 h-12 rounded-lg object-cover shrink-0 bg-gray-700"
          loading="lazy"
        />
        <div class="flex-1 min-w-0">
          <p class="font-semibold text-sm truncate group-hover:text-cyan-400 transition-colors">
            ${escapeHtml(track.name)}
          </p>
          <p class="text-xs text-gray-400 truncate mt-0.5">${escapeHtml(artists)}</p>
          <div class="mt-2 flex items-center gap-2">
            <div class="popularity-bar-track flex-1 max-w-[120px]">
              <div class="popularity-bar-fill" style="width:${popularity}%"></div>
            </div>
            <span class="text-[10px] text-gray-600">${popularity}%</span>
          </div>
        </div>
        <span class="text-xs text-gray-600 shrink-0 hidden sm:block">${duration}</span>
        <svg class="w-4 h-4 text-gray-600 group-hover:text-cyan-400 transition-colors shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/>
        </svg>
      </a>
    `;
  }).join('');
}

/* ────────────────────────────────
   Top Artists
──────────────────────────────── */
async function loadArtistsSection() {
  if (cache.artists[currentRange]) {
    renderArtists(cache.artists[currentRange]);
    return;
  }

  renderSkeletonCards(artistsGrid, 8);

  try {
    const data = await spotifyFetch(
      `/me/top/artists?limit=20&time_range=${currentRange}`
    );
    cache.artists[currentRange] = data.items;
    renderArtists(data.items);
  } catch (err) {
    if (err.message !== 'auth_expired') showGridError(artistsGrid, 'Could not load top artists.');
  }
}

function renderArtists(artists) {
  if (!artists || artists.length === 0) {
    artistsGrid.innerHTML = '<p class="text-gray-500 text-sm py-6">No top artists found for this time range.</p>';
    return;
  }

  artistsGrid.innerHTML = artists.map((artist, i) => {
    const image = artist.images?.[1]?.url || artist.images?.[0]?.url || '';
    const genres = (artist.genres || []).slice(0, 2);
    const followers = formatFollowers(artist.followers?.total || 0);
    const popularity = artist.popularity || 0;
    const rank = i + 1;
    const topThree = rank <= 3 ? 'top-three' : '';
    const artistUrl = artist.external_urls?.spotify || '#';

    return `
      <a
        href="${artistUrl}"
        target="_blank"
        rel="noopener noreferrer"
        class="stat-card bg-gray-800 rounded-xl overflow-hidden group flex flex-col"
      >
        <div class="relative aspect-square overflow-hidden bg-gray-700">
          ${image
            ? `<img src="${image}" alt="${escapeHtml(artist.name)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" loading="lazy" />`
            : `<div class="w-full h-full flex items-center justify-center text-gray-600">
                <svg class="w-12 h-12" fill="currentColor" viewBox="0 0 24 24"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/></svg>
               </div>`
          }
          <span class="rank-badge ${topThree} absolute top-2 left-2">${rank}</span>
        </div>
        <div class="p-3 flex flex-col gap-1.5 flex-1">
          <p class="font-semibold text-sm truncate group-hover:text-cyan-400 transition-colors">
            ${escapeHtml(artist.name)}
          </p>
          <div class="flex flex-wrap gap-1">
            ${genres.map(g => `<span class="genre-pill">${escapeHtml(g)}</span>`).join('')}
            ${genres.length === 0 ? '<span class="genre-pill">—</span>' : ''}
          </div>
          <div class="flex items-center justify-between mt-auto pt-1">
            <span class="text-[11px] text-gray-500">${followers} followers</span>
            <span class="text-[11px] text-gray-600">${popularity}% pop.</span>
          </div>
        </div>
      </a>
    `;
  }).join('');
}

/* ────────────────────────────────
   Recently Played
──────────────────────────────── */
async function loadRecentSection() {
  if (cache.recent) {
    renderRecent(cache.recent);
    return;
  }

  renderSkeletonList(recentGrid, 10);

  try {
    const data = await spotifyFetch('/me/player/recently-played?limit=20');
    cache.recent = data.items;
    renderRecent(data.items);
  } catch (err) {
    if (err.message !== 'auth_expired') showGridError(recentGrid, 'Could not load recently played tracks.');
  }
}

function renderRecent(items) {
  if (!items || items.length === 0) {
    recentGrid.innerHTML = '<p class="text-gray-500 text-sm py-6">No recently played tracks found.</p>';
    return;
  }

  recentGrid.innerHTML = items.map((item, i) => {
    const track = item.track;
    const artists = track.artists.map(a => a.name).join(', ');
    const albumArt = track.album.images?.[1]?.url || track.album.images?.[0]?.url || '';
    const playedAt = timeAgo(new Date(item.played_at));
    const duration = formatDuration(track.duration_ms);
    const trackUrl = track.external_urls?.spotify || '#';

    return `
      <a
        href="${trackUrl}"
        target="_blank"
        rel="noopener noreferrer"
        class="stat-card flex items-center gap-4 bg-gray-800 rounded-xl px-4 py-3 group"
      >
        <span class="rank-badge">${i + 1}</span>
        <img
          src="${albumArt}"
          alt="${escapeHtml(track.name)}"
          class="w-12 h-12 rounded-lg object-cover shrink-0 bg-gray-700"
          loading="lazy"
        />
        <div class="flex-1 min-w-0">
          <p class="font-semibold text-sm truncate group-hover:text-cyan-400 transition-colors">
            ${escapeHtml(track.name)}
          </p>
          <p class="text-xs text-gray-400 truncate mt-0.5">${escapeHtml(artists)}</p>
        </div>
        <div class="text-right shrink-0 hidden sm:block">
          <p class="text-xs text-gray-500">${playedAt}</p>
          <p class="text-xs text-gray-600 mt-0.5">${duration}</p>
        </div>
        <svg class="w-4 h-4 text-gray-600 group-hover:text-cyan-400 transition-colors shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/>
        </svg>
      </a>
    `;
  }).join('');
}

/* ────────────────────────────────
   Skeleton loaders
──────────────────────────────── */
function renderSkeletonList(container, count) {
  container.innerHTML = Array.from({ length: count }).map(() => `
    <div class="flex items-center gap-4 bg-gray-800 rounded-xl px-4 py-3">
      <div class="skeleton w-7 h-7 rounded-md shrink-0"></div>
      <div class="skeleton w-12 h-12 rounded-lg shrink-0"></div>
      <div class="flex-1 space-y-2">
        <div class="skeleton h-3.5 w-3/4 rounded"></div>
        <div class="skeleton h-3 w-1/2 rounded"></div>
        <div class="skeleton h-1.5 w-1/3 rounded-full mt-3"></div>
      </div>
    </div>
  `).join('');
}

function renderSkeletonCards(container, count) {
  container.innerHTML = Array.from({ length: count }).map(() => `
    <div class="bg-gray-800 rounded-xl overflow-hidden">
      <div class="skeleton aspect-square"></div>
      <div class="p-3 space-y-2">
        <div class="skeleton h-3.5 w-3/4 rounded"></div>
        <div class="skeleton h-3 w-1/2 rounded"></div>
        <div class="skeleton h-3 w-1/3 rounded mt-3"></div>
      </div>
    </div>
  `).join('');
}

function showGridError(container, message) {
  container.innerHTML = `
    <div class="col-span-full py-8 text-center">
      <p class="text-red-400 text-sm">${message}</p>
      <button
        onclick="location.reload()"
        class="mt-3 text-xs text-cyan-400 hover:underline"
      >Try again</button>
    </div>
  `;
}

/* ────────────────────────────────
   Utilities
──────────────────────────────── */
function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDuration(ms) {
  const totalSec = Math.round(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

function formatFollowers(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function timeAgo(date) {
  const now = Date.now();
  const diff = Math.floor((now - date.getTime()) / 1000);

  if (diff < 60)  return 'just now';
  if (diff < 3600) {
    const m = Math.floor(diff / 60);
    return `${m} minute${m !== 1 ? 's' : ''} ago`;
  }
  if (diff < 86400) {
    const h = Math.floor(diff / 3600);
    return `${h} hour${h !== 1 ? 's' : ''} ago`;
  }
  const d = Math.floor(diff / 86400);
  return `${d} day${d !== 1 ? 's' : ''} ago`;
}

/* ────────────────────────────────
   Boot
──────────────────────────────── */
init();
