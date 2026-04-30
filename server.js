require('dotenv').config();
const express = require('express');
const session = require('express-session');
const axios = require('axios');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;
const REDIRECT_URI = process.env.REDIRECT_URI || 'http://localhost:3000/auth/callback';
const SESSION_SECRET = process.env.SESSION_SECRET || 'fallback-dev-secret-change-in-production';

const SPOTIFY_SCOPES = [
  'user-top-read',
  'user-read-recently-played',
  'user-read-private'
].join(' ');

app.use(cors());
app.use(express.json());
app.use(
  session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: false,
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24
    }
  })
);

app.use(express.static(path.join(__dirname, 'public')));

// GET /auth/login — redirect to Spotify OAuth
app.get('/auth/login', (req, res) => {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: SPOTIFY_CLIENT_ID,
    scope: SPOTIFY_SCOPES,
    redirect_uri: REDIRECT_URI,
    show_dialog: 'false'
  });

  res.redirect(`https://accounts.spotify.com/authorize?${params.toString()}`);
});

// GET /auth/callback — exchange code for tokens
app.get('/auth/callback', async (req, res) => {
  const { code, error } = req.query;

  if (error) {
    console.error('Spotify OAuth error:', error);
    return res.redirect('/?error=access_denied');
  }

  if (!code) {
    return res.redirect('/?error=no_code');
  }

  try {
    const credentials = Buffer.from(
      `${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`
    ).toString('base64');

    const response = await axios.post(
      'https://accounts.spotify.com/api/token',
      new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI
      }).toString(),
      {
        headers: {
          Authorization: `Basic ${credentials}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );

    const { access_token, refresh_token, expires_in } = response.data;

    req.session.access_token = access_token;
    req.session.refresh_token = refresh_token;
    req.session.token_expires_at = Date.now() + expires_in * 1000;

    res.redirect('/?loggedIn=true');
  } catch (err) {
    console.error('Token exchange error:', err.response?.data || err.message);
    res.redirect('/?error=token_exchange_failed');
  }
});

// GET /auth/token — return access token to frontend
app.get('/auth/token', async (req, res) => {
  if (!req.session.access_token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  // Refresh token if it expires within 5 minutes
  const fiveMinutes = 5 * 60 * 1000;
  if (req.session.token_expires_at && Date.now() > req.session.token_expires_at - fiveMinutes) {
    try {
      const credentials = Buffer.from(
        `${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`
      ).toString('base64');

      const response = await axios.post(
        'https://accounts.spotify.com/api/token',
        new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: req.session.refresh_token
        }).toString(),
        {
          headers: {
            Authorization: `Basic ${credentials}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      req.session.access_token = response.data.access_token;
      req.session.token_expires_at = Date.now() + response.data.expires_in * 1000;

      if (response.data.refresh_token) {
        req.session.refresh_token = response.data.refresh_token;
      }
    } catch (err) {
      console.error('Token refresh error:', err.response?.data || err.message);
      req.session.destroy();
      return res.status(401).json({ error: 'Token refresh failed' });
    }
  }

  res.json({ access_token: req.session.access_token });
});

// GET /auth/logout — clear session
app.get('/auth/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Session destroy error:', err);
    }
    res.redirect('/');
  });
});

app.listen(PORT, () => {
  console.log(`Spotify Stats Dashboard running at http://localhost:${PORT}`);

  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
    console.warn('\nWARNING: SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET is not set.');
    console.warn('Copy .env.example to .env and fill in your credentials.\n');
  }
});
