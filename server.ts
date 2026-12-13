import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp } from 'firebase/app';
import {
  doc,
  getDoc,
  getFirestore,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from './firebase-applet-config.json';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JWT_SECRET = process.env.JWT_SECRET || 'kwartako_secure_jwt_secret_2026_x9k!';
const COOKIE_NAME = 'kwartako_session';

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const expressApp = express();
expressApp.use(express.json());
expressApp.use(cookieParser());

interface AuthTokenPayload {
  userId: string;
  username: string;
}

// ---- Auth API Endpoints ----

expressApp.post('/api/auth/register', async (req, res) => {
  try {
    const { username, password, confirmPassword } = req.body;
    if (!username || typeof username !== 'string') {
      return res.status(400).json({ error: 'Username is required.' });
    }
    const cleanUsername = username.trim().toLowerCase();
    if (cleanUsername.length < 3 || cleanUsername.length > 32) {
      return res.status(400).json({ error: 'Username must be between 3 and 32 characters.' });
    }
    if (!/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
      return res.status(400).json({ error: 'Username can only contain letters, numbers, and underscores.' });
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const accountRef = doc(db, 'app_accounts', cleanUsername);
    const existingSnap = await getDoc(accountRef);
    if (existingSnap.exists()) {
      return res.status(400).json({ error: 'Username is already taken. Please choose another.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = `user_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    // Save account index
    await setDoc(accountRef, {
      username: cleanUsername,
      userId,
      passwordHash,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Initialize user profile root doc
    await setDoc(doc(db, 'users', userId), {
      uid: userId,
      username: cleanUsername,
      displayName: cleanUsername,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const payload: AuthTokenPayload = { userId, username: cleanUsername };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });

    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    });

    return res.json({ ok: true, user: { userId, username: cleanUsername } });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

expressApp.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    const cleanUsername = username.trim().toLowerCase();

    const accountRef = doc(db, 'app_accounts', cleanUsername);
    const snap = await getDoc(accountRef);
    if (!snap.exists()) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const accountData = snap.data();
    const isValid = await bcrypt.compare(password, accountData.passwordHash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const userId = accountData.userId;
    const payload: AuthTokenPayload = { userId, username: cleanUsername };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });

    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    return res.json({ ok: true, user: { userId, username: cleanUsername } });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

expressApp.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME);
  return res.json({ ok: true });
});

expressApp.get('/api/auth/me', (req, res) => {
  try {
    const token = req.cookies[COOKIE_NAME];
    if (!token) {
      return res.status(401).json({ user: null });
    }
    const decoded = jwt.verify(token, JWT_SECRET) as AuthTokenPayload;
    return res.json({ user: { userId: decoded.userId, username: decoded.username } });
  } catch {
    return res.status(401).json({ user: null });
  }
});

// ---- Vite Middleware Integration ----

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    expressApp.use(vite.middlewares);
  } else {
    expressApp.use(express.static(path.resolve(__dirname, 'dist')));
    expressApp.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  const port = process.env.PORT || 3000;
  expressApp.listen(Number(port), '0.0.0.0', () => {
    console.log(`KwartaKo server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
